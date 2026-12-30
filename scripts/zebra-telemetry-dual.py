"""Read-only Zebra ZT230 USB status. Output only sanitized counters and flags."""
import ctypes, json, re, subprocess, sys
from ctypes import wintypes as W

def parse_status(raw):
    # ~HS: String 1 field "eee" = buffered formats; String 2 "uuuuuuuu" = labels remaining.
    # Never expose String 3, which may hold a legacy firmware password.
    lines = re.findall(rb'\x02([^\x03]*)\x03',raw)
    if len(lines)!=3: raise ValueError('Incomplete status frame')
    a=lines[0].decode('ascii').split(',')
    b=lines[1].decode('ascii').split(',')
    if len(a)!=12 or len(b)!=11: raise ValueError('Invalid status frame')
    if not all(re.fullmatch(r'[0-9]+',v) for v in a) or not re.fullmatch(r'\d{8}',b[8]): raise ValueError('Invalid status counters')
    if not re.fullmatch(r'\d{3}',a[4]) or any(v not in ('0','1') for v in (a[1],a[2],a[5],b[2],b[3])): raise ValueError('Invalid status flags')
    return dict(remaining=int(b[8]),bufferedFormats=int(a[4]),paperOut=a[1]=='1',paused=a[2]=='1',bufferFull=a[5]=='1',headOpen=b[2]=='1',ribbonOut=b[3]=='1',tearOff=b[5]=='2',labelLengthDots=int(a[3]))

def exchange(command, parse, write_only=False):
    raw=subprocess.check_output(['pnputil','/enum-interfaces','/enabled','/class','{28d78fad-5a12-11d1-ae5b-0000f803a8c2}'],timeout=3,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    paths=re.findall(rb'\\\\\?\\USB#VID_0A5F&PID_00D5#[^\r\n ]+\{28d78fad-5a12-11d1-ae5b-0000f803a8c2\}',raw,re.I)
    paths=[p for p in paths if p.decode('ascii').split('#')[2].lower()==sys.argv[1].lower()]
    if len(paths)!=1: raise ValueError('Zebra interface not unique')
    k=ctypes.WinDLL('kernel32',use_last_error=True)
    k.CreateFileW.argtypes=[W.LPCWSTR,W.DWORD,W.DWORD,W.LPVOID,W.DWORD,W.DWORD,W.HANDLE];k.CreateFileW.restype=W.HANDLE
    k.WriteFile.argtypes=[W.HANDLE,W.LPCVOID,W.DWORD,ctypes.POINTER(W.DWORD),W.LPVOID];k.WriteFile.restype=W.BOOL
    k.ReadFile.argtypes=[W.HANDLE,W.LPVOID,W.DWORD,ctypes.POINTER(W.DWORD),W.LPVOID];k.ReadFile.restype=W.BOOL
    k.CloseHandle.argtypes=[W.HANDLE];k.CloseHandle.restype=W.BOOL
    h=k.CreateFileW(paths[0].decode('ascii'),0xC0000000,3,None,3,0,None)
    if h==ctypes.c_void_p(-1).value: raise OSError(ctypes.get_last_error(),'USB unavailable')
    try:
        n=W.DWORD();msg=ctypes.create_string_buffer(command)
        if not k.WriteFile(h,msg,len(command),ctypes.byref(n),None) or n.value!=len(command): raise OSError('Status query failed')
        if write_only:return True
        response=b''
        while len(response)<4096:
            buf=ctypes.create_string_buffer(512);n=W.DWORD()
            if not k.ReadFile(h,buf,len(buf),ctypes.byref(n),None) or n.value==0: raise OSError('Status read failed')
            response+=buf.raw[:n.value]
            value=parse(response)
            if value is not None: return value
        raise ValueError('Invalid status response')
    finally:k.CloseHandle(h)

def read_status():
    return exchange(b'~HS',lambda raw:parse_status(raw) if raw.count(b'\x03')>=3 else None)

def parse_var(raw,allowed):
    # Ignore any stale host-status frames (including its private third line).
    raw=re.sub(rb'\x02[^\x03]*\x03',b'',raw)
    matches=re.findall(rb'"([^"\r\n]*)"',raw)
    if not matches:return None
    value=matches[-1].decode('ascii').lower().strip()
    if value not in allowed:raise ValueError('Unknown printer setting')
    return value

def read_profile():
    def get(key,allowed):
        return exchange(('! U1 getvar "'+key+'"\r\n').encode('ascii'),lambda raw:parse_var(raw,allowed))
    return {'media':get('ezpl.media_type',{'continuous','gap/notch','mark'}),'mode':get('media.printmode',{'cutter','tear off','peel off','rewind','applicator','delayed cut','rfid','kiosk','reserved'})}

if __name__=='__main__':
    try:
        if len(sys.argv)!=3 or not re.fullmatch(r'[A-Za-z0-9]+',sys.argv[1]):raise ValueError()
        key=sys.argv[2]
        keys={'ezpl.media_type','media.printmode','ezpl.print_width','media.speed','print.tone','ezpl.label_length_max','odometer.total_label_count','device.cutter_installed','display.password.level','device.protected_mode'}
        if key=='pin-write':
            pin=sys.stdin.read(16).strip()
            if not re.fullmatch(r'[0-9]{4}',pin) or pin in ('0000','1234'):raise ValueError()
            # Data is supplied by stdin, not argv; no spool file or PIN in logs.
            value=exchange(('^XA^KP'+pin+'^XZ\r\n! U1 setvar "display.password.level" "all"\r\n').encode('ascii'),None,write_only=True)
        elif key=='status': value=read_status()
        elif key in keys:
            def parse(raw):
                a=re.findall(rb'"([^"\r\n]*)"',re.sub(rb'\x02[^\x03]*\x03',b'',raw))
                return a[-1].decode('ascii').lower().strip() if a else None
            value=exchange(('! U1 getvar "'+key+'"\r\n').encode('ascii'),parse)
        else:raise ValueError()
        print(json.dumps({'value':value}))
    except Exception: print(json.dumps({'error':'USB unavailable'}))
