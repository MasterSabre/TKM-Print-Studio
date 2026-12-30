import { useEffect, useState } from "react";
import { History, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { localPrinterHistory, type LocalReceipt } from "@/lib/print-studio/adapter";

export function UsbHistory({compact=false}:{compact?:boolean}) {
  const [jobs,setJobs]=useState<LocalReceipt[]>([]);
  const [state,setState]=useState<"loading"|"ready"|"error">("loading");
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    let active=true;
    setState("loading");
    localPrinterHistory().then(list=>{if(active){setJobs(list);setState("ready");}}).catch(()=>{if(active)setState("error");});
    return()=>{active=false};
  },[revision]);
  return <section className="glass-card mb-5 p-5 sm:p-6">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><History className="h-5 w-5 text-cyan"/><div><div className="eyebrow mb-1">IMPRESSÃO REAL • USB</div><h2 className="text-lg font-extrabold">Trabalhos enviados à Zebra</h2></div></div><Button type="button" variant="outline" className="glass-button" onClick={()=>setRevision(v=>v+1)}><RotateCcw/>Atualizar</Button></div>
    <p className="mb-3 text-xs text-muted-foreground">Aceito pelo Windows significa que os dados foram enviados à fila; confira a saída física e o visor. Não há reenvio automático.</p>
    {state==="loading"?<p className="text-xs text-muted-foreground">Consultando histórico local…</p>:state==="error"?<p className="text-xs text-amber">Histórico USB indisponível. Verifique a ponte local.</p>:!jobs.length?<p className="text-xs text-muted-foreground">Nenhum trabalho real registrado.</p>:(compact?jobs.slice(0,3):jobs).map(j=><div key={j.id} className="glass-inset mb-2 flex flex-wrap items-center justify-between gap-3 p-3"><div><div className="text-sm font-extrabold">{j.modelName??"Teste USB anterior"}{j.jobId? " · nº "+j.jobId:""}</div><p className="mt-1 text-xs text-muted-foreground">{j.quantity!==undefined?j.quantity+" etiqueta(s)":"Quantidade não registrada"}{j.at?" · "+new Date(j.at).toLocaleString("pt-BR"):""}</p></div><span className={j.accepted?"pill pill-mint":"pill pill-amber"}>{j.accepted?"Aceito pelo Windows":"Confira antes de repetir"}</span></div>)}
  </section>
}
