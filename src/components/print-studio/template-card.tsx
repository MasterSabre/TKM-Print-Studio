import { AlertTriangle, Check, Copy, Star } from "lucide-react";
import type { LabelTemplate, PrinterSettings } from "@/lib/print-studio/types";
import { importedDimensions } from "@/lib/print-studio/imported-catalog";
import { initialValues, validateCompatibility } from "@/lib/print-studio/zpl";
import { LabelPreview } from "./label-preview";

export function TemplateCard({ template, settings, selected = false, onSelect, onToggleFavorite, onDuplicate, onEdit }: {
  template: LabelTemplate;
  settings: PrinterSettings;
  selected?: boolean;
  onSelect?: () => void;
  onToggleFavorite: () => void;
  onDuplicate?: () => void;
  onEdit?: () => void;
}) {
  const compatibility = validateCompatibility(template, settings);
  return (
    <article className={`glass-card glass-card-hover relative overflow-hidden p-3 ${selected ? "ring-1 ring-cyan" : ""}`}>
      <div className="absolute right-3 top-3 z-10 flex gap-1">
        <button type="button" onClick={onToggleFavorite} className="rounded-full border border-glass-border bg-glass-strong/70 p-2 text-muted-foreground transition-colors hover:text-amber" aria-label={template.favorite ? `Remover ${template.name} dos favoritos` : `Favoritar ${template.name}`}>
          <Star className={`h-3.5 w-3.5 ${template.favorite ? "fill-amber text-amber" : ""}`} />
        </button>
        {onDuplicate ? <button type="button" onClick={onDuplicate} className="rounded-full border border-glass-border bg-glass-strong/70 p-2 text-muted-foreground hover:text-cyan" aria-label={`Duplicar ${template.name}`}><Copy className="h-3.5 w-3.5" /></button> : null}
      </div>
      <button type="button" onClick={onSelect ?? onEdit} className="block w-full text-left">
        <div className="flex h-28 items-center justify-center rounded-[13px] bg-glass/35 p-3">
          <LabelPreview template={template} values={initialValues(template)} settings={settings} className="h-full max-w-full" />
        </div>
        <div className="mt-4 pr-8">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-sm font-extrabold">{template.name}</h3>
            {selected ? <Check className="h-4 w-4 shrink-0 text-cyan" /> : null}
          </div>
          <p className="mt-1 text-[10px] font-bold tracking-wider text-muted-foreground">{template.code} • {importedDimensions(template)}</p>
        </div>
      </button>
      {template.imported&&<div className="mt-2 text-[10px] text-muted-foreground">Rolo {template.imported.roll} • ZPL 203 DPI</div>}
      {template.imported&&compatibility.length>0&&<p className="mt-2 text-[11px] leading-relaxed text-amber">{compatibility[0]}</p>}
      <div className="mt-3 flex items-center justify-between gap-2">
        <span className={`pill ${compatibility.length === 0 ? "pill-mint" : "pill-amber"}`}>
          {compatibility.length === 0 ? <Check className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
          {compatibility.length === 0 ? "Compatível" : "Revisar formato"}
        </span>
        {onEdit ? <button type="button" onClick={onEdit} className="text-[11px] font-bold text-cyan hover:underline">Editar</button> : <span className="text-[10px] text-muted-foreground">{template.category}</span>}
      </div>
    </article>
  );
}
