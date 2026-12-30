"""1.1 lab controller: per-device identity, verified idle and restoration.
No automatic failover; no password logging. Transport is injected for testing."""
from dataclasses import dataclass, asdict
from pathlib import Path
from decimal import Decimal
import json, re, os, threading, subprocess

PHOTO = {"media":"continuous","mode":"cutter","width":832,"speed":"3.0","darkness":"18.9","max_inches":15}
WHITE = {**PHOTO,"media":"gap/notch","mode":"tear off"}
PROFILES={"G":PHOTO,"P":WHITE}

@dataclass(frozen=True)
class Device:
    name: str
    port: str
    serial: str
    online: bool
    cutter: bool=False

def discover_windows():
    # Tie USBPRINT port to the USB parent device, never infer from enumeration order.
    cmd=r"""$ErrorActionPreference='Stop'; $out=@(); $qs=@(Get-CimInstance Win32_Printer | Where-Object {$_.DriverName -match 'ZT230.*200dpi.*ZPL' -and $_.PortName -match '^USB[0-9]+$'}); $devs=@(Get-PnpDevice -PresentOnly -Class Printer -ErrorAction SilentlyContinue | Where-Object {$_.InstanceId -match '^USBPRINT\\ZEBRA.*ZT230-200DPI_ZPL\\.*&USB[0-9]+$'}); foreach($q in $qs){$matches=@($devs | Where-Object {$_.InstanceId.EndsWith('&'+$q.PortName,[StringComparison]::OrdinalIgnoreCase)}); $serial=''; if($matches.Count -eq 1){$parent=''; try{$parent=(Get-PnpDeviceProperty -InstanceId $matches[0].InstanceId -KeyName DEVPKEY_Device_Parent -ErrorAction Stop).Data}catch{}; if($parent -match '^USB\\VID_0A5F&PID_00D5\\([A-Z0-9]+)$'){$serial=$Matches[1]}}; $out+=@{name=$q.Name;port=$q.PortName;serial=$serial;online=([bool]$serial -and -not $q.WorkOffline -and $q.PrinterStatus -ne 7)}}; ConvertTo-Json -InputObject $out -Compress"""
    result=json.loads(subprocess.check_output(["powershell.exe","-NoProfile","-NonInteractive","-Command",cmd],timeout=15,creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0)).decode("utf-8-sig"))
    return [Device(**r) for r in result]

def idle(status):
    return (status.get("connected") is True and status.get("windowsPending")==0
            and status.get("remaining")==0 and status.get("bufferedFormats")==0
            and all(status.get(k) is False for k in ("paused","headOpen","paperOut","ribbonOut","bufferFull")))

def profile_commands(profile):
    if profile not in (PHOTO,WHITE): raise ValueError("Perfil não validado")
    # ^ML expresses length in dots (203.2 dots/in), not the LCD inch value.
    return ('! U1 setvar "ezpl.media_type" "'+profile["media"]+'"\r\n'
            '! U1 setvar "media.printmode" "'+("C" if profile["mode"]=="cutter" else "T")+'"\r\n'
            '! U1 setvar "print.tone" "'+profile["darkness"]+'"\r\n'
            '! U1 setvar "media.speed" "'+profile["speed"]+'"\r\n'
            '! U1 setvar "ezpl.print_width" "'+str(profile["width"])+'"\r\n'
            '^XA^ML'+str(round(profile["max_inches"]*203.2))+'^XZ\r\n').encode("ascii")

class Controller:
    def __init__(self, transport, state_file):
        self.transport=transport; self.file=Path(state_file); self.lock=threading.RLock()
        self.state=json.loads(self.file.read_text()) if self.file.exists() else {"routes":{}, "pending":{}}
    def save(self):
        tmp=self.file.with_suffix(".tmp"); tmp.write_text(json.dumps(self.state)); os.replace(tmp,self.file)
    def devices(self):
        return self.transport.discover()
    def bound(self, roll):
        route=self.state["routes"].get(roll)
        if not route: raise ValueError("TI precisa vincular a impressora")
        devices=self.devices()
        ds=[d for d in devices if d.name==route["name"] and d.serial==route["serial"] and d.online]
        if len(ds)!=1 or not ds[0].serial or len([d for d in devices if d.port==ds[0].port])!=1:
            raise ValueError("Impressora offline, trocada ou ambígua. Não redirecionada.")
        return ds[0]
    def assign(self, roll, name, serial, technical, cutter=False):
        if not technical: raise PermissionError("Modo Técnico obrigatório")
        if roll not in PROFILES: raise ValueError("Tipo inválido")
        with self.lock:
            if self.state["pending"]: raise ValueError("Aguarde restauração pendente")
            ds=[d for d in self.devices() if d.name==name and d.serial==serial and d.online and d.serial]
            if len(ds)!=1 or not idle(self.transport.status(ds[0])): raise ValueError("Fila indisponível")
            if roll=="G" and not (cutter and ds[0].cutter): raise ValueError("Cortador não confirmado")
            if any(k!=roll and v["serial"]==serial for k,v in self.state["routes"].items()):
                raise ValueError("P e G precisam de dispositivos distintos")
            self.state["routes"][roll]={"name":name,"serial":serial};self.save()
    def begin(self, roll, quantity):
        with self.lock:
            d=self.bound(roll)
            if d.serial in self.state["pending"]: raise ValueError("Restauração pendente")
            status=self.transport.status(d)
            if not idle(status) or type(status.get("odometer"))!=int: raise ValueError("Fila/contador não verificado")
            # Durable journal before any temporary config or print is transmitted.
            self.state["pending"][d.serial]={"roll":roll,"before":status["odometer"],"quantity":quantity,"idle_reads":0,"phase":"waiting"}
            self.save();return d
    def poll(self):
        with self.lock:
            for serial, job in list(self.state["pending"].items()):
                try:
                    d=self.bound(job["roll"])
                    if d.serial!=serial:continue
                    s=self.transport.status(d)
                    printed=type(s.get("odometer"))==int and s["odometer"]>=job["before"]+job["quantity"]
                    if not idle(s) or not (printed or job.get("cancel_verified") is True):
                        job["idle_reads"]=0;self.save();continue
                    job["idle_reads"]+=1; self.save()
                    if job["idle_reads"]<2:continue
                    desired=PROFILES[job["roll"]]
                    # Transport requires empty queue again immediately before writes.
                    if not idle(self.transport.status(d)):continue
                    if self.transport.read_profile(d)!=desired:
                        self.transport.apply(d,profile_commands(desired),desired)
                    if self.transport.read_profile(d)==desired:
                        del self.state["pending"][serial];self.save()
                except Exception:continue
    def reconcile(self,roll,technical,confirmed):
        if not technical or not confirmed:raise PermissionError("Confirmação técnica obrigatória")
        with self.lock:
            d=self.bound(roll)
            job=self.state["pending"].get(d.serial)
            if not job or not idle(self.transport.status(d)):raise ValueError("Sem recuperação disponível ou fila ocupada")
            job["cancel_verified"]=True;job["idle_reads"]=0;self.save()
    def change_pin(self, roll, pin, confirmation, technical):
        if not technical:raise PermissionError("Modo Técnico obrigatório")
        if not isinstance(pin,str) or not re.fullmatch(r"[0-9]{4}",pin) or pin!=confirmation or pin in ("0000","1234"):
            raise ValueError("Escolha e confirme quatro dígitos não triviais")
        with self.lock:
            d=self.bound(roll)
            if d.serial in self.state["pending"] or not idle(self.transport.status(d)):raise ValueError("Fila ocupada")
            if self.transport.password_level(d) not in ("none","selected","all"): raise ValueError("Firmware não confirmado")
            # Legacy firmware: only after capability check; never store or echo PIN.
            self.transport.set_pin(d,pin)
            return self.transport.password_level(d)=="all"
