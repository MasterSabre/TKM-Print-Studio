"""USB transport using serial-qualified USB interfaces; no discovery-order fallback."""
import importlib.util, json, re, subprocess, sys, time
from pathlib import Path
from decimal import Decimal
from dual_printers import Device, discover_windows, idle
from dataclasses import replace
HERE=Path(__file__).resolve().parent
def probe(serial, key):
    if not re.fullmatch(r'[A-Za-z0-9]+',serial):raise ValueError('Serial inválido')
    raw=subprocess.check_output([sys.executable,str(HERE/'zebra-telemetry-dual.py'),serial,key],timeout=5,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    r=json.loads(raw)
    if 'error' in r:raise ValueError('Leitura USB indisponível')
    return r['value']
class WindowsTransport:
    def __init__(self,raw_send):
        self.raw_send=raw_send;self._cache=[];self._cache_at=0;self._cutter_cache={}
    def discover(self):
        now=time.monotonic()
        if now-self._cache_at>3 or not self._cache:
            ds=discover_windows()
            entries=[]
            for d in ds:
                # Read cutter capability only when queue is empty and cache by physical serial.
                if d.online and d.serial not in self._cutter_cache:
                    try:
                        if self.pending(d)==0:self._cutter_cache[d.serial]=self.cutter(d)
                    except Exception:pass
                entries.append(replace(d,cutter=self._cutter_cache.get(d.serial,False)))
            self._cache=entries;self._cache_at=time.monotonic()
        return self._cache[:]
    def cutter(self,d):
        try:return probe(d.serial,'device.cutter_installed')=='yes'
        except Exception:return False
    def identity(self,d):
        ds=[x for x in discover_windows() if x.name==d.name and x.serial==d.serial and x.port==d.port and x.online]
        if len(ds)!=1:raise ValueError('Identidade física mudou')
    def pending(self,d):
        self.identity(d)
        # Name is passed via literal single-quoted PS argument with quote escaping.
        cmd="$ErrorActionPreference='Stop'; @(Get-PrintJob -PrinterName '"+d.name.replace("'","''")+"').Count"
        return int(subprocess.check_output(['powershell.exe','-NoProfile','-NonInteractive','-Command',cmd],timeout=15,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0)).decode().strip())
    def status(self,d):
        try:
            n=self.pending(d)
            if n:return {'connected':True,'windowsPending':n}
            r=probe(d.serial,'status')
            r.update(connected=True,windowsPending=0,odometer=int(probe(d.serial,'odometer.total_label_count')))
            self.identity(d);return r
        except Exception:return {'connected':False,'windowsPending':None}
    def read_profile(self,d):
        self.identity(d)
        keys={'media':'ezpl.media_type','mode':'media.printmode','width':'ezpl.print_width','speed':'media.speed','darkness':'print.tone','max_inches':'ezpl.label_length_max'}
        r={k:probe(d.serial,v) for k,v in keys.items()}
        for k in ('speed','darkness'):r[k]=str(Decimal(r[k]).quantize(Decimal('0.1')))
        for k in ('width','max_inches'):r[k]=int(r[k])
        return r
    def apply(self,d,data,desired):
        if not idle(self.status(d)):raise ValueError('Fila ocupada')
        if desired['mode']=='cutter' and not self.cutter(d):raise ValueError('Cortador ausente')
        self.identity(d)
        self.raw_send(data,'TKM Print Studio - restauracao',d.name)
    def cancel(self,d):
        self.identity(d)
        # Only remove Windows jobs owned by this version. Physical cancel is explicitly confirmed.
        name=d.name.replace("'","''")
        cmd="$ErrorActionPreference='Stop'; $q='"+name+"'; $jobs=@(Get-PrintJob -PrinterName $q); if(@($jobs | Where-Object {$_.DocumentName -notin @('TKM Print Studio 1.1 - etiqueta')}).Count){exit 17}; foreach($j in $jobs){Remove-PrintJob -PrinterName $q -ID $j.ID -ErrorAction Stop}; if(@(Get-PrintJob -PrinterName $q).Count){exit 18}"
        if subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-Command',cmd],timeout=15,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0),capture_output=True).returncode:raise ValueError('Fila externa ou cancelamento Windows não confirmado.')
        self.identity(d)
        status=self.status(d)
        if status.get('connected') is not True or status.get('windowsPending')!=0:raise ValueError('Fila não confirmada.')
        if status.get('remaining') or status.get('bufferedFormats'):
            self.raw_send(b'~JA','TKM Print Studio 1.1 - cancelamento',d.name)
    def password_level(self,d):
        self.identity(d);return probe(d.serial,'display.password.level')
    def protected_mode(self,d):
        self.identity(d);return probe(d.serial,'device.protected_mode')
    def set_pin(self,d,pin):
        # PIN only in protected in-memory request. No log or receipt. Legacy ^KP not supported in Protected Mode.
        if not idle(self.status(d)):raise ValueError('Fila ocupada')
        self.identity(d)
        if probe(d.serial,'device.protected_mode')!='off':raise ValueError('Protected Mode indisponível ou não verificado; consulte o TI')
        out=subprocess.check_output([sys.executable,str(HERE/'zebra-telemetry-dual.py'),d.serial,'pin-write'],input=pin.encode('ascii'),timeout=5,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        if json.loads(out).get('value') is not True:raise ValueError('Envio do PIN não confirmado; confira o visor')
