import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import type { JobStatus } from "@/lib/print-studio/types";

export function SectionHeader({ eyebrow, title, description, action }: { eyebrow: string; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <div className="eyebrow mb-3">{eyebrow}</div>
        <h1 className="section-title">{title}</h1>
        {description ? <p className="section-subtitle mt-3 max-w-2xl">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function StatusPill({ status }: { status: JobStatus }) {
  const config: Record<JobStatus, { label: string; className: string }> = {
    pending: { label: "Pendente", className: "pill-amber" },
    simulating: { label: "Em simulação", className: "pill-cyan" },
    completed_simulated: { label: "Concluído simulado", className: "pill-mint" },
    error: { label: "Erro simulado", className: "pill-amber" },
    cancelled: { label: "Cancelado", className: "pill-lilac" },
  };
  const item = config[status];
  return <span className={`pill ${item.className}`}>{item.label}</span>;
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warning" | "success"; children: ReactNode }) {
  const Icon = tone === "warning" ? AlertTriangle : tone === "success" ? CheckCircle2 : Info;
  const color = tone === "warning" ? "text-amber" : tone === "success" ? "text-mint" : "text-cyan";
  return (
    <div className="flex items-start gap-3 rounded-[14px] border border-glass-border bg-glass/40 p-3 text-xs leading-relaxed text-muted-foreground">
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${color}`} />
      <div>{children}</div>
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon: ReactNode; title: string; description: string; action?: ReactNode }) {
  return (
    <div className="glass-card flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-4 text-cyan">{icon}</div>
      <h3 className="text-sm font-extrabold">{title}</h3>
      <p className="mt-2 max-w-sm text-xs leading-relaxed text-muted-foreground">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
