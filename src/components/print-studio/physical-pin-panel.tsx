import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
type Physical={name:string;port:string;serial:string;online:boolean;ready:boolean;level:string|null;protectedMode:string|null};
async function call(path:string,body?:unknown){
 const headers:Record<string,string>={};
 if(body!==undefined){const t=await fetch("/api/printer/status",{cache:"no-store"});headers["Content-Type"]="application/json";headers["X-TKM-Token"]=(await t.json()).token;}
 const r=await fetch("/api/technical/"+path,{method:body===undefined?"GET":"POST",cache:"no-store",headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
 const j=await r.json();if(!r.ok)throw Error(j.message||"Operação não confirmada");return j;
}
export function PhysicalPinPanel(){
 const [devices,setDevices]=useState<Physical[]>([]),[selected,setSelected]=useState(""),[pin,setPin]=useState(""),[confirm,setConfirm]=useState(""),[checked,setChecked]=useState(false),[busy,setBusy]=useState(false),[msg,setMsg]=useState("");
 const d=devices.find(x=>x.serial===selected);
 const refresh=async()=>{setBusy(true);setMsg("");try{const r=await call("physical-printers");setDevices(r.devices);setSelected(r.devices.length===1?r.devices[0].serial:"");if(!r.devices.length)setMsg("Nenhuma Zebra física encontrada.")}catch(e){setMsg(e instanceof Error?e.message:String(e))}finally{setBusy(false)}};
 const change=async()=>{if(!d||!checked||pin!==confirm||!/^\d{4}$/.test(pin))return;setBusy(true);setMsg("");try{const r=await call("physical-pin",{name:d.name,port:d.port,serial:d.serial,pin,confirm,confirmPhysical:checked});setMsg(r.message)}catch(e){setMsg(e instanceof Error?e.message:String(e))}finally{setPin("");setConfirm("");setChecked(false);setBusy(false)}};
 return <section className="glass-inset p-4 space-y-3 border border-amber/40" aria-label="PIN da Zebra física">
 <div><span className="pill pill-amber">EQUIPAMENTO REAL · não é simulação</span><h3 className="mt-2 font-bold">Alterar PIN do visor físico</h3><p className="text-xs text-muted-foreground">Conecta diretamente ao equipamento real. O novo PIN não fica guardado no aplicativo. A fila precisa estar vazia.</p></div>
 <Button type="button" variant="outline" disabled={busy} onClick={()=>void refresh()}>{busy?"Consultando / enviando…":"Detectar Zebras físicas"}</Button>
 {devices.length>0&&<><select aria-label="Zebra física" className="field-control w-full border px-3" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Selecione o equipamento</option>{devices.map(x=><option key={x.serial||x.name} value={x.serial} disabled={!x.ready||!x.serial}>{x.name} · {x.port} · {x.ready?"Pronta":"Indisponível"}</option>)}</select>
 {d&&<p className="text-xs">Proteção do visor: {d.level==="all"?"Todos os menus":d.level??"Não verificada"} · Protected Mode: {d.protectedMode??"Não verificado"}</p>}
 <Input aria-label="Novo PIN físico" placeholder="Novo PIN de 4 dígitos" autoComplete="new-password" type="password" inputMode="numeric" maxLength={4} value={pin} onChange={e=>setPin(e.target.value)}/>
 <Input aria-label="Confirmar PIN físico" placeholder="Repita o novo PIN" autoComplete="new-password" type="password" inputMode="numeric" maxLength={4} value={confirm} onChange={e=>setConfirm(e.target.value)}/>
 <label className="flex gap-2 text-xs"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/>Confirmo que quero mudar a senha desta impressora física e guardei o novo PIN.</label>
 <Button type="button" disabled={busy||!d?.ready||d.protectedMode!=="off"||!checked||!/^\d{4}$/.test(pin)||pin!==confirm} onClick={()=>void change()}>Gravar PIN na Zebra física</Button></>}
 <p role="status" className="text-sm">{msg}</p></section>
}
