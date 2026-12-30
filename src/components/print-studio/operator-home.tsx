import { ArrowRight, CheckCircle2, CircleHelp, Clock3, History, Printer, Star, Tag, Usb, ShieldCheck } from "lucide-react";
import type { LocalStatus } from "@/lib/print-studio/adapter";
import { UsbHistory } from "./usb-history";
import { Button } from "@/components/ui/button";
import type { LabelTemplate, PrinterSettings, QueueJob } from "@/lib/print-studio/types";
import { importedDimensions } from "@/lib/print-studio/imported-catalog";
import { initialValues, validateCompatibility } from "@/lib/print-studio/zpl";
import { printerHelp } from "@/lib/print-studio/friendly";
import { LabelPreview } from "./label-preview";
import { PrinterIllustration } from "./printer-illustration";
import { StatusPill } from "./ui";

export function OperatorHome({templates, settings, jobs, recentIds, onNew, onSelect, onHistory, onToggleFavorite, onTechnical, usb, onRefreshUSB}: {
  templates:LabelTemplate[];settings:PrinterSettings;jobs:QueueJob[];recentIds:string[];
  usb:LocalStatus|null;onRefreshUSB:()=>Promise<void>;onNew:()=>void;onSelect:(id:string)=>void;onHistory:()=>void;onToggleFavorite:(id:string)=>void;onTechnical:()=>void;
}) {
  const favorites=templates.filter(t=>t.favorite).slice(0,4);
  const recent=recentIds.map(id=>templates.find(t=>t.id===id)).filter((t):t is LabelTemplate=>!!t).slice(0,4);
  const shortcut=(t:LabelTemplate, prefix:string)=>(
    <div key={prefix+t.id} className="glass-inset operator-tile relative min-w-0 rounded-[16px] p-3">
      <button type="button" onClick={()=>onToggleFavorite(t.id)} aria-label={t.favorite ? "Remover "+t.name+" dos favoritos" : "Favoritar "+t.name} className="absolute right-3 top-3 z-10 rounded-full border border-glass-border bg-glass-strong p-2 text-amber"><Star className={t.favorite?"h-4 w-4 fill-current":"h-4 w-4"}/></button>
      <button type="button" className="block w-full text-left" aria-label={"Usar "+t.name} onClick={()=>onSelect(t.id)}>
        <div className="mb-3 flex h-24 items-center justify-center rounded-[12px] bg-glass/30 p-3"><LabelPreview template={t} values={initialValues(t)} settings={settings} className="h-full max-w-full"/></div>
        <h3 className="truncate text-sm font-extrabold">{t.name}</h3><p className="mt-1 text-[11px] text-muted-foreground">{importedDimensions(t)}</p>
        <div className="mt-3 flex justify-between gap-2 text-[11px] font-bold"><span className={validateCompatibility(t,settings).length?"text-amber":"text-mint"}>{validateCompatibility(t,settings).length?"Revisar formato":"Pronto para preparar"}</span><ArrowRight className="h-4 w-4 text-cyan"/></div>
      </button>
    </div>
  );
  return <section>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><div className="eyebrow mb-2">TKM PRINT STUDIO • MODO OPERADOR</div><h1 className="section-title">O que vamos imprimir hoje?</h1><p className="section-subtitle mt-2">Escolha um dos modelos do CATALOGO, preencha os dados e confira antes de finalizar.</p></div><span className={usb?.connected?"pill pill-mint":"pill pill-amber"}><span className="status-dot"/>{usb?.connected?"USB conectada no Windows":usb?"USB não detectada":"Verificando Zebra…"}</span></div>
    <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
      <div className="glass-card p-5 sm:p-7">
        <div className="grid items-center gap-4 md:grid-cols-[1.1fr_.9fr]">
          <div><div className="mb-3 inline-flex items-center gap-2 rounded-full bg-cyan/10 px-3 py-2 text-xs font-bold text-cyan"><Printer className="h-4 w-4"/> Impressão rápida</div><h2 className="text-[25px] font-extrabold leading-tight">Imprimir etiqueta</h2><p className="mt-3 text-sm leading-relaxed text-muted-foreground">Prepare suas etiquetas em poucos passos. Não precisa entender de configurações da impressora.</p><Button type="button" onClick={onNew} className="glass-button primary-button operator-action mt-6 w-full sm:w-auto"><Printer/>Imprimir etiqueta<ArrowRight/></Button></div>
          <div className="mx-auto w-full max-w-[300px]"><PrinterIllustration/></div>
        </div>
        <div className="divider my-5"/><div className="grid gap-3 sm:grid-cols-3">{[["1","Escolha","Veja as miniaturas"],["2","Preencha","Dados e quantidade"],["3","Confira","Revise a prévia"]].map(([n,title,sub])=><div key={n} className="flex items-center gap-2"><span className="operator-step-number">{n}</span><div><div className="text-xs font-extrabold">{title}</div><p className="text-[11px] text-muted-foreground">{sub}</p></div></div>)}</div>
      </div>
      <div className="glass-card p-5 sm:p-6"><div className="eyebrow mb-3">SUA IMPRESSORA</div><div className="flex gap-3"><div className="rounded-[14px] bg-amber/10 p-3 text-amber"><Usb className="h-6 w-6"/></div><div><h2 className="text-base font-extrabold">Zebra ZT230</h2><p className={usb?.connected?"mt-1 text-xs text-mint":"mt-1 text-xs text-amber"}>{usb?.connected?"USB "+usb.port+" · 203 DPI":usb?"USB indisponível":"Consultando Windows…"}</p></div></div><p className="mt-4 text-xs leading-relaxed text-muted-foreground">{usb?.ready?"Fila Windows vazia. Confira o visor e a mídia antes de imprimir.":usb?.message??"Consultando a fila local…"}</p><div className="glass-inset mt-5 flex items-center gap-3 p-4"><Tag className="h-5 w-5 shrink-0 text-cyan"/><div><h3 className="text-xs font-extrabold">Perfil automático de impressão</h3><p className="mt-1 text-xs text-muted-foreground">P: Espaço/Ranhura + Rasgar · G: Contínuo + Cortar</p></div></div><Button type="button" variant="outline" className="glass-button mt-4" onClick={()=>void onRefreshUSB()}>Verificar USB</Button><button type="button" className="mt-5 flex items-center gap-2 text-xs font-bold text-cyan" onClick={onTechnical}><CircleHelp className="h-4 w-4"/>Abrir configurações para o TI <ArrowRight className="h-3 w-3"/></button></div>
    </div>
    <div className="mt-7 grid gap-5 lg:grid-cols-2">
      <section className="glass-card p-5 sm:p-6"><div className="mb-4 flex items-center gap-2"><Star className="h-5 w-5 text-amber"/><div><h2 className="text-lg font-extrabold">Favoritos</h2><p className="text-xs text-muted-foreground">Acesse os modelos que mais usa.</p></div></div>{favorites.length?<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{favorites.map(t=>shortcut(t,"fav"))}</div>:<p className="rounded-[12px] border border-dashed border-glass-border p-5 text-sm text-muted-foreground">Toque na estrela de um modelo para guardar aqui.</p>}</section>
      <section className="glass-card p-5 sm:p-6"><div className="mb-4 flex items-center gap-2"><Clock3 className="h-5 w-5 text-cyan"/><div><h2 className="text-lg font-extrabold">Últimas etiquetas</h2><p className="text-xs text-muted-foreground">Use novamente modelos recentes.</p></div></div>{recent.length?<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{recent.map(t=>shortcut(t,"recent"))}</div>:<p className="rounded-[12px] border border-dashed border-glass-border p-5 text-sm text-muted-foreground">Depois da primeira impressão, seus modelos recentes aparecerão aqui.</p>}</section>
    </div>
    <div className="mt-5"><UsbHistory compact/></div><section className="glass-card mt-5 p-5 sm:p-6"><div className="mb-4 flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><History className="h-5 w-5 text-cyan"/><h2 className="text-lg font-extrabold">Simulações recentes</h2></div><button type="button" className="flex items-center gap-2 text-xs font-bold text-cyan" onClick={onHistory}>Ver histórico<ArrowRight className="h-4 w-4"/></button></div>{jobs.length?jobs.slice(0,3).map(job=><div key={job.id} className="glass-inset mb-2 flex flex-wrap items-center justify-between gap-3 p-3"><div><div className="text-sm font-bold">{job.template.name}</div><p className="mt-1 text-xs text-muted-foreground">{job.quantity} etiqueta(s) • {new Date(job.createdAt).toLocaleString("pt-BR")}</p></div><StatusPill status={job.status}/></div>):<p className="text-sm text-muted-foreground">Nenhuma etiqueta preparada ainda.</p>}</section>
    <details className="glass-card mt-5 p-5 sm:p-6"><summary className="cursor-pointer text-sm font-extrabold"><CircleHelp className="mr-2 inline h-4 w-4 text-cyan"/>Se algo der errado, o que faço?</summary><p className="mt-3 text-xs text-muted-foreground">Orientações gerais. O painel ainda não lê os sensores da impressora.</p><div className="mt-4 grid gap-3 sm:grid-cols-2">{Object.values(printerHelp).map(help=><div key={help.title} className="glass-inset p-3"><div className="text-xs font-extrabold">{help.title}</div><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{help.action}</p></div>)}</div></details>
  </section>
}
