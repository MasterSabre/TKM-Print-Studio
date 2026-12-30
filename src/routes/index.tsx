import { useCallback, useEffect, useState } from "react";
import { Activity, History, Home, LayoutTemplate, Moon, Printer, Settings2, Sun, UserRound, Wrench } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { usePrintStudio } from "@/hooks/use-print-studio";
import { HomePanel } from "@/components/print-studio/home-panel";
import { Wizard } from "@/components/print-studio/wizard";
import { TemplatesPanel } from "@/components/print-studio/templates-panel";
import { QueuePanel } from "@/components/print-studio/queue-panel";
import { PrinterPanel } from "@/components/print-studio/printer-panel";
import { OperatorSimple } from "@/components/print-studio/operator-simple";
import { OperatorHistory } from "@/components/print-studio/operator-history";
import { validateCompatibility } from "@/lib/print-studio/zpl";
import { localPrinterStatus, type LocalStatus } from "@/lib/print-studio/adapter";
import { FleetMonitor } from "@/components/print-studio/fleet-monitor";
import { PrintMonitor } from "@/components/print-studio/print-monitor";
import { UsbHistory } from "@/components/print-studio/usb-history";
import { TechnicalLock, technicalLogout, technicalStatus } from "@/components/print-studio/technical-lock";
import { toast } from "sonner";
import { DiagnosticsPanel } from "@/components/print-studio/diagnostics-panel";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "TKM Print Studio — Etiquetas ZT230" },
      { name: "description", content: "Crie, valide e imprima etiquetas na Zebra ZT230 via USB local." },
      { property: "og:title", content: "TKM Print Studio" },
      { property: "og:description", content: "Estúdio local de etiquetas e ZPL para Zebra ZT230." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

type Tab = "print" | "templates" | "queue" | "printer" | "diagnostics";
const tabs: { id: Tab; label: string; icon: typeof Printer }[] = [
  { id: "print", label: "Impressão", icon: Printer },
  { id: "templates", label: "Modelos", icon: LayoutTemplate },
  { id: "queue", label: "Fila/Histórico", icon: History },
  { id: "printer", label: "Impressora", icon: Settings2 },
  { id: "diagnostics", label: "Diagnóstico", icon: Activity },
];

export function Index() {
  const [lockOpen,setLockOpen]=useState(false);
  const [mode, setMode] = useState<"operator"|"technical">("operator");
  const studio=usePrintStudio(mode==="technical");
  const [tab, setTab] = useState<Tab>("print");
  const [printView, setPrintView] = useState<"home"|"wizard">("home");
  const [initialId,setInitialId] = useState<string|undefined>();
  const [wizardKey,setWizardKey] = useState(0);
  const [operatorBusy,setOperatorBusy]=useState(false);
  const [usb,setUsb]=useState<LocalStatus|null>(null);
  const [simulation,setSimulation]=useState(false);
  useEffect(()=>{void fetch("/api/printer/fleet",{cache:"no-store"}).then(r=>r.json()).then(x=>setSimulation(x.simulation===true)).catch(()=>setSimulation(false));},[]);
  const refreshUSB=useCallback(async()=>{setUsb(await localPrinterStatus());},[]);
  useEffect(()=>{void refreshUSB();},[refreshUSB,tab,printView]);
  const operator=mode==="operator";
  const visibleTemplates=operator?studio.templates.filter(t=>t.imported?.id!=="9001"):studio.templates;
  const home=()=>{if(operatorBusy)return;setTab("print");setPrintView("home");setInitialId(undefined);setWizardKey(v=>v+1);};
  const openNew=(id?:string)=>{if(operatorBusy)return;setInitialId(id);setWizardKey(v=>v+1);setTab("print");setPrintView("wizard");};
  const openQueue=()=>{if(!operatorBusy)setTab("queue");};
  const openTemplates=()=>setTab("templates");
  const openPrinter=()=>setTab("printer");
  const changeMode=(next:"operator"|"technical")=>{if(operatorBusy)return;if(next==="technical"){setLockOpen(true);return;}setMode("operator");home();void technicalLogout();};
  const unlock=()=>{setLockOpen(false);setMode("technical");home();};
  useEffect(()=>{
    if(mode!=="technical")return;
    let alive=true;const check=async()=>{try{if((await technicalStatus()).authenticated)return;}catch{}
      if(alive){setMode("operator");setTab("print");setPrintView("home");setInitialId(undefined);setWizardKey(v=>v+1);toast.warning("Acesso técnico encerrado. Informe a senha novamente.");}};
    const timer=setInterval(()=>void check(),15000);return()=>{alive=false;clearInterval(timer);};
  },[mode]);
  const showTechnical=()=>setLockOpen(true);
  const operatorNav=[{id:"wizard",label:"Etiquetas",icon:Printer,onClick:()=>openNew(),active:tab==="print"},{id:"queue",label:"Histórico",icon:History,onClick:openQueue,active:tab==="queue"}];
  return (
    <div className="app-shell">
      <header className="topbar sticky top-0 z-40">
        <div className="mx-auto flex min-h-20 max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-8 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:flex-nowrap lg:py-0">
          <button type="button" onClick={home} disabled={operatorBusy} className="flex items-center gap-3 text-left">
            <span className="glass-card flex h-11 w-11 items-center justify-center rounded-[14px] text-cyan"><Printer className="h-5 w-5" /></span>
            <span><span className="block text-[15px] font-extrabold tracking-tight">TKM <span className="font-medium text-muted-foreground">Print Studio</span></span><span className="mt-0.5 block text-[9px] font-bold tracking-[0.18em] text-muted-foreground">ZEBRA ZT230 • V1.1</span></span>
          </button>
          <nav className="nav-capsule order-3 flex w-full gap-1 overflow-x-auto lg:order-none lg:w-auto" aria-label="Navegação principal">
            {operator?operatorNav.map(item=>{const Icon=item.icon;return <button key={item.id} type="button" onClick={item.onClick} disabled={operatorBusy} className={`nav-item flex flex-1 items-center justify-center gap-2 whitespace-nowrap px-3 py-2 text-xs font-bold lg:flex-none ${item.active?"nav-item-active":""}`} aria-current={item.active?"page":undefined}><Icon className="h-4 w-4"/>{item.label}</button>}):
              tabs.filter(item=>simulation||item.id!=="diagnostics").map(item=>{const Icon=item.icon;return <button key={item.id} type="button" onClick={()=>{setTab(item.id);if(item.id==="print")setPrintView("home");}} className={`nav-item flex flex-1 items-center justify-center gap-2 whitespace-nowrap px-3 py-2 text-[11px] font-bold lg:flex-none ${tab===item.id?"nav-item-active":""}`} aria-current={tab===item.id?"page":undefined}><Icon className="h-3.5 w-3.5"/>{item.label}</button>})}
          </nav>
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={()=>studio.setTheme(studio.theme==="dark"?"light":"dark")} className="glass-button h-10 w-10 rounded-full p-0" aria-label={studio.theme==="dark"?"Ativar tema claro":"Ativar tema escuro"}>{studio.theme==="dark"?<Sun className="h-4 w-4"/>:<Moon className="h-4 w-4"/>}</button>
            <button type="button" onClick={()=>changeMode(operator?"technical":"operator")} disabled={operatorBusy} className="glass-button flex min-h-10 gap-2 rounded-[12px] px-3 text-xs font-bold" aria-label={operator?"Modo Técnico":"Modo Operador"}>{operator?<Wrench className="h-4 w-4"/>:<UserRound className="h-4 w-4"/>}<span className="hidden sm:inline">{operator?"Modo Técnico":"Modo Operador"}</span><span className="sm:hidden">{operator?"Técnico":"Operador"}</span></button>
          </div>
        </div>
      </header>
      <main className="relative z-10 mx-auto max-w-[1600px] px-4 py-8 md:px-11 md:py-10 xl:pl-[332px] xl:pr-8">
        {!operator&&<div className="glass-inset mb-6 flex flex-wrap items-center gap-3 p-3 text-xs"><Wrench className="h-4 w-4 text-cyan"/><span className="font-extrabold">Modo Técnico ativo</span><span className="text-muted-foreground">Configurações, catálogo CATALOGO, arquivos ZPL e diagnóstico. Sessão técnica protegida por senha. Ao voltar ao operador, o acesso é encerrado.</span></div>}
        <div role="status" className="glass-inset mb-4 p-3 text-sm font-bold">PORTFÓLIO • Demonstração simulada. Nenhuma impressão física é realizada.</div>
        <PrintMonitor templates={visibleTemplates} onOpen={openNew} operator={operator} locked={operatorBusy}/>
        {studio.catalogState!=="ready"&&<div className="glass-inset mb-4 p-3 text-xs text-muted-foreground">{studio.catalogState==="loading"?"Carregando catálogo local do CATALOGO…":"Catálogo local indisponível. Os modelos de demonstração não serão recriados. Atualize a página."}</div>}
        {(operator||!simulation)&&tab==="print"&&<OperatorSimple key={wizardKey} initialId={initialId} templates={visibleTemplates} settings={studio.settings} recentIds={studio.recentTemplateIds} onToggleFavorite={studio.toggleFavorite} onMarkRecent={studio.markRecent} onBusy={setOperatorBusy} usb={usb} onRefreshUSB={refreshUSB}/>}
        {simulation&&!operator&&tab==="print"&&printView==="home"&&<HomePanel templates={visibleTemplates} settings={studio.settings} jobs={studio.jobs} onNew={()=>openNew()} onOpenPrinter={openPrinter} onOpenQueue={openQueue} usb={usb}/>}
        {simulation&&!operator&&tab==="print"&&printView==="wizard"&&<Wizard key={wizardKey} initialTemplateId={initialId} templates={visibleTemplates} settings={studio.settings} recentTemplateIds={studio.recentTemplateIds} onToggleFavorite={studio.toggleFavorite} onMarkRecent={studio.markRecent} onEnqueue={studio.enqueueJob} onSimulate={studio.simulateJob} onOpenTemplates={openTemplates} onOpenQueue={openQueue} usb={usb} onRefreshUSB={refreshUSB}/>}
        {!operator&&tab==="templates"&&<TemplatesPanel templates={visibleTemplates} settings={studio.settings} onToggleFavorite={studio.toggleFavorite} onUpsert={studio.upsertTemplate} onDuplicate={studio.duplicateTemplate} onDelete={studio.deleteTemplate} onSelect={openNew}/>}
        {tab==="queue"&&<UsbHistory/>}
        {simulation&&tab==="queue"&&!operator&&<QueuePanel jobs={studio.jobs} logs={studio.logs} onSimulate={studio.simulateJob} onCancel={studio.cancelJob} onReprint={studio.reprintJob} onClearLogs={studio.clearLogs} onNew={()=>openNew()}/>}
        {!operator&&tab==="printer"&&<PrinterPanel settings={studio.settings} onUpdate={studio.updateSettings} onReset={studio.resetSettings} onLog={studio.addLog} usb={usb}/>}
        {simulation&&!operator&&tab==="diagnostics"&&<DiagnosticsPanel settings={studio.settings} logs={studio.logs} onEnqueueTest={studio.enqueueTest} onLog={studio.addLog}/>}
      </main>
      <FleetMonitor/><TechnicalLock open={lockOpen} onClose={()=>setLockOpen(false)} onUnlock={unlock}/>
      <footer className="relative z-10 mx-auto flex max-w-[1290px] flex-col gap-2 px-4 pb-8 text-[10px] text-muted-foreground md:flex-row md:items-center md:justify-between md:px-11"><span>TKM Print Studio • preferências neste navegador • histórico USB neste computador</span><span>{operator?"Escolha a etiqueta, confirme o rolo e imprima.":"Impressão e leitura pela ponte USB local."}</span></footer>
    </div>
  );
}
