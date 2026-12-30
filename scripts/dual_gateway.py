"""Portfolio edition 1.1. Simulation only; physical execution refused."""
import importlib.util, argparse, json, secrets, re, sqlite3, threading,time,sys,socket,errno,os
from pathlib import Path
from datetime import datetime,timezone
from dataclasses import asdict
sys.path.insert(0,str(Path(__file__).resolve().parent))
from dual_printers import Controller,Device,PHOTO,WHITE,PROFILES,idle,profile_commands
from dual_transport import WindowsTransport
ROOT=Path(__file__).resolve().parent.parent
spec=importlib.util.spec_from_file_location('legacy',ROOT/'scripts'/'windows-print-bridge.py')
legacy=importlib.util.module_from_spec(spec);spec.loader.exec_module(legacy)
class SimTransport:
    def __init__(self):
        self.ds=[Device('ZEBRAP','USB001','LABP',True),Device('ZEBRAG','USB002','LABG',True,True)]
        self.s={d.serial:dict(connected=True,windowsPending=0,remaining=0,bufferedFormats=0,paused=False,headOpen=False,paperOut=False,ribbonOut=False,bufferFull=False,odometer=0,labelLengthDots=486) for d in self.ds}
        self.profiles={d.serial:(WHITE if d.name=='ZEBRAP' else PHOTO).copy() for d in self.ds};self.level={};self.last=0
    def discover(self):return self.ds
    def status(self,d):return self.s[d.serial].copy()
    def read_profile(self,d):return self.profiles[d.serial].copy()
    def apply(self,d,data,desired):self.profiles[d.serial]=desired.copy()
    def password_level(self,d):return self.level.get(d.serial,'none')
    def cancel(self,d):self.s[d.serial]["remaining"]=0
    def set_pin(self,d,pin):self.level[d.serial]='all'
    def print_job(self,d,data,qty):
        self.last+=1;self.s[d.serial]['remaining']=qty
        self.profiles[d.serial]['speed']='6.0'
        def run():
            for _ in range(qty):
                time.sleep(.2)
                if self.s[d.serial]['remaining']<=0:break
                self.s[d.serial]['remaining']-=1;self.s[d.serial]['odometer']+=1
        threading.Thread(target=run,daemon=True).start()
        return dict(accepted=True,jobId=self.last,bytes=len(data),message='Simulação: nenhuma etiqueta física enviada.')
fleet_snapshot=[]
def sample_fleet():
    global fleet_snapshot
    old={r['roll']:r for r in fleet_snapshot}; rows=[]
    with controller.lock:
        for roll in PROFILES:
            row={'roll':roll,'name':controller.state['routes'].get(roll,{}).get('name','ZEBRA'+roll),'online':False,'checkedAt':time.time()}
            previous=old.get(roll,{})
            try:
                d=controller.bound(roll)
                row['name']=d.name;row['port']=d.port
                state=transport.status(d)
                row.update(online=state.get('connected') is True,ready=idle(state),remaining=state.get('remaining'),windowsPending=state.get('windowsPending'),bufferedFormats=state.get('bufferedFormats'),paused=state.get('paused',False),headOpen=state.get('headOpen',False),paperOut=state.get('paperOut',False),ribbonOut=state.get('ribbonOut',False),restoring=d.serial in controller.state['pending'])
                if idle(state) and (not previous.get('profile') or time.time()-previous.get('profileAt',0)>12 or previous.get('binding')!=d.serial or previous.get('restoring')!=row['restoring']):
                    row['profile']=transport.read_profile(d);row['profileAt']=time.time()
                # Only retain a prior profile for the exact same binding and mark its timestamp.
                elif previous.get('name')==d.name and previous.get('profile') and previous.get('binding')==d.serial:
                    row.update(profile=previous['profile'],profileAt=previous['profileAt'])
                row['binding']=d.serial
            except Exception:row['message']='Leitura indisponível ou não vinculada'
            rows.append(row)
        fleet_snapshot=rows
class Gateway(legacy.Handler):
    def log_message(self,fmt,*args):pass
    def do_GET(self):
        if not self.host_ok():return self.json_response({},403)
        if self.path.split('?',1)[0]=='/imported-catalog.json':
            return self.json_response([m for m in legacy.load_catalog() if m['id']!='9001'])
        if self.path=='/api/technical/catalog':
            if not legacy.auth_state(self.tech_cookie())['authenticated']:return self.json_response({'message':'Modo Técnico obrigatório'},403)
            return self.json_response(legacy.load_catalog())
        if self.path=='/api/printer/fleet':
            return self.json_response({'devices':[{k:v for k,v in row.items() if k!='binding'} for row in fleet_snapshot],'simulation':simulation})
        if self.path=='/api/technical/physical-printers':
            if not legacy.auth_state(self.tech_cookie())['authenticated']:return self.json_response({'message':'Modo Técnico obrigatório'},403)
            with controller.lock:
                try:
                    rows=[]
                    for d in physical_transport.discover():
                        row=asdict(d);row['level']=None;row['protectedMode']=None;row['ready']=False
                        if d.online:
                            try:
                                st=physical_transport.status(d)
                                row['ready']=idle(st)
                                if row['ready']:
                                    row['level']=physical_transport.password_level(d)
                                    row['protectedMode']=physical_transport.protected_mode(d)
                            except Exception:pass
                        rows.append(row)
                    return self.json_response({'devices':rows,'physical':True})
                except Exception:return self.json_response({'message':'Não foi possível consultar as impressoras físicas.'},503)
        if self.path=='/api/technical/devices':
            if not legacy.auth_state(self.tech_cookie())['authenticated']:return self.json_response({'message':'Modo Técnico obrigatório'},403)
            with controller.lock:
                ds=[asdict(d) for d in transport.discover()]
                return self.json_response({'devices':ds,'routes':controller.state['routes'],'profiles':PROFILES,'pending':controller.state['pending'],'simulation':simulation})
        if self.path=='/api/printer/status':
            bound=[x for x in fleet_snapshot if x.get('online') is True]
            return self.json_response({'connected':bool(bound),'ready':any(x.get('ready') and not x.get('restoring') for x in bound),'queue':', '.join(x['name'] for x in bound),'port':', '.join(x.get('port','') for x in bound),'dpi':203,'token':legacy.TOKEN,'pending':len(controller.state['pending']),'message':('SIMULAÇÃO • ' if simulation else '')+('Impressoras vinculadas' if bound else 'Configure as impressoras no Modo Técnico')})
        if self.path=='/api/printer/progress':
            rows=fleet_snapshot
            pending=dict(controller.state['pending'])
            if any(j['roll'] not in [r['roll'] for r in rows if r.get('online')] for j in pending.values()):
                return self.json_response({'state':'unknown','remaining':None,'windowsPending':None,'message':'Impressora pendente sem resposta.'})
            active=[r for r in rows if r.get('online')]
            if not active or any(type(r.get('remaining'))!=int or type(r.get('windowsPending'))!=int for r in active):
                return self.json_response({'state':'windows' if any((r.get('windowsPending') or 0)>0 for r in active) else 'unknown','remaining':None,'windowsPending':sum(r.get('windowsPending') or 0 for r in active) if active else None,'message':'Aguardando leitura de fila.'})
            remaining=sum(r['remaining'] for r in active);win=sum(r['windowsPending'] for r in active)
            return self.json_response({'state':'restoring' if pending and not remaining and not win else 'printer','remaining':remaining,'windowsPending':win,'bufferedFormats':sum(r.get('bufferedFormats') or 0 for r in active),'paused':any(r.get('paused') for r in active),'paperOut':any(r.get('paperOut') for r in active),'ribbonOut':any(r.get('ribbonOut') for r in active),'headOpen':any(r.get('headOpen') for r in active),'message':'Restauração pendente.' if pending else 'Contadores físicos confirmados.'})
        return super().do_GET()
    def do_POST(self):
        path=self.path
        if path in ('/api/technical/setup','/api/technical/login','/api/technical/logout'):return super().do_POST()
        if not self.host_ok() or self.headers.get('Origin')!=f'http://127.0.0.1:{self.server.server_port}' or self.headers.get('X-TKM-Token')!=legacy.TOKEN or self.headers.get('Content-Type')!='application/json':return self.json_response({'message':'Origem/token inválidos'},403)
        try:
            n=int(self.headers.get('Content-Length','0'))
            if not 1<=n<=16000:raise ValueError('Pedido inválido')
            b=json.loads(self.rfile.read(n))
            if not isinstance(b,dict):raise ValueError('Pedido inválido')
            technical=legacy.auth_state(self.tech_cookie())['authenticated']
            if path in ('/api/technical/price/prepare','/api/technical/price/print'):
                if not technical:raise PermissionError()
                if b.get('modelId')!='9001':raise ValueError('Modelo técnico inválido')
                path='/api/printer/'+path.rsplit('/',1)[-1]
            elif path in ('/api/printer/prepare','/api/printer/print') and b.get('modelId')=='9001':
                raise PermissionError()
            with controller.lock:
                if path=='/api/technical/assign':
                    if not technical:raise PermissionError()
                    controller.assign(b['roll'],b['name'],b['serial'],technical,b.get('cutterConfirmed') is True)
                    return self.json_response({'ok':True})
                if path=='/api/technical/reconcile':
                    controller.reconcile(b.get('roll'),technical,b.get('confirmed') is True)
                    return self.json_response({'ok':True,'message':'Recuperação solicitada; aguarde verificação da fila e do perfil.'})
                if path=='/api/technical/physical-pin':
                    if not technical:raise PermissionError()
                    pin=b.get('pin')
                    if b.get('confirmPhysical') is not True or not isinstance(pin,str) or not re.fullmatch(r'[0-9]{4}',pin) or pin!=b.get('confirm') or pin in ('0000','1234'):
                        raise ValueError('Confirme um PIN de quatro dígitos não trivial.')
                    ds=[d for d in physical_transport.discover() if d.name==b.get('name') and d.port==b.get('port') and d.serial==b.get('serial') and d.online and d.serial]
                    if len(ds)!=1:raise ValueError('Equipamento físico indisponível ou identidade mudou.')
                    d=ds[0]
                    if not idle(physical_transport.status(d)):raise ValueError('Fila ocupada ou impressora indisponível.')
                    if physical_transport.password_level(d) not in ('none','selected','all') or physical_transport.protected_mode(d)!='off':
                        raise ValueError('Firmware/Protected Mode não confirmado. Nenhum PIN foi enviado.')
                    physical_transport.set_pin(d,pin)
                    level=physical_transport.password_level(d)
                    return self.json_response({'submitted':True,'level':level,'message':'PIN enviado à Zebra física. Confirme no visor; o aplicativo não lê nem armazena a senha.'},200 if level=='all' else 409)
                if path=='/api/technical/pin':
                    if not technical:raise PermissionError()
                    if b.get('confirmPhysical') is not True:raise ValueError('Confirme que guardou o PIN e poderá testar no visor')
                    ok=controller.change_pin(b['roll'],b.get('pin'),b.get('confirm'),technical)
                    return self.json_response({'ok':ok,'message':'Proteção simulada' if simulation else 'Comando enviado; confirme o novo PIN no visor. O nível não comprova a nova senha.'},200 if ok else 409)
                if path=='/api/printer/cancel':
                    if b.get('confirmCancelAll') is not True:raise ValueError('Confirme o cancelamento da fila escolhida')
                    jobs=list(controller.state['pending'].values())
                    roll=b.get('roll')
                    if roll not in PROFILES:
                        if len(jobs)!=1:raise ValueError('Selecione qual impressora deseja cancelar no monitor.')
                        roll=jobs[0]['roll']
                    d=controller.bound(roll)
                    if d.serial not in controller.state['pending']:raise ValueError('Nenhum trabalho TKM pendente nesta impressora.')
                    transport.cancel(d)
                    job=controller.state['pending'][d.serial]
                    job['cancel_verified']=True;job['idle_reads']=0;controller.save()
                    return self.json_response({'cleared':False,'cancellationRequested':True,'message':'Cancelamento enviado. Aguarde fila vazia e restauração; não reenvie.'},202)
                if path not in ('/api/printer/prepare','/api/printer/print'):return self.json_response({},404)
                model=next((m for m in legacy.load_catalog() if m['id']==b.get('modelId')),None)
                if not model:raise ValueError('Modelo inválido')
                roll=model['roll'];d=controller.bound(roll)
                if roll=='G' and (not d.cutter or b.get('cutterConfirmed') is not True):raise ValueError('Confirme o rolo contínuo e cortador')
                if d.serial in controller.state['pending']:raise ValueError('Aguarde o perfil ser restaurado')
                current=transport.status(d)
                if not idle(current):raise ValueError('Impressora ocupada ou indisponível')
                if path=='/api/printer/prepare':
                    if b.get('mediaConfirmed') is not True:raise ValueError('Confirme o rolo')
                    desired=PROFILES[roll]
                    if transport.read_profile(d)!=desired:transport.apply(d,profile_commands(desired),desired)
                    if transport.read_profile(d)!=desired:raise ValueError('Perfil ainda não confirmado')
                    return self.json_response({'prepared':True,'paused':False,'message':'Perfil verificado em '+d.name})
                rid=b.get('requestId','')
                if not isinstance(rid,str) or not re.fullmatch(r'[a-zA-Z0-9-]{12,80}',rid) or b.get('confirmed') is not True:raise ValueError('Confirmação obrigatória')
                data=legacy.build(model,b.get('values'),b.get('quantity'))
                if roll=='P' and not 456<=current.get('labelLengthDots',0)<=512:raise ValueError('Confirme rolo P e calibração')
                with sqlite3.connect(legacy.RECEIPTS) as db:
                    db.execute('CREATE TABLE IF NOT EXISTS receipts(id TEXT PRIMARY KEY,result TEXT)')
                    if db.execute('SELECT 1 FROM receipts WHERE id=?',(rid,)).fetchone():raise ValueError('Pedido já registrado; não reenviar')
                    d=controller.begin(roll,b['quantity'])
                    meta={'modelId':model['id'],'modelName':model['name'],'quantity':b['quantity'],'at':datetime.now(timezone.utc).isoformat(),'queue':d.name}
                    db.execute('INSERT INTO receipts VALUES(?,?)',(rid,json.dumps({**meta,'message':'Envio incerto; não repetir'})));db.commit()
                    try:
                        if simulation:result=transport.print_job(d,data,b['quantity'])
                        else:
                            transport.identity(d)
                            if not idle(transport.status(d)):raise ValueError('Fila mudou')
                            result=legacy.raw_send(data,'TKM Print Studio 1.1 - etiqueta',d.name)
                    except Exception:result={'accepted':False,'message':'Envio incerto. Não repetir automaticamente.'}
                    result={**meta,**result};db.execute('UPDATE receipts SET result=? WHERE id=?',(json.dumps(result),rid));db.commit()
                    return self.json_response(result,200 if result.get('accepted') else 502)
        except PermissionError:return self.json_response({'message':'Modo Técnico obrigatório'},403)
        except (ValueError,KeyError,TypeError) as exc:return self.json_response({'message':str(exc),'notSent':True},409)
        except Exception:return self.json_response({'message':'Operação incerta; confira a fila. Não repita.'},503)
def open_server(port,auto):
    if not 1024<=port<=65535:raise ValueError('Porta inválida')
    for candidate in list(range(port,min(port+32,65536)))+[0] if auto else [port]:
        try:return legacy.LocalServer(('127.0.0.1',candidate),Gateway)
        except OSError as e:
            if not auto or (e.errno not in (errno.EADDRINUSE,errno.EACCES) and getattr(e,'winerror',None) not in (10048,10013)):raise
    raise OSError('Nenhuma porta livre')
def main():
    global transport,controller,simulation,physical_transport
    p=argparse.ArgumentParser();p.add_argument('--port',type=int,default=14177);p.add_argument('--real-printer',action='store_true');p.add_argument('--auto-port',action='store_true');p.add_argument('--data-dir',type=Path);p.add_argument('--state-file',type=Path);p.add_argument('--installation-id-file',type=Path);args=p.parse_args()
    if args.real_printer: p.error("Portfolio demo: physical printing is disabled.")
    simulation=True
    transport=SimTransport() if simulation else WindowsTransport(legacy.raw_send)
    physical_transport=transport if not simulation else WindowsTransport(legacy.raw_send)
    data=args.data_dir.resolve() if args.data_dir else ROOT/'demo-data';data.mkdir(exist_ok=True,parents=True)
    if args.data_dir:
        overrides=data/'local-overrides'
        legacy.LAYOUTS=overrides/'layouts.json';legacy.OVERRIDE_036=overrides/'036.json';legacy.ACTIVE_MODELS=overrides/'active-models.json';legacy.AUTH_FILE=overrides/'technical-auth.json'
    else:legacy.AUTH_FILE=data/'technical-auth.json'
    legacy.RECEIPTS=data/'print-receipts.sqlite3'
    if args.installation_id_file:
        legacy.INSTALLATION_ID=args.installation_id_file.read_text(encoding='utf-8-sig').strip()
        if not re.fullmatch(r'[a-f0-9]{32}',legacy.INSTALLATION_ID):raise ValueError('Identidade inválida')
    if args.state_file and not legacy.INSTALLATION_ID:raise ValueError('Identidade obrigatória')
    controller=Controller(transport,data/'routes.json')
    if simulation and not controller.state['routes']:
        controller.assign('P','ZEBRAP','LABP',True)
        controller.assign('G','ZEBRAG','LABG',True,True)
    def worker():
        last_discovery=0
        while True:
            try:
                if not simulation and time.monotonic()-last_discovery>30 and not controller.state['pending']:
                    last_discovery=time.monotonic()
                    for role in ('P','G'):
                        if role in controller.state['routes']:continue
                        ds=[d for d in transport.discover() if d.name.upper()=='ZEBRA'+role and d.online and d.serial]
                        if len(ds)==1:
                            d=ds[0]
                            try:
                                profile=transport.read_profile(d)
                                if profile['media']==PROFILES[role]['media'] and profile['mode']==PROFILES[role]['mode']:
                                    controller.assign(role,d.name,d.serial,True,d.cutter)
                            except Exception:pass
                controller.poll();sample_fleet()
            except Exception:pass
            time.sleep(2)
    threading.Thread(target=worker,daemon=True).start()
    with open_server(args.port,args.auto_port) as server:
        if args.state_file:
            state=args.state_file;state.parent.mkdir(exist_ok=True,parents=True)
            tmp=state.with_suffix('.tmp');tmp.write_text(json.dumps({'app':'TKM Print Studio','installationId':legacy.INSTALLATION_ID,'port':server.server_port}),encoding='utf-8');os.replace(tmp,state)
        print('TKM 1.1 '+str(server.server_port),flush=True);server.serve_forever()
if __name__=='__main__':main()
