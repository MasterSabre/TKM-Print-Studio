import {PhysicalPinPanel} from "./physical-pin-panel";
import {useEffect,useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
type Device={name:string;port:string;serial:string;online:boolean;cutter:boolean};
type Roll="P"|"G";
type Fleet={devices:Device[];routes:Partial<Record<Roll,{name:string;serial:string}>>;simulation:boolean;pending:Record<string,unknown>};
async function request(path:string,body?:unknown){
 const token=body===undefined?null:(await (await fetch("/api/printer/status",{cache:"no-store"})).json()).token;
 const r=await fetch("/api/technical/"+path,body===undefined?{cache:"no-store"}:{method:"POST",headers:{"Content-Type":"application/json","X-TKM-Token":token},body:JSON.stringify(body)});
 const j=await r.json();if(!r.ok)throw Error(j.message||"Operação não confirmada");return j;
}
export function DualPrinterPanel(){
 const [fleet,setFleet]=useState<Fleet|null>(null),[pending,setPending]=useState<boolean|null>(null),[choices,setChoices]=useState<Partial<Record<Roll,string>>>({}),[pin,setPin]=useState(""),[confirm,setConfirm]=useState(""),[roll,setRoll]=useState<Roll>("G"),[cutter,setCutter]=useState(false),[saved,setSaved]=useState(false),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 const refresh=async()=>{try{const data=await request("devices");setFleet(data);setPending(Object.keys(data.pending??{}).length>0);setChoices({P:data.routes.P?.serial??data.devices.find((d:Device)=>d.name.toUpperCase()==="ZEBRAP")?.serial,G:data.routes.G?.serial??data.devices.find((d:Device)=>d.name.toUpperCase()==="ZEBRAG")?.serial});}catch(e){setMessage(String(e));}};
 useEffect(()=>{void refresh();let active=true;let busy=false;
 const poll=async()=>{if(busy)return;busy=true;try{const r=await fetch("/api/printer/fleet",{cache:"no-store",signal:AbortSignal.timeout(4000)});if(r.ok){const x=await r.json();if(active&&Array.isArray(x.devices)&&x.devices.length)setPending(x.devices.some((d:{restoring?:boolean})=>d.restoring===true));}}catch{}finally{busy=false}};
 const timer=setInterval(()=>void poll(),2000);return()=>{active=false;clearInterval(timer)};
 },[]);
 const act=async(fn:()=>Promise<void>)=>{setBusy(true);setMessage("");try{await fn();await refresh()}catch(e){setMessage(e instanceof Error?e.message:String(e))}finally{setBusy(false)}};
 return <section className="glass-card mb-5 p-5 space-y-4" aria-label="Gerenciar duas impressoras">
  <header><div className="eyebrow">MODO TÉCNICO · IMPRESSORAS</div><h2 className="text-lg font-extrabold">ZEBRAP e ZEBRAG</h2><p className="text-xs text-muted-foreground">Vínculo por fila e serial físico. Não muda automaticamente de impressora quando uma está offline.</p></header>
  {fleet?.simulation&&<p className="pill pill-amber">Laboratório simulado · nenhuma impressão real</p>}
  <Button type="button" variant="outline" disabled={busy} onClick={()=>void refresh()}>Detectar impressoras</Button>
  {(["P","G"] as Roll[]).map(r=><div key={r} className="glass-inset p-4 space-y-2"><h3 className="font-bold">{r==="P"?"Rolo branco · P":"Rolo contínuo · G"}</h3>
   <p className="text-xs">Perfil após a fila: {r==="P"?"Espaço/Ranhura + Rasgar":"Contínuo + Cortar"} · 832 pontos · 3 ips · 18,9 · máx. 15 pol.</p>
   <select aria-label={"Impressora "+r} className="field-control w-full border px-3" value={choices[r]??""} onChange={e=>setChoices(c=>({...c,[r]:e.target.value}))}><option value="">Selecione</option>{fleet?.devices.map(d=><option key={d.serial||d.name} value={d.serial} disabled={!d.online||!d.serial}>{d.name} · {d.port} · {d.online?"Online":"Offline"}</option>)}</select>
   {r==="G"&&<label className="flex gap-2 text-sm"><input type="checkbox" checked={cutter} onChange={e=>setCutter(e.target.checked)}/>Confirmei o cortador físico instalado</label>}
   <Button type="button" disabled={busy||!choices[r]||(r==="G"&&!cutter)} onClick={()=>void act(async()=>{const d=fleet?.devices.find(d=>d.serial===choices[r]);if(!d)throw Error("Selecione uma impressora");await request("assign",{roll:r,name:d.name,serial:d.serial,cutterConfirmed:r==="G"&&cutter});setMessage("Vínculo salvo")})}>Salvar impressora {r}</Button>
   <p className="text-xs text-muted-foreground">Atual: {fleet?.routes[r]?.name??"não vinculado"}</p></div>)}
  {fleet?.simulation&&<div className="glass-inset p-4 space-y-2"><h3 className="font-bold">PIN de demonstração (simulado)</h3><p className="text-xs text-muted-foreground">PIN de quatro dígitos. Não é a senha do Modo Técnico. Teste no visor após alterar; não guardamos nem exibimos o PIN.</p>
   <select aria-label="Impressora para senha" className="field-control w-full border px-3" value={roll} onChange={e=>setRoll(e.target.value as Roll)}><option value="P">ZEBRAP (P)</option><option value="G">ZEBRAG (G)</option></select>
   <Input aria-label="Novo PIN" type="password" inputMode="numeric" maxLength={4} value={pin} onChange={e=>setPin(e.target.value)}/><Input aria-label="Confirmar PIN" type="password" inputMode="numeric" maxLength={4} value={confirm} onChange={e=>setConfirm(e.target.value)}/>
   <label className="flex gap-2 text-sm"><input type="checkbox" checked={saved} onChange={e=>setSaved(e.target.checked)}/>Guardei o PIN e posso testar no visor</label>
   <Button type="button" disabled={busy||!saved||pin.length!==4||pin!==confirm} onClick={()=>void act(async()=>{try{const r=await request("pin",{roll,pin,confirm,confirmPhysical:saved});setMessage(r.message)}finally{setPin("");setConfirm("");setSaved(false)}})}>Alterar senha do visor</Button>
  </div>}
  {(pending??!!Object.keys(fleet?.pending??{}).length)&&<div className="glass-inset p-3 space-y-2"><p className="pill pill-amber">Restauração pendente · aguarde o fim da fila</p><p className="text-xs">Se um lote foi cancelado no visor, confirme a recuperação apenas quando a fila física estiver realmente vazia.</p>{(["P","G"] as Roll[]).map(r=><Button key={r} type="button" variant="outline" disabled={busy} onClick={()=>{if(window.confirm("Confirmo que o trabalho foi encerrado ou cancelado e nenhuma etiqueta está em impressão."))void act(async()=>{const x=await request("reconcile",{roll:r,confirmed:true});setMessage(x.message)})}}>Recuperar {r}</Button>)}</div>}
  <PhysicalPinPanel/><p role="status" className="text-sm">{message}</p>
 </section>;
}
