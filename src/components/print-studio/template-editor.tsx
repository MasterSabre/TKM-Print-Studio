import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { FieldType, LabelTemplate, TemplateField, TemplateLayout } from "@/lib/print-studio/types";

const makeId = () => typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const blankTemplate = (): LabelTemplate => {
  const now = new Date().toISOString();
  return { id: makeId(), name: "Novo modelo DEMO", code: "DEMO-CUSTOM", category: "Personalizado", description: "Modelo local editável, sem vínculo com mídia real.", widthMm: 60, heightMm: 40, layout: "custom", favorite: false, createdAt: now, updatedAt: now, fields: [{ id: makeId(), key: "title", label: "Título", type: "text", required: true, maxLength: 40, defaultValue: "ETIQUETA DEMO" }] };
};

export function TemplateEditor({ open, template, onClose, onSave }: { open: boolean; template: LabelTemplate | null; onClose: () => void; onSave: (template: LabelTemplate) => void }) {
  const [draft, setDraft] = useState<LabelTemplate>(() => blankTemplate());
  useEffect(() => {
    if (open) setDraft(template ? { ...template, fields: template.fields.map((item) => ({ ...item })) } : blankTemplate());
  }, [open, template]);
  const update = <K extends keyof LabelTemplate>(key: K, value: LabelTemplate[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const updateField = <K extends keyof TemplateField>(id: string, key: K, value: TemplateField[K]) => setDraft((current) => ({ ...current, fields: current.fields.map((item) => item.id === id ? { ...item, [key]: value } : item) }));
  const addField = () => {
    const index = draft.fields.length + 1;
    update("fields", [...draft.fields, { id: makeId(), key: `field${index}`, label: `Campo ${index}`, type: "text", required: false, maxLength: 40, defaultValue: "DEMO" }]);
  };
  const save = () => {
    if (!draft.name.trim() || !draft.code.trim()) { toast.error("Informe nome e código do modelo."); return; }
    if (draft.widthMm < 19 || draft.widthMm > 104 || draft.heightMm < 12.7 || draft.heightMm > 991) { toast.error("Use largura de 19–104 mm e altura de 12,7–991 mm."); return; }
    if (draft.fields.length === 0) { toast.error("Adicione ao menos um campo."); return; }
    const keys = draft.fields.map((item) => item.key);
    if (keys.some((key) => !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(key)) || new Set(keys).size !== keys.length) { toast.error("As chaves dos campos devem ser únicas e usar letras, números ou _."); return; }
    onSave({ ...draft, name: draft.name.trim(), code: draft.code.trim() });
    onClose();
    toast.success("Modelo salvo no catálogo local.");
  };
  return (
    <Dialog open={open} onOpenChange={(value) => { if (!value) onClose(); }}>
      <DialogContent className="glass-card max-h-[92vh] max-w-3xl overflow-y-auto border-glass-border bg-popover text-popover-foreground sm:rounded-[19px]">
        <DialogHeader><DialogTitle>{template ? "Editar modelo" : "Criar modelo"}</DialogTitle><DialogDescription>Modelos são exemplos locais editáveis. As dimensões não comprovam a mídia instalada.</DialogDescription></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="field-label" htmlFor="template-name">Nome</label><Input id="template-name" value={draft.name} onChange={(event) => update("name", event.target.value)} className="field-control" /></div>
          <div><label className="field-label" htmlFor="template-code">Código DEMO</label><Input id="template-code" value={draft.code} onChange={(event) => update("code", event.target.value)} className="field-control" /></div>
          <div><label className="field-label">Categoria</label><Select value={draft.category} onValueChange={(value) => update("category", value)}><SelectTrigger className="field-control"><SelectValue /></SelectTrigger><SelectContent>{["Preço", "Promoção", "Identificação", "Patrimônio", "Logística", "Personalizado"].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select></div>
          <div><label className="field-label">Composição</label><Select value={draft.layout} onValueChange={(value) => update("layout", value as TemplateLayout)}><SelectTrigger className="field-control"><SelectValue /></SelectTrigger><SelectContent>{([["custom", "Livre"], ["price", "Preço"], ["promo", "Promoção"], ["ean", "EAN"], ["asset", "Patrimônio"], ["stock", "Estoque"]] as const).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></div>
          <div><label className="field-label" htmlFor="template-width">Largura (mm)</label><Input id="template-width" type="number" min={19} max={104} value={draft.widthMm} onChange={(event) => update("widthMm", Number(event.target.value))} className="field-control" /></div>
          <div><label className="field-label" htmlFor="template-height">Altura (mm)</label><Input id="template-height" type="number" min={12.7} max={991} step={0.1} value={draft.heightMm} onChange={(event) => update("heightMm", Number(event.target.value))} className="field-control" /></div>
          <div className="sm:col-span-2"><label className="field-label" htmlFor="template-description">Descrição</label><Input id="template-description" value={draft.description} onChange={(event) => update("description", event.target.value)} className="field-control" /></div>
        </div>
        <div className="divider" />
        <div><div className="mb-3 flex items-center justify-between"><div><h3 className="text-sm font-extrabold">Campos do modelo</h3><p className="mt-1 text-[11px] text-muted-foreground">A chave identifica a coluna no CSV.</p></div><Button type="button" variant="outline" onClick={addField} className="glass-button"><Plus />Campo</Button></div>
          <div className="space-y-3">{draft.fields.map((item) => <div key={item.id} className="glass-inset grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-4">
            <div><label className="field-label">Rótulo</label><Input value={item.label} onChange={(event) => updateField(item.id, "label", event.target.value)} className="field-control" /></div>
            <div><label className="field-label">Chave CSV</label><Input value={item.key} onChange={(event) => updateField(item.id, "key", event.target.value)} className="field-control" /></div>
            <div><label className="field-label">Tipo</label><Select value={item.type} onValueChange={(value) => updateField(item.id, "type", value as FieldType)}><SelectTrigger className="field-control"><SelectValue /></SelectTrigger><SelectContent>{([["text", "Texto"], ["price", "Preço R$"], ["ean13", "EAN-13"], ["code128", "Code128"], ["qrcode", "QR Code"]] as const).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></div>
            <div><label className="field-label">Máx. caracteres</label><Input type="number" min={1} max={200} value={item.maxLength} onChange={(event) => updateField(item.id, "maxLength", Number(event.target.value))} className="field-control" /></div>
            <div className="sm:col-span-2"><label className="field-label">Valor inicial DEMO</label><Input value={item.defaultValue} onChange={(event) => updateField(item.id, "defaultValue", event.target.value)} className="field-control" /></div>
            <div className="flex items-center gap-2 pt-5"><Switch checked={item.required} onCheckedChange={(value) => updateField(item.id, "required", value)} /><span className="text-[11px] text-muted-foreground">Obrigatório</span></div>
            <div className="flex justify-end pt-3"><Button type="button" variant="ghost" onClick={() => update("fields", draft.fields.filter((field) => field.id !== item.id))} className="text-amber" aria-label={`Remover campo ${item.label}`}><Trash2 /></Button></div>
          </div>)}</div>
        </div>
        <DialogFooter><Button type="button" variant="outline" onClick={onClose} className="glass-button">Cancelar</Button><Button type="button" onClick={save} className="glass-button primary-button">Salvar modelo</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
