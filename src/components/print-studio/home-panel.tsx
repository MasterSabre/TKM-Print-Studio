import { ArrowRight, CircleDot, Clock3, FilePlus2, Layers3, Printer, Settings2, ShieldCheck } from "lucide-react";
import type { LocalStatus } from "@/lib/print-studio/adapter";
import { Button } from "@/components/ui/button";
import type { LabelTemplate, PrinterSettings, QueueJob } from "@/lib/print-studio/types";
import { initialValues, validateCompatibility } from "@/lib/print-studio/zpl";
import { LabelPreview } from "./label-preview";
import { PrinterIllustration } from "./printer-illustration";
import { Notice, StatusPill } from "./ui";

export function HomePanel({ templates, settings, jobs, onNew, onOpenPrinter, onOpenQueue, usb }: {
  usb:LocalStatus|null;
  templates: LabelTemplate[];
  settings: PrinterSettings;
  jobs: QueueJob[];
  onNew: () => void;
  onOpenPrinter: () => void;
  onOpenQueue: () => void;
}) {
  const recommended = templates.filter((template) => validateCompatibility(template, settings).length === 0).sort((a, b) => Math.abs(a.widthMm - settings.mediaWidthMm) + Math.abs(a.heightMm - settings.mediaHeightMm) - (Math.abs(b.widthMm - settings.mediaWidthMm) + Math.abs(b.heightMm - settings.mediaHeightMm)))[0] ?? templates[0] ?? null;
  const pending = jobs.filter((job) => job.status === "pending" || job.status === "simulating").length;
  const labels = jobs.reduce((total, job) => total + job.quantity, 0);
  return (
    <div>
      <section className="mb-6 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl"><div className="eyebrow mb-3">TKM PRINT STUDIO • V0.12</div><h1 className="section-title">Etiquetas precisas,<br /><span className="text-cyan">do modelo ao ZPL.</span></h1><p className="section-subtitle mt-4 max-w-xl">Um estúdio local para preparar etiquetas da Zebra ZT230 com clareza, validação e controle. Sem conta, sem nuvem e sem comandos físicos inesperados.</p></div>
        <div className="flex flex-wrap gap-3"><Button type="button" onClick={onNew} className="glass-button primary-button"><FilePlus2 />Nova impressão<ArrowRight /></Button><Button type="button" variant="outline" onClick={onOpenPrinter} className="glass-button"><Settings2 />Configurar mídia</Button></div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[1.18fr_0.82fr]">
        <section className="glass-card relative overflow-hidden p-5 sm:p-7">
          <div className="absolute right-6 top-6 pill pill-cyan"><CircleDot className="h-3 w-3" />MODO LOCAL</div>
          <div className="max-w-[520px]"><PrinterIllustration /></div>
          <div className="mt-2 flex flex-col gap-4 border-t border-glass-border pt-5 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-sm font-extrabold">Zebra ZT230</h2><p className="mt-1 text-xs text-muted-foreground">Perfil industrial • {settings.dpi} DPI • {settings.method === "direct" ? "térmica direta" : "transferência térmica"}</p></div><span className="pill pill-amber"><span className="status-dot" />{usb?.connected?"USB detectada":"USB não detectada"}</span></div>
        </section>
        <section className="glass-card p-5 sm:p-6">
          <div className="eyebrow mb-5">ESTADO DO ESTÚDIO</div>
          <div className="space-y-3">
            <div className="glass-inset flex items-center gap-3 p-4"><span className="status-dot" /><div className="min-w-0 flex-1"><div className="text-xs font-extrabold">Conexão</div><p className="mt-1 text-[11px] text-muted-foreground">{usb?.message??"Consultando Windows…"}</p></div><span className={usb?.connected?"text-[10px] font-bold text-mint":"text-[10px] font-bold text-amber"}>{usb?.connected?"USB":"SEM CONEXÃO"}</span></div>
            <div className="glass-inset flex items-center gap-3 p-4"><span className="status-dot" /><div className="min-w-0 flex-1"><div className="text-xs font-extrabold">Driver / porta</div><p className="mt-1 truncate text-[11px] text-muted-foreground">{usb?.queue??"Fila não detectada"} · {usb?.port??"—"}</p></div></div>
            <div className="glass-inset flex items-center gap-3 p-4"><span className="status-dot status-dot-cyan" /><div className="min-w-0 flex-1"><div className="text-xs font-extrabold">Mídia configurada</div><p className="mt-1 text-[11px] text-muted-foreground">P: Espaço/Ranhura + Rasgar · G: Contínuo + Cortar</p></div></div>
            <button type="button" onClick={onOpenQueue} className="glass-inset flex w-full items-center gap-3 p-4 text-left transition-colors hover:border-cyan/40"><span className="status-dot status-dot-mint" /><div className="min-w-0 flex-1"><div className="text-xs font-extrabold">Fila simulada</div><p className="mt-1 text-[11px] text-muted-foreground">{pending} trabalho(s) ativo(s) • {labels} etiqueta(s) no histórico</p></div><ArrowRight className="h-4 w-4 text-cyan" /></button>
          </div>
          <div className="mt-5"><Notice>O Windows informa a fila e conexão USB, não garante os sensores nem a saída física. Confira o visor.</Notice></div>
        </section>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[0.95fr_1.05fr]">
        <section className="glass-card p-5 sm:p-6"><div className="mb-5 flex items-center justify-between"><div><div className="eyebrow mb-2">MÍDIA EM CONTEXTO</div><h2 className="text-lg font-extrabold">Prévia proporcional</h2></div><Layers3 className="h-5 w-5 text-lilac" /></div>{recommended ? <div className="flex flex-col items-center rounded-[15px] bg-glass/35 p-6"><LabelPreview template={recommended} values={initialValues(recommended)} settings={settings} className="w-full max-w-[290px]" /><div className="mt-4 text-center"><div className="text-xs font-extrabold">{recommended.name}</div><p className="mt-1 text-[11px] text-muted-foreground">{recommended.widthMm}×{recommended.heightMm} mm • impressão em preto sobre etiqueta branca</p></div></div> : <p className="text-sm text-muted-foreground">Catálogo CATALOGO ainda indisponível.</p>}</section>
        <section className="glass-card p-5 sm:p-6"><div className="mb-5 flex items-center justify-between"><div><div className="eyebrow mb-2">FLUXO DE TRABALHO</div><h2 className="text-lg font-extrabold">Três decisões, zero surpresa</h2></div><ShieldCheck className="h-5 w-5 text-mint" /></div><div className="space-y-3">{[["01", "Escolha o modelo", "Busca, favoritos, recentes e recomendação pela mídia configurada."], ["02", "Valide os dados", "EAN-13, Code128, QR, limites de área útil e lote CSV local."], ["03", "Revise e imprima", "Envie à Zebra somente após confirmar a mídia, ou simule."]].map(([number, title, text]) => <div key={number} className="flex gap-4 rounded-[14px] border border-glass-border bg-glass/30 p-4"><span className="text-xs font-extrabold text-cyan">{number}</span><div><h3 className="text-xs font-extrabold">{title}</h3><p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{text}</p></div></div>)}</div><div className="mt-5 flex items-center gap-2 text-[11px] text-muted-foreground"><Clock3 className="h-4 w-4 text-cyan" />Preferências e histórico ficam neste navegador.</div></section>
      </div>

      {jobs.length > 0 ? <section className="glass-card mt-5 p-5 sm:p-6"><div className="mb-4 flex items-center justify-between"><div><div className="eyebrow mb-2">ATIVIDADE RECENTE</div><h2 className="text-lg font-extrabold">Últimos trabalhos</h2></div><Button type="button" variant="ghost" onClick={onOpenQueue} className="text-xs text-cyan">Ver fila<ArrowRight /></Button></div><div className="space-y-2">{jobs.slice(0, 3).map((job) => <div key={job.id} className="flex flex-col gap-3 rounded-[13px] border border-glass-border p-3 sm:flex-row sm:items-center"><Printer className="hidden h-4 w-4 text-muted-foreground sm:block" /><div className="min-w-0 flex-1"><div className="truncate text-xs font-extrabold">{job.template.name}</div><p className="mt-1 text-[10px] text-muted-foreground">{new Date(job.createdAt).toLocaleString("pt-BR")} • {job.quantity} etiqueta(s)</p></div><StatusPill status={job.status} /></div>)}</div></section> : null}
    </div>
  );
}
