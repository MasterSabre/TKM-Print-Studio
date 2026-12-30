import { useEffect, useRef, useState } from "react";
import { Bell, CheckCircle2, Printer, RefreshCw, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { cancelLocalQueue } from "@/lib/print-studio/adapter";
import type { LabelTemplate } from "@/lib/print-studio/types";
import { Button } from "@/components/ui/button";

export interface PrintProgress {
  state:"sending"|"windows"|"printer"|"restoring"|"unknown";
  remaining:number|null;
  windowsPending:number|null;
  bufferedFormats?:number;
  paused?:boolean;
  paperOut?:boolean;
  ribbonOut?:boolean;
  headOpen?:boolean;
  message:string;
}
function problem(p:PrintProgress) {
  if(p.paperOut)return "Coloque um novo rolo de etiquetas e confira se está bem posicionado.";
  if(p.ribbonOut)return "Falta fita de impressão. Peça ajuda ao TI.";
  if(p.headOpen)return "Feche a tampa de impressão e confira a trava.";
  if(p.paused)return "Impressora pausada. Confira o rolo e pressione PAUSA se o visor estiver normal.";
  if(p.state==="unknown")return p.message;
  return null;
}
export function PrintMonitor({templates,onOpen,operator=false,locked=false}:{templates:LabelTemplate[];onOpen:(id:string)=>void;operator?:boolean;locked?:boolean}) {
  const [sample,setSample]=useState<PrintProgress|null>(null);
  const [checkedAt,setCheckedAt]=useState<number|null>(null);
  const [requesting,setRequesting]=useState(false);
  const [expanded,setExpanded]=useState(true);
  const [lot,setLot]=useState<{quantity:number;name:string;jobId:number}|null>(null);
  useEffect(()=>{const onLot=(e:Event)=>{const l=(e as CustomEvent).detail;if(Number.isInteger(l?.quantity)&&l.quantity>0){setLot(l);setSample(null);wake.current();}};window.addEventListener("tkm-print-lot",onLot);return()=>window.removeEventListener("tkm-print-lot",onLot);},[]);
  const [switchOpen,setSwitchOpen]=useState(false);
  const [target,setTarget]=useState("");
  const [cancelRoll,setCancelRoll]=useState<"P"|"G"|undefined>();
  const [confirm,setConfirm]=useState(false);
  const [cancelBusy,setCancelBusy]=useState(false);
  const [waiting,setWaiting]=useState<string|null>(null);
  const [switchMessage,setSwitchMessage]=useState("");
  const wake=useRef<()=>void>(()=>{});
  useEffect(()=>{
    let alive=true,active=false,recheck=false;
    let timer:ReturnType<typeof setTimeout>|undefined;
    let recentUntil=0,previousKey="",sawWork=false;
    let c:AbortController|undefined;
    const run=async()=>{
      if(!alive||document.hidden)return;
      if(active){recheck=true;return;}
      active=true;setRequesting(true);
      c=new AbortController();
      const timeout=setTimeout(()=>c?.abort(),23000);
      let p:PrintProgress;
      try {
        const r=await fetch("/api/printer/progress",{cache:"no-store",signal:c.signal});
        if(!r.ok)throw Error();
        p=await r.json();
        if(!["printer","windows","unknown","sending","restoring"].includes(p.state))throw Error();
      } catch {
        p={state:"unknown",remaining:null,windowsPending:null,message:"Contador USB indisponível. Confira a conexão e o visor."};
      } finally {clearTimeout(timeout);}
      if(!alive)return;
      setSample(p);setCheckedAt(Date.now());setRequesting(false);
      const busy=p.state==="restoring"||p.state==="sending"||p.state==="windows"||(p.remaining??0)>0||(p.bufferedFormats??0)>0;
      if(busy)sawWork=true;
      const issue=problem(p);
      const key=[p.state,p.remaining,p.windowsPending,p.bufferedFormats,issue].join(":");
      if(key!==previousKey){
        if(issue && (sawWork||Date.now()<recentUntil))toast.warning(issue,{id:"zt230-progress",duration:7000});
        else if(p.state==="printer"&&typeof p.remaining==="number"&&p.remaining>0)toast.info(`${p.remaining} etiqueta(s) restantes no lote`,{id:"zt230-progress",duration:5000});
        else if(p.state==="windows"&&p.windowsPending)toast.info(`${p.windowsPending} trabalho(s) na fila Windows`,{id:"zt230-progress",duration:5000});
        else if(p.state==="printer"&&p.remaining===0&&p.bufferedFormats===0&&p.windowsPending===0&&sawWork){toast.success("Fila vazia e perfil restaurado quando aplicável",{id:"zt230-progress",duration:5000});sawWork=false;}
        previousKey=key;
      }
      active=false;
      // During a TKM job poll promptly; slow down when idle or no USB response.
      const delay=recheck?100:issue?6000:busy||Date.now()<recentUntil?1600:10000;
      recheck=false;
      if(alive&&!document.hidden)timer=setTimeout(run,delay);
    }
    const trigger=()=>{recentUntil=Date.now()+45000;clearTimeout(timer);void run();};
    const visibility=()=>{clearTimeout(timer);if(!document.hidden)void run()};
    wake.current=trigger;
    window.addEventListener("tkm-print-progress",trigger);
    document.addEventListener("visibilitychange",visibility);
    void run();
    return()=>{alive=false;clearTimeout(timer);c?.abort();window.removeEventListener("tkm-print-progress",trigger);document.removeEventListener("visibilitychange",visibility);};
  },[]);
  const issue=sample?problem(sample):null;
  const remaining=sample?.state==="printer"&&typeof sample.remaining==="number"?sample.remaining:null;
  const working=sample?.state==="restoring"||(remaining??0)>0||(sample?.bufferedFormats??0)>0||(sample?.windowsPending??0)>0||sample?.state==="sending";
  const empty=remaining===0&&sample?.bufferedFormats===0&&sample?.windowsPending===0;
  useEffect(()=>{
    if(waiting&&empty&&!locked){const id=waiting;setWaiting(null);onOpen(id);toast.success("Fila vazia. Confira o novo modelo e troque o rolo se necessário.");}
  },[waiting,empty,onOpen,locked]);
  const beginSwitch=()=>{setTarget("");setCancelRoll(undefined);setConfirm(false);setSwitchMessage("");setSwitchOpen(true)};
  const cancelAndSwitch=async()=>{
    if(!confirm||!target||cancelBusy)return;
    setCancelBusy(true);setSwitchMessage("");
    try{
      const r=await cancelLocalQueue(cancelRoll);
      if(r.cleared||r.cancellationRequested){setLot(null);setWaiting(target);setSwitchOpen(false);toast.success(r.message);}
      else {setSwitchMessage(r.message);toast.warning(r.message);}
      wake.current();
    }catch{setSwitchMessage("Não foi possível confirmar o cancelamento. Confira a fila e o visor.");}
    finally{setCancelBusy(false);}
  }
  const eligible=templates.filter(t=>t.imported&&!t.imported.physicalBlocked&&t.widthMm<=104&&t.heightMm>=12.7);
  const next=eligible.find(t=>t.id===target);
  const counted=lot&&remaining!==null&&remaining>0&&remaining<=lot.quantity&&sample?.windowsPending===0&&sample?.bufferedFormats===1?lot.quantity-remaining:null;
  return <section className="glass-card mb-5 p-4 sm:p-5" aria-label="Monitor da fila de impressão">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <button type="button" className="flex items-center gap-3 text-left" onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded}><div className={issue?"rounded-[12px] bg-amber/10 p-2.5 text-amber":"rounded-[12px] bg-cyan/10 p-2.5 text-cyan"}>{issue?<TriangleAlert className="h-5 w-5"/>:empty?<CheckCircle2 className="h-5 w-5"/>:<Bell className="h-5 w-5"/>}</div><div><div className="eyebrow mb-1">{operator?"IMPRESSORA":"FILA DE IMPRESSÃO • AO VIVO"}</div><h2 className="text-sm font-extrabold">{issue?"Verifique a Zebra":empty?(operator?"Pronta · fila vazia":"Zebra informa fila vazia"):sample?.state==="restoring"?"Restaurando perfil da impressora":working?"Impressão em andamento":"Consultando a impressora"}</h2></div></button>
      <div className="flex items-center gap-2"><span className={issue?"pill pill-amber":"pill pill-cyan"}>{remaining===null?"Aguardando contador":remaining+" restante(s)"}</span><Button type="button" variant="outline" className="glass-button" aria-label="Atualizar fila de impressão" onClick={()=>wake.current()} disabled={requesting}><RefreshCw className={requesting?"animate-spin":""}/></Button><Button type="button" className="glass-button" onClick={beginSwitch} disabled={locked}>Trocar etiqueta</Button></div>
    </div>
    {operator&&expanded&&<div className="mt-3" aria-live="polite">
      {issue?<p className="rounded-xl bg-amber/10 p-3 text-sm font-bold text-amber">{sample?.state==="unknown"?"Não foi possível consultar a impressora. Confira se está ligada e conectada.":issue}</p>:null}
      {counted!==null&&lot&&<div className="mt-2"><div className="flex justify-between gap-2 text-sm font-bold"><span>{counted} de {lot.quantity} processadas no lote</span><span>{remaining} restantes</span></div><div role="progressbar" aria-label="Progresso do lote" aria-valuenow={counted} aria-valuemin={0} aria-valuemax={lot.quantity} className="mt-2 h-2 overflow-hidden rounded-full bg-glass-strong"><div className="h-full rounded-full bg-cyan" style={{width:100*counted/lot.quantity+"%"}}/></div></div>}
      {empty&&lot&&!issue&&<p className="mt-2 text-xs text-muted-foreground">Fila vazia. Confira se todas as etiquetas saíram.</p>}
      {!issue&&remaining===null&&<p className="text-xs text-muted-foreground">Aguardando informação da impressora…</p>}
    </div>}
    {!operator&&expanded&&<div className="mt-4 grid gap-3 sm:grid-cols-3" aria-live="polite">
      <div className="glass-inset p-3"><div className="text-[11px] text-muted-foreground">Etiquetas restantes no lote</div><strong className="mt-1 block text-2xl font-extrabold">{remaining??"—"}</strong><p className="text-[10px] text-muted-foreground">Leitura da Zebra (USB)</p></div>
      <div className="glass-inset p-3"><div className="text-[11px] text-muted-foreground">Trabalhos na fila Windows</div><strong className="mt-1 block text-2xl font-extrabold">{sample?.windowsPending??"—"}</strong><p className="text-[10px] text-muted-foreground">Antes de chegar à impressora</p></div>
      <div className="glass-inset p-3"><div className="text-[11px] text-muted-foreground">Formatos na memória da Zebra</div><strong className="mt-1 block text-2xl font-extrabold">{sample?.state==="printer"?sample.bufferedFormats??"—":"—"}</strong><p className="text-[10px] text-muted-foreground">Não é uma contagem de etiquetas</p></div>
      {issue&&<p className="sm:col-span-3 text-xs font-bold text-amber">{issue}</p>}
      <p className="sm:col-span-3 text-[10px] text-muted-foreground">{checkedAt?"Última consulta: "+new Date(checkedAt).toLocaleTimeString("pt-BR"):"Consultando…"} · Sem resposta, a contagem fica indisponível; não estimamos impressões.</p>
    </div>}
    {waiting&&<div className="mt-3 flex flex-wrap justify-between gap-2 glass-inset p-3 text-xs"><span>Aguardando a Zebra zerar para abrir {templates.find(t=>t.id===waiting)?.name??"o novo modelo"}.</span><button className="font-bold text-cyan" onClick={()=>setWaiting(null)}>Cancelar troca</button></div>}
    <Dialog open={switchOpen} onOpenChange={open=>{if(!cancelBusy)setSwitchOpen(open)}}>
      <DialogContent className="glass-card border-glass-border bg-popover text-popover-foreground sm:rounded-[19px]">
        <DialogHeader><DialogTitle>Trocar etiqueta sem misturar trabalhos</DialogTitle><DialogDescription>Escolha o próximo modelo. A troca nunca imprime automaticamente.</DialogDescription></DialogHeader>
        <label className="field-label" htmlFor="next-label">Próxima etiqueta</label>
        <select id="next-label" className="field-control w-full" value={target} onChange={e=>{setTarget(e.target.value);setConfirm(false)}}><option value="">Selecione o modelo</option>{eligible.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>
        {next&&<div className="glass-inset p-3 text-xs"><strong>Rolo {next.imported?.roll} · {next.widthMm} × {next.heightMm} mm</strong><p className="mt-1 text-muted-foreground">{next.imported?.roll==="G"?"Amarelo contínuo + cortar. Confirme o cortador físico antes de imprimir.":"Branco 60 × 60 · Espaço/Ranhura + Rasgar."}</p></div>}
        {!empty&&<><p className="text-xs text-muted-foreground">Restantes na Zebra: {remaining??"não informado"} · Fila Windows: {sample?.windowsPending??"não informada"}. A última etiqueta em impressão pode terminar.</p><label className="field-label">Fila a cancelar</label><select aria-label="Fila a cancelar" className="field-control w-full" value={cancelRoll??""} onChange={e=>setCancelRoll(e.target.value?(e.target.value as "P"|"G"):undefined)}><option value="">Automático (uma única fila pendente)</option><option value="P">ZEBRAP</option><option value="G">ZEBRAG</option></select><label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={confirm} disabled={cancelBusy} onChange={e=>setConfirm(e.target.checked)}/><span>Confirmo cancelar todos os trabalhos pendentes na memória desta Zebra. Trabalhos Windows de outros aplicativos serão protegidos; trabalhos internos de outras origens podem ser cancelados.</span></label></>}
        {switchMessage&&<p className="text-xs font-bold text-amber">{switchMessage}</p>}
        <DialogFooter><Button variant="outline" disabled={cancelBusy} onClick={()=>setSwitchOpen(false)}>Voltar</Button>{empty?<Button disabled={!target} className="glass-button primary-button" onClick={()=>{setLot(null);setSwitchOpen(false);onOpen(target)}}>Abrir modelo</Button>:<><Button variant="outline" disabled={!target||cancelBusy} onClick={()=>{setWaiting(target);setSwitchOpen(false);wake.current()}}>Aguardar fila</Button><Button disabled={!target||!confirm||cancelBusy} className="glass-button primary-button" onClick={()=>void cancelAndSwitch()}>{cancelBusy?"Cancelando…":"Limpar fila e trocar"}</Button></>}</DialogFooter>
      </DialogContent>
    </Dialog>
  </section>
}
