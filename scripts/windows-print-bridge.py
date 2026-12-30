"""Local-only TKM Print Studio bridge. No external connections or arbitrary RAW endpoint."""
import socket, errno
import argparse, ctypes, json, re, secrets, sqlite3, subprocess, threading, time, sys, hashlib, hmac, os
from http.cookies import SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from datetime import datetime, timezone
from ctypes import wintypes as W
ROOT=Path(__file__).resolve().parent.parent
CATALOG=ROOT/'public'/'imported-catalog.json'
RECEIPTS=ROOT/'print-receipts.sqlite3'
INSTALLATION_ID=None
OVERRIDE_036=ROOT/'local-overrides'/'036.json'
LAYOUTS=ROOT/'local-overrides'/'layouts.json'
ACTIVE_MODELS=ROOT/'local-overrides'/'active-models.json'
def load_catalog():
    return json.loads(CATALOG.read_text(encoding='utf-8-sig'))

QUEUE='ZDesigner ZT230-200dpi ZPL'
PORT='USB001'
ALLOWED=set('^A0 ^BC ^BE ^BX ^BY ^CI ^FB ^FC ^FD ^FH ^FO ^FR ^FS ^FT ^GB ^GF ^LH ^LL ^LR ^LS ^LT ^PM ^PO ^PQ ^PW ^SN'.split())
REMOVED=set('^ID ^JM ^JU ^MM ^MN ^MT ^PR ~CC ~CD ~CT ~DG ~JS ~SD ~TA'.split())
OPTIONS={'kvelocidadek','ktonalidadek','kqtdk'}
REQUIRED={'kprodutok','kbalancak','klojak','klojaidk','kcodinternok','kfilialk','ksequencialk'}
LOCK=threading.Lock()
TOKEN=secrets.token_urlsafe(32)
LAST_PROGRESS=(0.0,None)
AUTH_FILE=ROOT/'local-overrides'/'technical-auth.json'
AUTH_LOCK=threading.Lock()
SESSION_SECONDS=1800
SESSIONS={}
AUTH_FAILURES=[]
COOKIE_NAME='tkm_technical'

def password_digest(password,salt):
    return hashlib.pbkdf2_hmac('sha256',password.encode('utf-8'),salt,600000).hex()

def auth_state(cookie):
    now=time.monotonic()
    with AUTH_LOCK:
        for key,expiry in list(SESSIONS.items()):
            if expiry<=now:SESSIONS.pop(key,None)
        return {'configured':AUTH_FILE.exists(),'authenticated':bool(cookie and cookie in SESSIONS)}

def auth_action(action,body,cookie):
    with AUTH_LOCK:
        if action=='logout':
            if cookie:SESSIONS.pop(cookie,None)
            return {'authenticated':False},200,''
        now=time.monotonic()
        AUTH_FAILURES[:]=[t for t in AUTH_FAILURES if now-t<60]
        if len(AUTH_FAILURES)>=5:return {'message':'Muitas tentativas. Aguarde um minuto.'},429,None
        password=body.get('password')
        if not isinstance(password,str) or not 1<=len(password)<=128:return {'message':'Informe uma senha valida.'},400,None
        if action=='setup':
            if AUTH_FILE.exists():return {'message':'Senha ja configurada. Entre com ela.'},409,None
            if len(password)<8 or password!=body.get('confirm'):return {'message':'Use pelo menos 8 caracteres e confirme a senha.'},400,None
            salt=secrets.token_bytes(32)
            settings={'salt':salt.hex(),'digest':password_digest(password,salt),'scheme':'pbkdf2-sha256','iterations':600000}
            AUTH_FILE.parent.mkdir(parents=True,exist_ok=True)
            # Exclusive creation prevents concurrent first-use password replacement.
            with AUTH_FILE.open('x',encoding='utf-8') as f:json.dump(settings,f)
        else:
            if not AUTH_FILE.exists():return {'message':'Crie a senha do Modo Tecnico primeiro.'},409,None
            try:
                record=json.loads(AUTH_FILE.read_text(encoding='utf-8'))
                if record.get('scheme')!='pbkdf2-sha256' or record.get('iterations')!=600000:raise ValueError()
                valid=hmac.compare_digest(password_digest(password,bytes.fromhex(record['salt'])),record['digest'])
            except Exception:
                return {'message':'Configuracao de senha indisponivel. Consulte o TI.'},503,None
            if not valid:
                AUTH_FAILURES.append(now)
                return {'message':'Senha incorreta.'},401,None
        AUTH_FAILURES.clear()
        if cookie:SESSIONS.pop(cookie,None)
        for key,expiry in list(SESSIONS.items()):
            if expiry<=now:SESSIONS.pop(key,None)
        token=secrets.token_urlsafe(32);SESSIONS[token]=now+SESSION_SECONDS
        return {'authenticated':True,'configured':True},200,token

def build(model,values,qty):
    if model.get('physicalBlocked'):raise ValueError(model['physicalBlocked'])
    if type(qty)!=int or not 1<=qty<=500: raise ValueError('Quantidade fora de 1 a 500.')
    w,h=model['widthDots'],model['heightDots']
    if len(w)!=1 or len(h)!=1 or not 152<=w[0]<=832 or not 102<=h[0]<=7928: raise ValueError('Modelo com dimensoes pendentes de validacao.')
    raw=model['template']
    if '~DG' in raw or '^XG' in raw: raise ValueError('Grafico armazenado ainda nao validado.')
    groups=[g for g in re.findall(r'\^XA([\s\S]*?)\^XZ',raw) if re.search(r'\^(FD|GF|GB|SN|XG)',g)]
    if len(groups)!=1: raise ValueError('Estrutura ZPL nao validada.')
    keys=set(model['placeholders'])-OPTIONS
    if model['id']=='9001':
        if not isinstance(values,dict):raise ValueError('Campos inválidos.')
        for k in ('kprodutok','katacadok','kespecialk','kvarejok','kminimok','keank','klojaidk','kdiak','khorak'):
            if not isinstance(values.get(k),str) or not values[k].strip():raise ValueError('Preencha descrição, preços, mínimo, EAN, loja, data e hora.')
        ean=values['keank']
        if not re.fullmatch(r'[0-9]{13}',ean) or (10-sum(int(c)*(1 if i%2==0 else 3) for i,c in enumerate(ean[:12]))%10)%10!=int(ean[-1]):raise ValueError('EAN-13 inválido.')
        for k in ('katacadok','kespecialk','kvarejok','kcaixavalork','kamavalork','katacadounk','kvarejounk'):
            if values.get(k) and not re.fullmatch(r'[0-9]{1,6},[0-9]{2}',values[k]):raise ValueError('Use preços no formato 17,50.')
        if not re.fullmatch(r'[0-9]{1,3}',values['kminimok']) or int(values['kminimok'])<1:raise ValueError('Quantidade mínima inválida.')
        if values.get('kdatamatrixk') and not re.fullmatch(r'[A-Za-z0-9 .:/_-]{1,24}',values['kdatamatrixk']):raise ValueError('Data Matrix: conteúdo alfanumérico de até 24 caracteres.')
        values={**values,'keank':ean[:12]}
    if type(values)!=dict or set(values)-keys: raise ValueError('Campos desconhecidos.')
    for k,v in values.items():
        if type(v)!=str or len(v)>min(80,model.get('fieldLimits',{}).get(k,80)) or any(ord(x)<32 or ord(x)==127 for x in v): raise ValueError('Campo invalido.')
    if any(not values.get(k,'').strip() for k in keys&REQUIRED): raise ValueError('Preencha os campos obrigatorios.')
    sequential=model['id']=='104'
    start=None
    if sequential:
        value=values.get('ksequencialk','')
        if not re.fullmatch(r'[1-9][0-9]{0,5}',value) or int(value)+qty-1>999999:
            raise ValueError('Sequencial deve ir de 1 a 999999; reduza a quantidade.')
        start=int(value)
    serial_fields=0
    # Parameters apply with the job; not written permanently to printer NVRAM.
    lines=['^XA','^CI0','^LH0,0','^LT0','^PON','^PMN','^LRN',('^PR3' if model['id']=='9001' else '^PR4' if model['id']=='102' else '^PR6'),('' if model['id']=='9001' else '~SD18'),f'^PW{w[0]}',f'^LL{h[0]}']
    # Operator chose a single fixed media profile for every print.
    # Apply with each work item, never persist unrelated firmware settings.
    lines[1:1]=['^MNN','^MMC'] if model['roll']=='G' else ['^MNW','^MMT']
    matches=list(re.finditer(r'[\^~][A-Z][A-Z0-9]',groups[0]))
    indicator=None
    for i,m in enumerate(matches):
        code=m.group(); field=groups[0][m.end():matches[i+1].start() if i+1<len(matches) else len(groups[0])]; args=field.strip('\r\n') if code in {'^FD','^SN'} else field.strip()
        if code in REMOVED or code in {'^PW','^LL','^PQ'}: continue
        if code not in ALLOWED: raise ValueError('Comando de etiqueta nao validado: '+code)
        if code=='^FH':
            indicator=args[:1] or '_'
            if indicator in '^~': raise ValueError('Indicador hexadecimal invalido.')
            lines.append(code+indicator); continue
        if sequential and code=='^FD' and args=='ksequencialk':
            if indicator is not None and lines[-1].startswith('^FH'):lines.pop()
            indicator=None
            lines.append(f'^SN{start},1,N')
            serial_fields+=1
            continue
        if code in {'^FD','^SN'}:
            found=[k for k in keys if k in args]
            if found:
                esc=indicator or '_'
                if indicator is None:
                    args=args.replace('_','_5F')
                    lines.append('^FH_')
                # Preserve original CP850 byte encoding for CI0; ASCII hex stays safe in fields.
                for k in found:
                    try: encoded=values.get(k,'').encode('cp850')
                    except UnicodeEncodeError: raise ValueError('Caractere nao suportado pela fonte original.')
                    args=args.replace(k,''.join(esc+f'{b:02X}' for b in encoded))
            if any(k in args for k in OPTIONS): raise ValueError('Campo de configuracao invalido.')
        elif any(k in args for k in model['placeholders']): raise ValueError('Campo fora dos dados.')
        lines.append(code+args)
        if code=='^FS': indicator=None
    if sequential and serial_fields!=1:raise ValueError('Campo sequencial original invalido.')
    if model['id']=='9001' and not values.get('kdatamatrixk'):
        # Last field is the optional Data Matrix; remove its complete field.
        start_matrix=next((n for n,x in enumerate(lines) if x.startswith('^BX')),None)
        if start_matrix is not None:
            end_matrix=next(n for n in range(start_matrix,len(lines)) if lines[n]=='^FS')
            del lines[start_matrix-1:end_matrix+1]
    lines.extend([f"^PQ{qty},{1 if model['roll']=='G' else 0},{0 if sequential else 1},Y",'^XZ'])
    return '\n'.join(lines).encode('ascii')
def query():
    cmd=r"""$ErrorActionPreference='Stop'; $p=Get-CimInstance Win32_Printer | Where-Object {$_.Name -eq 'ZDesigner ZT230-200dpi ZPL' -and $_.DriverName -eq 'ZDesigner ZT230-200dpi ZPL' -and $_.PortName -eq 'USB001'}; $usb=@(Get-PnpDevice -PresentOnly | Where-Object {$_.Class -eq 'USB' -and $_.Status -eq 'OK' -and $_.FriendlyName -match 'ZTC ZT230-200dpi ZPL'}); if($null -eq $p) { @{connected=$false;ready=$false;message='Fila USB da ZT230 nao encontrada.'}|ConvertTo-Json -Compress; exit }; $jobs=@(Get-PrintJob -PrinterName $p.Name); $ready=($usb.Count -eq 1 -and -not $p.WorkOffline -and $p.PrinterStatus -eq 3 -and $p.DetectedErrorState -in 0,2 -and $jobs.Count -eq 0); @{connected=($usb.Count -eq 1);ready=$ready;queue=$p.Name;port=$p.PortName;dpi=203;pending=$jobs.Count;status=[int]$p.PrinterStatus;errorState=[int]$p.DetectedErrorState;message= $(if($ready){'ZT230 USB001 reconhecida pelo Windows; fila vazia.'}else{'Verifique a USB, estado do driver e fila de impressao.'})}|ConvertTo-Json -Compress"""
    try:
        out=subprocess.check_output(['powershell.exe','-NoProfile','-NonInteractive','-Command',cmd],timeout=15,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        return json.loads(out.decode('utf-8-sig',errors='replace'))
    except Exception: return {'connected':False,'ready':False,'message':'Nao foi possivel consultar o spooler Windows.'}
def raw_send(data,document="TKM Print Studio - etiqueta",queue=None):
    dll=ctypes.WinDLL('winspool.drv',use_last_error=True)
    class DOC(ctypes.Structure):
        _fields_=[('pDocName',W.LPWSTR),('pOutputFile',W.LPWSTR),('pDatatype',W.LPWSTR)]
    signatures={'OpenPrinterW':([W.LPWSTR,ctypes.POINTER(W.HANDLE),W.LPVOID],W.BOOL),'StartDocPrinterW':([W.HANDLE,W.DWORD,ctypes.POINTER(DOC)],W.DWORD),'StartPagePrinter':([W.HANDLE],W.BOOL),'WritePrinter':([W.HANDLE,W.LPVOID,W.DWORD,ctypes.POINTER(W.DWORD)],W.BOOL),'EndPagePrinter':([W.HANDLE],W.BOOL),'EndDocPrinter':([W.HANDLE],W.BOOL),'AbortPrinter':([W.HANDLE],W.BOOL),'ClosePrinter':([W.HANDLE],W.BOOL)}
    for name,(args,rest) in signatures.items():
        f=getattr(dll,name);f.argtypes=args;f.restype=rest
    def check(v):
        if not v: raise OSError(ctypes.get_last_error(),'Falha no spooler Windows')
        return v
    handle=W.HANDLE(); check(dll.OpenPrinterW(queue or QUEUE,ctypes.byref(handle),None))
    job=0
    try:
        job=check(dll.StartDocPrinterW(handle,1,ctypes.byref(DOC(document,None,'RAW'))))
        check(dll.StartPagePrinter(handle))
        written=W.DWORD(); buf=ctypes.create_string_buffer(data)
        check(dll.WritePrinter(handle,buf,len(data),ctypes.byref(written)))
        if written.value!=len(data): raise OSError('Envio parcial; nao repetir automaticamente.')
        check(dll.EndPagePrinter(handle));check(dll.EndDocPrinter(handle))
        return {'jobId':job,'bytes':written.value,'accepted':True,'message':'Aceito pelo spooler Windows. Confirme a etiqueta fisica.'}
    except Exception:
        if job: dll.AbortPrinter(handle)
        raise
    finally: dll.ClosePrinter(handle)
def get_telemetry():
    raw=subprocess.check_output([sys.executable,str(ROOT/'scripts'/'zebra-telemetry.py')],timeout=3.5,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    status=json.loads(raw)
    if 'remaining' not in status:raise ValueError('Status USB indisponivel.')
    return status

def get_profile():
    raw=subprocess.check_output([sys.executable,str(ROOT/'scripts'/'zebra-telemetry.py'),'--profile'],timeout=7,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    result=json.loads(raw)
    if set(result)!={'media','mode'}:raise ValueError('Perfil USB nao confirmado.')
    return result

def prepare_profile(model):
    # Caller holds LOCK. Configuration does not print, resume, or clear jobs.
    global LAST_PROGRESS
    LAST_PROGRESS=(0.0,None)
    if model.get('physicalBlocked') or model['roll'] not in ('P','G'):
        return {'prepared':False,'message':'Modelo com formato fisico pendente.'},409
    win=query()
    if not win.get('connected') or win.get('pending')!=0:
        return {'prepared':False,'message':'Aguarde fila Windows vazia e conexao USB.'},409
    try:
        state=get_telemetry()
        if state['remaining']!=0 or state['bufferedFormats']!=0 or state.get('headOpen') or state.get('bufferFull'):
            return {'prepared':False,'message':'Fila interna ocupada ou cabecote aberto. Nao alterei o perfil.'},409
        current=get_profile()
        media,mode,code=('continuous','cutter','C') if model['roll']=='G' else ('gap/notch','tear off','T')
        desired={'media':media,'mode':mode}
        if current!=desired:
            data=(f'! U1 setvar "ezpl.media_type" "{media}"\r\n! U1 setvar "media.printmode" "{code}"\r\n').encode('ascii')
            raw_send(data,'TKM Print Studio - configuracao')
            time.sleep(0.8)
            if query().get('pending')!=0:return {'prepared':False,'message':'Configuracao na fila. Aguarde e confira novamente.'},409
            if get_profile()!=desired:return {'prepared':False,'message':'A Zebra nao confirmou o perfil. Confira o visor.'},409
        LAST_PROGRESS=(0.0,None)
        state=get_telemetry()
        if state['remaining'] or state['bufferedFormats']:return {'prepared':False,'message':'A fila mudou. Confira antes de imprimir.'},409
        paused=bool(state.get('paused'))
        msg=('Perfil confirmado: Continuo + Cortar.' if model['roll']=='G' else 'Perfil confirmado: Espaco/Ranhura + Rasgar.')
        if paused:msg+=' Pressione Pausa no visor; nenhuma etiqueta foi enviada.'
        return {'prepared':True,'paused':paused,'profile':desired,'message':msg},200
    except Exception:
        return {'prepared':False,'message':'Nao foi possivel verificar o perfil. Confira o visor; nenhuma etiqueta foi enviada.'},409

def cancel_pending():
    # The Windows queue is dedicated to this exact Zebra. Never delete another application's jobs.
    global LAST_PROGRESS
    with LOCK:
        LAST_PROGRESS=(0.0,None)
        current=query()
        if not current.get('connected'):return {'cleared':False,'message':'ZT230 USB nao conectada.'},409
        cmd=r"""$ErrorActionPreference='Stop'; $q='ZDesigner ZT230-200dpi ZPL'; $jobs=@(Get-PrintJob -PrinterName $q); $other=@($jobs | Where-Object {$_.DocumentName -ne 'TKM Print Studio - etiqueta'}); if($other.Count){@{ok=$false;message='Fila contem trabalhos de outro aplicativo; nao foram removidos.'}|ConvertTo-Json -Compress;exit}; foreach($j in $jobs){Remove-PrintJob -PrinterName $q -ID $j.ID -ErrorAction Stop}; $remain=@(Get-PrintJob -PrinterName $q); @{ok=($remain.Count -eq 0);removed=$jobs.Count;message='Fila Windows consultada.'}|ConvertTo-Json -Compress"""
        try:
            win=json.loads(subprocess.check_output(['powershell.exe','-NoProfile','-NonInteractive','-Command',cmd],timeout=15,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0)).decode('utf-8-sig',errors='replace'))
        except Exception:return {'cleared':False,'message':'Nao foi possivel limpar a fila Windows; confira antes de repetir.'},409
        if not win.get('ok'):return {'cleared':False,'message':win.get('message','Fila em uso. Confira antes de trocar.')},409
        try:
            state=get_telemetry()
            if state['remaining']==0 and state.get('bufferedFormats',0)==0:
                return {'cleared':True,'message':'Zebra e Windows informam fila vazia.','removedWindows':win.get('removed',0)},200
        except Exception:pass
        # ~JA cancels all internal formats, including ones from other sources. Explicit operator confirmation required.
        try:raw_send(b'~JA')
        except Exception:return {'cleared':False,'message':'Cancelamento incerto. Verifique o visor; nao repita automaticamente.'},409
        time.sleep(0.6)
        try:
            state=get_telemetry();win2=query()
            if state['remaining']==0 and state.get('bufferedFormats',0)==0 and win2.get('pending')==0:
                return {'cleared':True,'message':'Restantes canceladas; Zebra e Windows informam fila vazia.','removedWindows':win.get('removed',0)},200
        except Exception:pass
        return {'cleared':False,'message':'Cancelamento enviado. Aguarde a ultima etiqueta e confira se a fila zerou.'},202

def print_progress():
    global LAST_PROGRESS
    # Never talk to the USB interface while the app is writing, or Windows has queued jobs.
    if not LOCK.acquire(blocking=False):
        return {'state':'sending','remaining':None,'windowsPending':None,'message':'Envio em andamento.'}
    try:
        now=time.monotonic()
        if LAST_PROGRESS[1] is not None and now-LAST_PROGRESS[0]<1.0:
            return LAST_PROGRESS[1]
        win=query()
        result={'remaining':None,'windowsPending':win.get('pending'),'state':'unknown','message':win.get('message','Status indisponivel.')}
        if win.get('pending',0)>0:
            result.update(state='windows',message='Trabalho na fila Windows; aguardando a Zebra.')
        elif win.get('ready') and win.get('connected'):
            try:
                status=get_telemetry()
                result.update(status,state='printer',message='Contador informado pela Zebra.')
            except Exception:
                result.update(state='unknown',message='Zebra sem resposta. Confira papel, ribbon, cabecote e visor.')
        LAST_PROGRESS=(time.monotonic(),result)
        return result
    finally:LOCK.release()

class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs): super().__init__(*args,directory=str(ROOT/'dist-local'),**kwargs)
    def json_response(self,value,status=200,cookie=None):
        data=json.dumps(value,ensure_ascii=True).encode();self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(data)))
        if cookie is not None:self.send_header('Set-Cookie',f'{COOKIE_NAME}={cookie}; Path=/api/technical; HttpOnly; SameSite=Strict; Max-Age={SESSION_SECONDS if cookie else 0}')
        self.end_headers();self.wfile.write(data)
    def tech_cookie(self):
        try:
            cookie=SimpleCookie();cookie.load(self.headers.get('Cookie',''))
            return cookie[COOKIE_NAME].value if COOKIE_NAME in cookie else None
        except Exception:return None
    def host_ok(self): return self.headers.get('Host')==f'127.0.0.1:{self.server.server_port}'
    def do_GET(self):
        if not self.host_ok(): return self.json_response({'message':'Host invalido.'},403)
        if self.path.split('?',1)[0]=='/imported-catalog.json':
            try:return self.json_response(load_catalog())
            except Exception:return self.json_response({'message':'Catalogo local invalido.'},500)
        if self.path=='/api/app/health': return self.json_response({'app':'TKM Print Studio','installationId':INSTALLATION_ID,'port':self.server.server_port})
        if self.path=='/api/technical/status': return self.json_response(auth_state(self.tech_cookie()))
        if self.path=='/api/printer/status': return self.json_response({**query(),'token':TOKEN})
        if self.path=='/api/printer/progress': return self.json_response(print_progress())
        if self.path=='/api/printer/history':
            try:
                with LOCK, sqlite3.connect(RECEIPTS) as db:
                    db.execute('CREATE TABLE IF NOT EXISTS receipts(id TEXT PRIMARY KEY, result TEXT)')
                    rows=db.execute('SELECT id,result FROM receipts ORDER BY rowid DESC LIMIT 100').fetchall()
                return self.json_response({'jobs':[{'id':rid,**json.loads(result)} for rid,result in rows]})
            except Exception: return self.json_response({'message':'Historico local indisponivel.'},500)
        return super().do_GET()
    def do_POST(self):
        if not self.host_ok() or self.headers.get('Origin')!=f'http://127.0.0.1:{self.server.server_port}' or self.headers.get('X-TKM-Token')!=TOKEN or self.headers.get('Content-Type')!='application/json': return self.json_response({'message':'Origem/token invalidos.'},403)
        if self.path not in ('/api/printer/print','/api/printer/cancel','/api/printer/prepare','/api/technical/setup','/api/technical/login','/api/technical/logout'): return self.json_response({'message':'Rota invalida.'},404)
        try:
            n=int(self.headers.get('Content-Length','0'))
            if not 1<=n<=16000: raise ValueError('Tamanho de pedido invalido.')
            body=json.loads(self.rfile.read(n))
            if self.path.startswith('/api/technical/'):
                if not isinstance(body,dict):return self.json_response({'message':'Pedido invalido.'},400)
                result,status,cookie=auth_action(self.path.rsplit('/',1)[1],body,self.tech_cookie())
                return self.json_response(result,status,cookie)
            if self.path=='/api/printer/cancel':
                if body.get('confirmCancelAll') is not True:return self.json_response({'message':'Confirme o cancelamento da fila interna.'},400)
                result,status=cancel_pending()
                return self.json_response(result,status)
            if self.path=='/api/printer/prepare':
                model=next((m for m in load_catalog() if m['id']==body.get('modelId')),None)
                if model is None or body.get('mediaConfirmed') is not True or (model['roll']=='G' and body.get('cutterConfirmed') is not True):
                    return self.json_response({'message':'Confirme a midia e o cortador quando exigido.'},400)
                with LOCK:
                    result,status=prepare_profile(model)
                return self.json_response(result,status)
            rid=body.get('requestId','')
            if not isinstance(rid,str) or not re.fullmatch(r'[a-zA-Z0-9-]{12,80}',rid) or body.get('confirmed') is not True: raise ValueError('Confirmacao obrigatoria.')
            model=next((m for m in load_catalog() if m['id']==body.get('modelId')),None)
            if model is None: raise ValueError('Modelo nao encontrado.')
            if model['roll']=='G' and body.get('cutterConfirmed') is not True:raise ValueError('Confirme o rolo continuo e o cortador fisico antes de imprimir.')
            data=build(model,body.get('values'),body.get('quantity'))
            with LOCK, sqlite3.connect(RECEIPTS) as db:
                db.execute('CREATE TABLE IF NOT EXISTS receipts(id TEXT PRIMARY KEY, result TEXT)')
                existing=db.execute('SELECT result FROM receipts WHERE id=?',(rid,)).fetchone()
                if existing: return self.json_response(json.loads(existing[0]),409)
                global LAST_PROGRESS
                LAST_PROGRESS=(0.0,None)
                profile,code=prepare_profile(model)
                if code!=200 or profile.get('paused'):
                    return self.json_response({**profile,'accepted':False,'notSent':True},409)
                ready=query()
                if not ready.get('ready'):return self.json_response({'message':ready['message'],'notSent':True},409)
                try:
                    status=get_telemetry()
                    if status.get('paused') or status.get('headOpen') or status.get('paperOut') or status.get('ribbonOut') or status.get('bufferFull') or status['remaining']!=0 or status['bufferedFormats']!=0:
                        raise ValueError()
                    if model['roll']=='P' and not 456<=status.get('labelLengthDots',0)<=512:
                        return self.json_response({'message':'Confirme rolo P 60x60 e calibre a Zebra.','notSent':True},409)
                except Exception:
                    return self.json_response({'message':'Confira o visor e a fila da Zebra antes de imprimir.','notSent':True},409)
                metadata={'modelId':model['id'],'modelName':model['name'],'quantity':body['quantity'],'at':datetime.now(timezone.utc).isoformat()}
                db.execute('INSERT INTO receipts VALUES(?,?)',(rid,json.dumps({**metadata,'message':'Pedido ja registrado. Confira a impressora antes de repetir.'})));db.commit()
                try: result=raw_send(data)
                except Exception: result={'accepted':False,'message':'Falha ou envio incerto. Confira a fila e impressora; nao reenvie automaticamente.'}
                LAST_PROGRESS=(0.0,None)
                result={**metadata,**result}
                db.execute('UPDATE receipts SET result=? WHERE id=?',(json.dumps(result),rid));db.commit()
                return self.json_response(result,200 if result.get('accepted') else 502)
        except (ValueError,KeyError,TypeError) as exc: return self.json_response({'message':str(exc)},400)
        except Exception: return self.json_response({'message':'Falha local; confira a fila antes de repetir.'},500)
class LocalServer(ThreadingHTTPServer):
    allow_reuse_address=False
    def server_bind(self):
        if hasattr(socket,'SO_EXCLUSIVEADDRUSE'):
            self.socket.setsockopt(socket.SOL_SOCKET,socket.SO_EXCLUSIVEADDRUSE,1)
        super().server_bind()

def open_local_server(port,auto):
    if not 1024<=port<=65535:raise ValueError('Porta invalida.')
    candidates=list(range(port,min(port+32,65536)))+[0] if auto else [port]
    for candidate in candidates:
        try:return LocalServer(('127.0.0.1',candidate),Handler)
        except OSError as exc:
            if not auto or (exc.errno not in (errno.EADDRINUSE,errno.EACCES) and getattr(exc,'winerror',None) not in (10048,10013)):raise
    raise OSError('Nenhuma porta local disponivel.')

def main():
    global OVERRIDE_036,LAYOUTS,ACTIVE_MODELS,AUTH_FILE,RECEIPTS,INSTALLATION_ID
    p=argparse.ArgumentParser();p.add_argument('--port',type=int,default=4177);p.add_argument('--auto-port',action='store_true');p.add_argument('--data-dir',type=Path);p.add_argument('--state-file',type=Path);p.add_argument('--installation-id-file',type=Path);args=p.parse_args()
    if args.data_dir:
        data=args.data_dir.resolve();data.mkdir(exist_ok=True,parents=True)
        OVERRIDE_036=data/'local-overrides'/'036.json';LAYOUTS=data/'local-overrides'/'layouts.json';ACTIVE_MODELS=data/'local-overrides'/'active-models.json';AUTH_FILE=data/'local-overrides'/'technical-auth.json';RECEIPTS=data/'print-receipts.sqlite3'
    if args.installation_id_file:
        INSTALLATION_ID=args.installation_id_file.read_text(encoding='utf-8-sig').strip()
        if not re.fullmatch(r'[a-f0-9]{32}',INSTALLATION_ID):raise ValueError('Identidade da instalacao invalida.')
    with open_local_server(args.port,args.auto_port) as server:
        if args.state_file:
            if not INSTALLATION_ID:raise ValueError('Identidade obrigatoria.')
            state=args.state_file;state.parent.mkdir(exist_ok=True,parents=True)
            temporary=state.with_suffix('.tmp');temporary.write_text(json.dumps({'app':'TKM Print Studio','installationId':INSTALLATION_ID,'port':server.server_port}),encoding='utf-8');os.replace(temporary,state)
        server.serve_forever()
if __name__=='__main__':
    raise SystemExit('Use dual_gateway.py for the portfolio simulation.')