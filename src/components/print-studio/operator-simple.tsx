import { useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, Minus, Plus, Printer, Search, Star, Clock3, Tag, AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { LabelTemplate, PrinterSettings, PrintValues } from "@/lib/print-studio/types";
import { initialValues, validateCompatibility, validatePrint } from "@/lib/print-studio/zpl";
import { importedDimensions } from "@/lib/print-studio/imported-catalog";
import { prepareLocalProfile, printLocalLabel, type LocalStatus } from "@/lib/print-studio/adapter";
import { friendlyIssue } from "@/lib/print-studio/friendly";
import { LabelPreview } from "./label-preview";
import { Notice } from "./ui";

const plain=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR");
export function OperatorSimple({templates,settings,recentIds,initialId,usb,onRefreshUSB,onToggleFavorite,onMarkRecent,onBusy}:{
  templates:LabelTemplate[];settings:PrinterSettings;recentIds:string[];initialId?:string|undefined;usb:LocalStatus|null;
  onRefreshUSB:()=>Promise<void>;onToggleFavorite:(id:string)=>void;onMarkRecent:(id:string)=>void;onBusy:(value:boolean)=>void;
}) {
  const initial=templates.find(t=>t.id===initialId);
  const [id,setId]=useState(initial?.id??"");
  const [search,setSearch]=useState("");
  const [filter,setFilter]=useState<"all"|"favorites"|"recent"|"P"|"G">("all");
  const [values,setValues]=useState<PrintValues>(initial?initialValues(initial):{});
  const [qty,setQty]=useState(1);
  const [prepared,setPrepared]=useState(false);
  const [busy,setBusy]=useState<"prepare"|"print"|null>(null);
  const [result,setResult]=useState<{tone:"success"|"warning";text:string}|null>(null);
  const [sent,setSent]=useState(false);
  const [nextSequence,setNextSequence]=useState<number|null>(null);
  const busyRef=useRef(false);
  const selected=templates.find(t=>t.id===id);
  const sequential=selected?.imported?.id==="104";
  const startNumber=Number(values["ksequencialk"]??"1");
  const filtered=useMemo(()=>{
    const q=plain(search.trim());
    let list=templates.filter(t=>plain(t.name+" "+t.code).includes(q)&&(filter==="all"||(filter==="favorites"?t.favorite:filter==="recent"?recentIds.includes(t.id):t.imported?.roll===filter)));
    if(filter==="recent")list=[...list].sort((a,b)=>recentIds.indexOf(a.id)-recentIds.indexOf(b.id));
    return list;
  },[templates,search,filter,recentIds]);
  const choose=(t:LabelTemplate)=>{
    if(busyRef.current)return;
    setNextSequence(null);setId(t.id);setValues(initialValues(t));setQty(1);setPrepared(false);setResult(null);setSent(false);
  };
  const clear=()=>{if(!busyRef.current){setNextSequence(null);setId("");setResult(null);setPrepared(false);setSent(false);}};
  const blocked=selected?validateCompatibility(selected,settings).length>0||!selected.imported:false;
  const validation=selected?validatePrint(selected,values,settings,qty):{errors:[],warnings:[]};
  const roll=selected?.imported?.roll;
  const wake=()=>window.dispatchEvent(new Event("tkm-print-progress"));
  const finish=()=>{busyRef.current=false;onBusy(false);setBusy(null);void onRefreshUSB();wake();};
  const prepare=async()=>{
    if(!selected?.imported||blocked||busyRef.current||!usb?.connected)return;
    busyRef.current=true;onBusy(true);setBusy("prepare");setResult(null);setPrepared(false);
    try{
      const r=await prepareLocalProfile(selected.imported.id,roll==="G");
      setPrepared(true);setResult({tone:r.paused?"warning":"success",text:r.paused?"Rolo configurado. Pressione PAUSA na impressora e depois clique em Imprimir.":"Rolo confirmado. Pode imprimir."});
    }catch(e){setResult({tone:"warning",text:e instanceof Error?friendlyIssue(e.message):"Confira a impressora e tente preparar o rolo de novo."});}
    finally{finish();}
  };
  const send=async()=>{
    if(!selected?.imported||!prepared||blocked||validation.errors.length||busyRef.current||sent)return;
    busyRef.current=true;onBusy(true);setBusy("print");setResult(null);setSent(true);wake();
    try{
      const r=await printLocalLabel(selected.imported.id,values,qty,crypto.randomUUID(),roll==="G");
      if(r.accepted){
        onMarkRecent(selected.id);
        window.dispatchEvent(new CustomEvent("tkm-print-lot",{detail:{quantity:qty,name:selected.name,jobId:r.jobId}}));
        if(sequential)setNextSequence(startNumber+qty);
        setResult({tone:"success",text:sequential?`Sequência ${startNumber} a ${startNumber+qty-1} enviada. Confira as etiquetas na saída.`:`${qty} etiqueta(s) enviadas. Acompanhe o restante na fila acima.`});
      }
    }catch(e){
      const definite=e instanceof Error&&(e as Error&{notSent?:boolean}).notSent;
      if(definite)setSent(false);
      setResult({tone:"warning",text:(e instanceof Error?friendlyIssue(e.message):"Não foi possível confirmar o envio.")+(definite?" Nenhuma etiqueta foi enviada.":" Confira a saída antes de repetir.")});
    }finally{finish();}
  };
  const continueSequence=()=>{
    if(!sequential||nextSequence===null||nextSequence>999999||busyRef.current)return;
    setValues(old=>({...old,ksequencialk:String(nextSequence)}));setQty(1);setSent(false);setNextSequence(null);setResult({tone:"success",text:"Sequência mantida. A fila anterior precisa estar vazia."});
  };
  if(!selected)return <section aria-label="Escolher etiqueta">
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><div className="eyebrow mb-2">MODO OPERADOR</div><h1 className="section-title">Qual etiqueta vamos imprimir?</h1><p className="section-subtitle mt-2">Toque em um modelo para preencher e imprimir.</p></div><span className="pill pill-cyan">{filtered.length} modelos</span></div>
    <div className="glass-card mb-5 p-4">
      <div className="relative"><Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground"/><Input autoComplete="off" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar por nome ou código" aria-label="Buscar etiqueta" className="field-control h-14 pl-12 text-base"/></div>
      <div className="mt-3 flex flex-wrap gap-2" aria-label="Filtrar etiquetas">
        {([{key:"all",label:"Todas"},{key:"favorites",label:"Favoritas"},{key:"recent",label:"Recentes"},{key:"P",label:"Rolo branco"},{key:"G",label:"Rolo amarelo"}] as const).map(f=><Button key={f.key} type="button" variant="outline" aria-pressed={filter===f.key} className={`min-h-11 ${filter===f.key?"primary-button":"glass-button"}`} onClick={()=>setFilter(f.key)}>{f.key==="favorites"?<Star/>:f.key==="recent"?<Clock3/>:f.key==="P"||f.key==="G"?<span className={`h-4 w-4 rounded-full border border-slate-400 ${f.key==="P"?"bg-white":"bg-yellow-300"}`}/>:null}{f.label}</Button>)}
      </div>
    </div>
    {filtered.length===0?<div className="glass-card p-8 text-center text-muted-foreground">Nenhuma etiqueta encontrada. Tente outro nome ou filtro.</div>:<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{filtered.map(t=>{
      const unavailable=validateCompatibility(t,settings).length>0||!t.imported;
      return <article key={t.id} className="glass-card relative min-w-0 overflow-hidden p-3">
        <button type="button" aria-label={(t.favorite?"Remover dos favoritos: ":"Favoritar: ")+t.name} onClick={()=>onToggleFavorite(t.id)} className="glass-button absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full text-amber"><Star className={t.favorite?"fill-current":""}/></button>
        <button type="button" onClick={()=>choose(t)} className="block w-full text-left" aria-label={"Escolher "+t.name}>
          <div className="flex h-40 items-center justify-center rounded-xl bg-glass/35 p-3"><LabelPreview template={t} values={initialValues(t)} settings={settings} className="h-full max-w-full"/></div>
          <h2 className="mt-3 min-h-10 text-sm font-extrabold leading-snug">{t.name}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs"><span className={`rounded-full border px-2 py-1 font-bold ${t.imported?.roll==="G"?"border-yellow-400/60 bg-yellow-300 text-slate-900":"border-slate-300 bg-white text-slate-800"}`}>{t.imported?.roll==="G"?"Amarelo":"Branco"}</span><span className="text-muted-foreground">{importedDimensions(t)}</span></div>
          <div className={`mt-3 flex min-h-10 items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold ${unavailable?"bg-amber/10 text-amber":"bg-cyan/10 text-cyan"}`}>{unavailable?<><AlertTriangle className="h-4 w-4"/>Consulte o TI</>:<><Printer className="h-4 w-4"/>Escolher etiqueta</>}</div>
        </button>
      </article>;
    })}</div>}
  </section>;

  return <section aria-label="Preparar e imprimir">
    <div className="mb-5 flex flex-wrap items-center gap-4"><Button variant="outline" className="glass-button min-h-11" disabled={!!busy} onClick={clear}><ArrowLeft/>Todas as etiquetas</Button><div className="min-w-0"><div className="eyebrow mb-1">PREPARAR E IMPRIMIR</div><h1 className="text-xl font-extrabold sm:text-2xl">{selected.name}</h1></div></div>
    <div className="grid items-start gap-5 lg:grid-cols-[1fr_1fr]">
      <div className="glass-card p-5 sm:p-6"><h2 className="mb-4 text-base font-extrabold">Prévia da etiqueta</h2><div className="mx-auto flex max-w-[440px] justify-center"><LabelPreview template={selected} values={values} settings={settings} className="w-full max-h-[490px]"/></div><p className="mt-3 text-center text-xs text-muted-foreground">{importedDimensions(selected)}</p></div>
      <div className="glass-card space-y-5 p-5 sm:p-6">
        {blocked?<Notice tone="warning">Esta etiqueta precisa de verificação pelo TI antes de imprimir. Não será enviada à impressora.</Notice>:<>
          {selected.fields.length>0?<div><h2 className="mb-3 text-base font-extrabold">Preencha os dados</h2><div className="grid gap-3 sm:grid-cols-2">{selected.fields.map(f=><div key={f.id}><label htmlFor={f.id} className="field-label">{f.label}{f.required?" *":""}</label><Input id={f.id} disabled={!!busy||sent} readOnly={sequential&&f.key==="ksequencialk"} className="field-control min-h-12" value={values[f.key]??""} maxLength={f.maxLength} onChange={e=>setValues(old=>({...old,[f.key]:e.target.value}))}/>{validation.errors.filter(e=>e.field===f.key).map(e=><p className="mt-1 text-xs text-amber" key={e.message}>{friendlyIssue(e.message)}</p>)}</div>)}</div></div>:null}
          <div><label htmlFor="operator-quantity" className="text-base font-extrabold">Quantas etiquetas?</label><div className="mt-3 flex items-center gap-2"><Button variant="outline" className="glass-button h-14 w-14" aria-label="Diminuir quantidade" disabled={qty<=1||!!busy||sent} onClick={()=>setQty(q=>Math.max(1,q-1))}><Minus/></Button><Input id="operator-quantity" className="field-control h-14 min-w-0 flex-1 text-center text-2xl font-extrabold" type="number" min={1} max={500} step={1} value={qty} disabled={!!busy||sent} onChange={e=>setQty(Number(e.target.value))}/><Button variant="outline" className="glass-button h-14 w-14" aria-label="Aumentar quantidade" disabled={qty>=500||!!busy||sent} onClick={()=>setQty(q=>Math.min(500,q+1))}><Plus/></Button></div>{qty>=50&&<p className="mt-2 text-sm text-amber">Confira a quantidade: {qty} etiquetas.</p>}{sequential&&qty>=1&&Number.isInteger(qty)&&<p className="mt-3 rounded-xl bg-cyan/10 p-3 text-sm font-bold text-cyan">Numeração automática: {startNumber} a {startNumber+qty-1}. Reinicia ao escolher a etiqueta novamente.</p>}</div>
          <div className="glass-inset rounded-xl p-4"><div className="flex items-center gap-3"><div className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-slate-400 ${roll==="G"?"bg-yellow-300 text-slate-900":"bg-white text-slate-800"}`}><Tag className="h-7 w-7"/></div><div><h2 className="font-extrabold">{roll==="G"?"Coloque o rolo amarelo":"Coloque o rolo branco"}</h2><p className="mt-1 text-xs text-muted-foreground">{roll==="G"?`Rolo contínuo, largura compatível com ${importedDimensions(selected)}. Confirme que o cortador está instalado.`:"Etiquetas de 60 × 60 mm com espaço entre elas."}</p></div></div>
            <Button type="button" className={`mt-4 min-h-12 w-full ${prepared?"glass-button":"primary-button"}`} variant={prepared?"outline":"default"} disabled={!!busy||sent||!usb?.connected} onClick={()=>void prepare()}>{prepared?<Check/>:busy==="prepare"?<RefreshCw className="animate-spin"/>:<Tag/>}{busy==="prepare"?"Preparando…":prepared?"Rolo confirmado · verificar novamente":"Rolo colocado — preparar impressora"}</Button>
            {!usb?.connected&&<Button variant="outline" className="glass-button mt-2 w-full" onClick={()=>void onRefreshUSB()}>Verificar impressora</Button>}
          </div>
          {validation.errors.filter(e=>!e.field).map(e=><Notice tone="warning" key={e.message}>{friendlyIssue(e.message)}</Notice>)}
          {result&&<div aria-live="polite"><Notice tone={result.tone}>{result.text}</Notice></div>}
          {!sent?<Button type="button" className="primary-button operator-action min-h-14 w-full text-base" disabled={!prepared||!!busy||validation.errors.length>0||!usb?.connected} onClick={()=>void send()}><Printer/>{busy==="print"?"Enviando…":`Imprimir ${qty} etiqueta${qty===1?"":"s"}`}</Button>:<div className="space-y-2">{sequential&&nextSequence!==null&&nextSequence<=999999&&<Button type="button" className="primary-button operator-action min-h-14 w-full" disabled={!!busy} onClick={continueSequence}>Continuar a partir de {nextSequence}</Button>}<Button type="button" variant={sequential?"outline":"default"} className="glass-button operator-action min-h-14 w-full" disabled={!!busy} onClick={clear}>Escolher outra etiqueta<ArrowLeft/></Button></div>}
        </>}
      </div>
    </div>
  </section>;
}
