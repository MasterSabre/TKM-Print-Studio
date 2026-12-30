import { useState } from "react";
import { AlertOctagon, Check, ClipboardCheck, Download, FileCog, Pause, Play, Printer, RotateCcw, Unplug } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { PrinterSettings, StudioLog } from "@/lib/print-studio/types";
import { printerHelp, type HelpScenario } from "@/lib/print-studio/friendly";
import { downloadText } from "@/lib/print-studio/download";
import { Notice, SectionHeader } from "./ui";

type Scenario = "not-checked" | "normal" | "no-paper" | "no-ribbon" | "head-open" | "paused" | "offline" | "communication-error";

const scenarioLabels: Record<Scenario, string> = { "not-checked": "Não verificado", normal: "Cenário normal simulado", "no-paper": "Simular sem papel", "no-ribbon": "Simular ribbon ausente", "head-open": "Simular cabeçote aberto", paused: "Simular pausa", offline: "Simular offline", "communication-error": "Simular erro de comunicação" };

export function DiagnosticsPanel({ settings, logs, onEnqueueTest, onLog }: { settings: PrinterSettings; logs: StudioLog[]; onEnqueueTest: () => string; onLog: (message: string, level?: "info" | "warning" | "error") => void }) {
  const [scenario, setScenario] = useState<Scenario>("not-checked");
  const [testOpen, setTestOpen] = useState(false);
  const [mediaConfirmed, setMediaConfirmed] = useState(false);
  const [calibrationConfirmed, setCalibrationConfirmed] = useState(false);
  const status = (key: string) => {
    if (scenario === "not-checked") return { label: "Não verificado", className: "text-muted-foreground" };
    if (scenario === "no-paper" && key === "paper") return { label: "Sem papel • DEMO", className: "text-amber" };
    if (scenario === "no-ribbon" && key === "ribbon") return { label: "Ribbon ausente • DEMO", className: "text-amber" };
    if (scenario === "head-open" && key === "head") return { label: "Cabeçote aberto • DEMO", className: "text-amber" };
    if (scenario === "paused" && key === "pause") return { label: "Pausada • DEMO", className: "text-amber" };
    if (scenario === "offline" && key === "communication") return { label: "Offline • DEMO", className: "text-amber" };
    if (scenario === "communication-error" && key === "communication") return { label: "Erro de comunicação • DEMO", className: "text-amber" };
    if (key === "communication") return { label: "Ponte indisponível", className: "text-amber" };
    if (key === "ribbon" && settings.method === "direct") return { label: "Não se aplica • térmica direta", className: "text-muted-foreground" };
    return { label: "OK • SIMULADO", className: "text-mint" };
  };
  const items = [["paper", "Papel / mídia"], ["ribbon", "Ribbon"], ["head", "Cabeçote"], ["pause", "Pausa"], ["communication", "Comunicação"]] as const;
  const exportReport = () => {
    downloadText("tkm-print-studio-relatorio.json", JSON.stringify({ app: "TKM Print Studio", mode: "local-simulated", generatedAt: new Date().toISOString(), settings, diagnosticScenario: scenario, note: "Nenhum indicador físico foi lido." }, null, 2), "application/json");
    toast.success("Relatório de configuração exportado.");
  };
  const exportLogs = () => { downloadText("tkm-print-studio-diagnostico-logs.txt", logs.map((log) => `${log.at} [${log.level}] ${log.message}`).join("\n") || "Sem logs locais."); toast.success("Logs exportados."); };
  const runTest = () => { if (!mediaConfirmed) return; try { onEnqueueTest(); } catch (error) { toast.error(error instanceof Error ? error.message : "Perfil incompatível."); return; } onLog("Teste de uma cópia enviado para a fila simulada."); setTestOpen(false); setMediaConfirmed(false); toast.success("Teste de uma cópia adicionado à fila simulada."); };
  const confirmCalibration = () => { if (!calibrationConfirmed) return; onLog("Orientação de calibração manual registrada; nenhum comando foi enviado.", "warning"); toast.success("Orientação registrada. Nenhum comando foi enviado."); };
  return (
    <section>
      <SectionHeader eyebrow="DIAGNÓSTICO • MODO DEMO" title="Verificação sem adivinhar" description="Todos os cenários abaixo são demonstrações locais. Consulte a conexão USB em Impressora. Os sensores abaixo são simulados." action={<div className="flex gap-2"><Button type="button" variant="outline" onClick={exportReport} className="glass-button"><FileCog />Relatório</Button><Button type="button" variant="outline" onClick={exportLogs} className="glass-button"><Download />Logs</Button></div>} />
      <div className="grid gap-5 xl:grid-cols-[1fr_0.9fr]">
        <div className="space-y-5">
          <section className="glass-card p-5 sm:p-6"><div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><div className="eyebrow mb-2">CENÁRIO DE DEMONSTRAÇÃO</div><h2 className="text-sm font-extrabold">Indicadores da ZT230</h2></div><Select value={scenario} onValueChange={(value) => { setScenario(value as Scenario); onLog(`Cenário de diagnóstico alterado: ${scenarioLabels[value as Scenario]}.`, "warning"); }}><SelectTrigger className="field-control sm:w-64"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(scenarioLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></div><div className="mt-6 space-y-3">{items.map(([key, label]) => { const current = status(key); return <div key={key} className="flex items-center gap-3 rounded-[13px] border border-glass-border bg-glass/30 p-4"><span className={`status-dot ${current.className === "text-mint" ? "status-dot-mint" : ""}`} /><div className="flex-1 text-xs font-extrabold">{label}</div><span className={`text-right text-[11px] font-bold ${current.className}`}>{current.label}</span></div>; })}</div><div className="mt-5"><Notice tone="warning">Não há leitura de sensores neste preview. “OK” aparece somente como resultado de um cenário SIMULADO escolhido por você.</Notice></div></section>
          {scenario in printerHelp&&<section className="glass-card p-5"><div className="eyebrow mb-2">ORIENTAÇÃO PARA O OPERADOR • SIMULADA</div><h2 className="text-base font-extrabold">{printerHelp[scenario as HelpScenario].title}</h2><p className="mt-2 text-sm text-muted-foreground">{printerHelp[scenario as HelpScenario].action}</p></section>}
          <section className="glass-card p-5 sm:p-6"><div className="mb-5 flex items-center gap-3"><ClipboardCheck className="h-5 w-5 text-mint" /><div><div className="eyebrow mb-2">CHECKLIST</div><h2 className="text-sm font-extrabold">Antes de qualquer teste futuro</h2></div></div><div className="grid gap-3 sm:grid-cols-2">{["Mídia correta e bem posicionada", "Ribbon compatível, se aplicável", "Sensor adequado ao gap ou marca", "Cabeçote fechado e travas firmes", "Etiqueta sem excesso de texto", "Uma cópia para o primeiro teste"].map((item) => <div key={item} className="flex items-start gap-2 text-[11px] text-muted-foreground"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mint" />{item}</div>)}</div><Button type="button" onClick={() => setTestOpen(true)} className="glass-button primary-button mt-5"><Printer />Teste de etiqueta • 1 cópia</Button></section>
        </div>
        <div className="space-y-5">
          <section className="glass-card p-5 sm:p-6"><div className="mb-4 flex items-center gap-3"><RotateCcw className="h-5 w-5 text-lilac" /><div><div className="eyebrow mb-2">CALIBRAÇÃO MANUAL</div><h2 className="text-sm font-extrabold">Procedimento no painel, não no app</h2></div></div><ol className="space-y-3 text-[11px] leading-relaxed text-muted-foreground"><li><span className="font-bold text-foreground">1.</span> Instale a mídia e, se necessário, o ribbon; feche o cabeçote e ligue a ZT230.</li><li><span className="font-bold text-foreground">2.</span> No painel da impressora, abra a rotina de calibração de mídia/ribbon indicada no guia oficial da ZT230.</li><li><span className="font-bold text-foreground">3.</span> Siga as mensagens do display e aguarde a alimentação das etiquetas. Não desligue durante a rotina.</li><li><span className="font-bold text-foreground">4.</span> Se o resultado não corresponder à mídia, pare e consulte o manual; não repita comandos às cegas.</li></ol><a href="https://www.zebra.com/br/pt/support-downloads/printers/industrial/zt230.html" target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-2 text-[11px] font-bold text-cyan hover:underline"><CircleHelpIcon />Abrir referência oficial ZT230</a><label className="mt-5 flex cursor-pointer items-start gap-3 text-[11px] leading-relaxed"><input type="checkbox" checked={calibrationConfirmed} onChange={(event) => setCalibrationConfirmed(event.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--cyan)]" /><span>Li as instruções e entendo que o app não executa calibração nem altera firmware.</span></label><Button type="button" onClick={confirmCalibration} disabled={!calibrationConfirmed} variant="outline" className="glass-button mt-4 w-full"><Check />Registrar que li a orientação</Button></section>
          <section className="glass-card p-5 sm:p-6"><div className="mb-4 flex items-center gap-3"><Unplug className="h-5 w-5 text-amber" /><div><div className="eyebrow mb-2">COMUNICAÇÃO</div><h2 className="text-sm font-extrabold">Estado da comunicação</h2></div></div><div className="space-y-3 text-[11px] leading-relaxed text-muted-foreground"><p>A ponte local consulta a fila USB do Windows; não confirma sensores ou saída física.</p><p>Imprima um modelo validado pelo fluxo Nova impressão após confirmar a mídia.</p><div className="flex items-center gap-2 text-amber"><Pause className="h-4 w-4" />O botão de teste desta tela permanece simulado.</div></div><a href="https://www.zebra.com/br/pt/support-downloads/software/printer-software/browser-print.html" target="_blank" rel="noreferrer" className="mt-4 inline-flex text-[11px] font-bold text-cyan hover:underline">Documentação Zebra Browser Print</a></section>
        </div>
      </div>
      <Dialog open={testOpen} onOpenChange={setTestOpen}><DialogContent className="glass-card border-glass-border bg-popover text-popover-foreground sm:rounded-[19px]"><DialogHeader><DialogTitle>Confirmar teste simulado</DialogTitle><DialogDescription>Uma etiqueta de teste DEMO será criada na fila local. Nenhum comando será enviado à impressora.</DialogDescription></DialogHeader><div className="glass-inset p-4 text-xs text-muted-foreground">Mídia: {settings.mediaWidthMm}×{settings.mediaHeightMm} mm • {settings.dpi} DPI • 1 cópia.</div><label className="flex cursor-pointer items-start gap-3 text-xs leading-relaxed"><input type="checkbox" checked={mediaConfirmed} onChange={(event) => setMediaConfirmed(event.target.checked)} className="mt-1 h-4 w-4 accent-[var(--cyan)]" /><span>Confirmo que revisei a mídia e quero apenas adicionar o teste à fila simulada.</span></label><DialogFooter><Button type="button" variant="outline" onClick={() => setTestOpen(false)} className="glass-button">Cancelar</Button><Button type="button" onClick={runTest} disabled={!mediaConfirmed} className="glass-button primary-button"><Play />Adicionar teste à fila</Button></DialogFooter></DialogContent></Dialog>
    </section>
  );
}

function CircleHelpIcon() {
  return <AlertOctagon className="h-3.5 w-3.5" />;
}
