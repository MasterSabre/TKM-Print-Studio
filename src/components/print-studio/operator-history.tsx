import { useState } from "react";
import { ArrowRight, History, Play, Printer, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { QueueJob } from "@/lib/print-studio/types";
import { friendlyIssue, printerHelp } from "@/lib/print-studio/friendly";
import { EmptyState, Notice, SectionHeader, StatusPill } from "./ui";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function OperatorHistory({jobs,onNew,onSimulate,onCancel,onRepeat}: {jobs:QueueJob[];onNew:()=>void;onSimulate:(id:string)=>void;onCancel:(id:string)=>void;onRepeat:(job:QueueJob)=>string}) {
 const [search,setSearch]=useState("");
 const [repeat,setRepeat]=useState<QueueJob|null>(null);
 const filtered=jobs.filter(j=>j.template.name.toLowerCase().includes(search.toLowerCase()));
 const repeatNow=()=>{if(!repeat)return; try {const id=onRepeat(repeat);onSimulate(id);setRepeat(null);toast.success("Nova simulação iniciada.");}catch(e){toast.error(friendlyIssue(e instanceof Error?e.message:"Confira o rolo de etiquetas com o TI."));}};
 return <section>
  <SectionHeader eyebrow="MODO OPERADOR" title="Simulações" description="Histórico de simulações separado dos trabalhos USB." action={<Button className="glass-button primary-button operator-action" onClick={onNew}><Printer/>Nova etiqueta<ArrowRight/></Button>}/>
  <div className="mb-4"><Notice>A lista abaixo contém somente simulações. Os trabalhos reais aparecem acima.</Notice></div>
  <Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Procurar pelo nome da etiqueta" className="field-control mb-4" aria-label="Procurar etiqueta"/>
  {filtered.length? <div className="space-y-3">{filtered.map(job=><article key={job.id} className="glass-card p-4 sm:p-5">
   <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-base font-extrabold">{job.template.name}</h3><p className="mt-1 text-xs text-muted-foreground">{job.quantity} etiqueta(s) • {new Date(job.createdAt).toLocaleString("pt-BR")}</p></div><StatusPill status={job.status}/></div>
   {job.status==="error"&&<div className="mt-3"><Notice tone="warning">Falha de comunicação simulada. {printerHelp["communication-error"].action}</Notice></div>}
   <div className="mt-4 flex flex-wrap gap-2">
   {(job.status==="pending"||job.status==="error")&&<Button type="button" className="glass-button primary-button" onClick={()=>onSimulate(job.id)}><Play/>{job.status==="error"?"Tentar novamente (simulação)":"Simular impressão"}</Button>}
   {(job.status==="pending"||job.status==="simulating")&&<Button type="button" variant="outline" className="glass-button" onClick={()=>onCancel(job.id)}><X/>Cancelar teste</Button>}
   {job.status!=="simulating"&&job.template.imported&&<Button type="button" variant="outline" className="glass-button" onClick={()=>setRepeat(job)}><RotateCcw/>Repetir etiqueta</Button>}
   </div>
  </article>)}</div>:<EmptyState icon={<History className="h-8 w-8"/>} title={jobs.length?"Nenhuma etiqueta encontrada":"Nenhuma etiqueta ainda"} description="Comece escolhendo um modelo e revisando os dados." action={<Button onClick={onNew} className="glass-button primary-button">Imprimir etiqueta</Button>}/>}
  <Dialog open={!!repeat} onOpenChange={open=>{if(!open)setRepeat(null)}}><DialogContent className="glass-card bg-popover border-glass-border"><DialogHeader><DialogTitle>Repetir esta etiqueta?</DialogTitle><DialogDescription>Será criado um novo teste com {repeat?.quantity} cópia(s), sem impressão física.</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" className="glass-button" onClick={()=>setRepeat(null)}>Voltar</Button><Button className="primary-button glass-button" onClick={repeatNow}>Confirmar simulação</Button></DialogFooter></DialogContent></Dialog>
 </section>
}
