import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Clipboard, Download, FileSpreadsheet, Heart, Printer, Search, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { CsvParseResult, LabelTemplate, PrinterSettings, PrintValues, QueueJob } from "@/lib/print-studio/types";
import { generateZpl, getUsableArea, initialValues, mmToDots, validateCompatibility, validatePrint } from "@/lib/print-studio/zpl";
import { parseCsv } from "@/lib/print-studio/csv";
import { importedDimensions,CATALOGO_DEFAULTS } from "@/lib/print-studio/imported-catalog";
import { printLocalLabel, prepareLocalProfile, type LocalStatus } from "@/lib/print-studio/adapter";
import { friendlyIssue } from "@/lib/print-studio/friendly";
import { downloadText } from "@/lib/print-studio/download";
import { LabelPreview } from "./label-preview";
import { TemplateCard } from "./template-card";
import { Notice } from "./ui";

export function Wizard({ templates, settings, recentTemplateIds, onToggleFavorite, onMarkRecent, onEnqueue, onOpenTemplates, onOpenQueue, onSimulate, operator = false, initialTemplateId, usb, onRefreshUSB }: {
  usb:LocalStatus|null;
  onRefreshUSB:()=>Promise<void>;
  templates: LabelTemplate[];
  settings: PrinterSettings;
  recentTemplateIds: string[];
  onToggleFavorite: (id: string) => void;
  onMarkRecent: (id: string) => void;
  onEnqueue: (template: LabelTemplate, values: PrintValues, quantity: number) => string;
  onOpenTemplates: () => void;
  onOpenQueue: () => void;
  onSimulate?: (id:string)=>void;
  operator?: boolean;
  initialTemplateId?: string | undefined;
}) {
  const initial = templates.find(t=>t.id===initialTemplateId);
  const [step, setStep] = useState(initial && !validateCompatibility(initial,settings).length ? 2 : 1);
  const [selectedId, setSelectedId] = useState<string | null>(initial?.id ?? null);
  const [values, setValues] = useState<PrintValues>(initial ? initialValues(initial) : {});
  const [quantity, setQuantity] = useState(1);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("Todos");
  const [filter, setFilter] = useState<"all" | "favorites" | "recent">("all");
  const [csvResult, setCsvResult] = useState<CsvParseResult | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [mediaConfirmed, setMediaConfirmed] = useState(false);
  const [realOpen,setRealOpen]=useState(false);
  const [realBusy,setRealBusy]=useState(false);
  const [receipt,setReceipt]=useState("");
  const [submitted,setSubmitted]=useState(false);
  const [realConfirmed,setRealConfirmed]=useState(false);
  const [profileConfirmed,setProfileConfirmed]=useState(false);
  const [profileBusy,setProfileBusy]=useState(false);
  const [profileMessage,setProfileMessage]=useState("");
  const prepareProfile=async()=>{
    if(!selected?.imported||!profileConfirmed||profileBusy)return;
    setProfileBusy(true);setProfileMessage("");
    try{
      const result=await prepareLocalProfile(selected.imported.id,selected.imported.roll==="G");
      setProfileMessage(result.message);toast.success("Configuração confirmada na Zebra, sem impressão.");
    }catch(error){setProfileMessage(error instanceof Error?error.message:"Confira o visor.");}
    finally{setProfileBusy(false);void onRefreshUSB();window.dispatchEvent(new Event("tkm-print-progress"));}
  };
  const sendReal=async()=>{
    if(!selected?.imported || !realConfirmed || realBusy || submitted || validation.errors.length || csvResult) return;
    setRealBusy(true);setSubmitted(true);setReceipt("");
    window.dispatchEvent(new Event("tkm-print-progress"));
    try{
      const result=await printLocalLabel(selected.imported.id,values,quantity,crypto.randomUUID(),selected.imported.roll==="G"&&realConfirmed);
      setReceipt("Trabalho "+result.jobId+" aceito pelo Windows. Confirme a saída física.");
      onMarkRecent(selected.id);toast.success("ZPL enviado à fila USB.");
      setRealOpen(false);setRealConfirmed(false);
    }catch(error){if(error instanceof Error && (error as Error & {notSent?:boolean}).notSent) setSubmitted(false);setReceipt(error instanceof Error?error.message:"Envio incerto. Confira a fila antes de repetir.");setRealOpen(false);setRealConfirmed(false);toast.error("Confira a impressora antes de tentar novamente.");}
    finally{setRealBusy(false);void onRefreshUSB();window.dispatchEvent(new Event("tkm-print-progress"));}
  };

  const selected = templates.find((template) => template.id === selectedId) ?? null;
  const categories = ["Todos", ...Array.from(new Set(templates.map((template) => template.category)))];
  const filtered = templates.filter((template) => {
    const matchesSearch = `${template.name} ${template.code}`.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = category === "Todos" || template.category === category;
    const matchesFilter = filter === "all" || (filter === "favorites" ? template.favorite : recentTemplateIds.includes(template.id));
    return matchesSearch && matchesCategory && matchesFilter;
  });
  const recommendation = useMemo(() => templates
    .filter((template) => validateCompatibility(template, settings).length === 0)
    .sort((a, b) => {
      const scoreA = Math.abs(a.widthMm - settings.mediaWidthMm) + Math.abs(a.heightMm - settings.mediaHeightMm);
      const scoreB = Math.abs(b.widthMm - settings.mediaWidthMm) + Math.abs(b.heightMm - settings.mediaHeightMm);
      return scoreA - scoreB || a.name.localeCompare(b.name);
    })[0] ?? null, [templates, settings]);
  const validation = useMemo(() => selected ? validatePrint(selected, values, settings, quantity) : { errors: [], warnings: [] }, [selected, values, settings, quantity]);
  const csvInvalid = Boolean(csvResult && (csvResult.errors.length > 0 || csvResult.rows.some((row) => row.errors.length > 0)));
  const zpl = useMemo(() => {
    if (!selected) return "";
    try { return generateZpl(selected, values, settings, quantity); } catch { return ""; }
  }, [selected, values, settings, quantity]);
  const batchZpl = useMemo(() => {
    if (!selected || !csvResult || csvResult.rows.length === 0) return zpl;
    try { return csvResult.rows.map((row) => generateZpl(selected, row.values, settings, row.quantity)).join("\n"); } catch { return ""; }
  }, [selected, csvResult, settings, zpl]);

  const selectTemplate = (template: LabelTemplate) => {
    setSelectedId(template.id);
    setReceipt("");
    setProfileConfirmed(false);setProfileMessage("");
    setSubmitted(false);
    setValues(initialValues(template));
    setCsvResult(null);
    setQuantity(1);
    if(!operator) onMarkRecent(template.id);
  };
  const updateValue = (key: string, value: string) => setValues((current) => ({ ...current, [key]: value }));
  const canAdvance = step === 1 ? Boolean(selected && validateCompatibility(selected, settings).length === 0) : step === 2 ? Boolean(selected && validation.errors.length === 0 && !csvInvalid) : true;

  const readCsv = async (file: File | undefined) => {
    if (!file || !selected) return;
    if (file.size > 1024 * 1024) { toast.error("CSV acima de 1 MB."); return; }
    try { setCsvResult(parseCsv(await file.text(), selected, settings)); } catch { toast.error("Não foi possível interpretar o CSV."); }
  };
  const copyZpl = async () => {
    try {
      await navigator.clipboard.writeText(batchZpl);
      toast.success("ZPL copiado para a área de transferência.");
    } catch {
      toast.error("Não foi possível copiar. Selecione o texto do ZPL manualmente.");
    }
  };
  const downloadZpl = () => {
    if (!selected || !batchZpl) return;
    downloadText(`${selected.code.toLowerCase().replace(/[^a-z0-9-]/g, "-")}.zpl`, batchZpl);
    toast.success("Arquivo ZPL sintético baixado. Nenhum envio físico foi feito.");
  };
  const confirmEnqueue = () => {
    if (!selected || !mediaConfirmed || csvInvalid || validation.errors.length || !batchZpl) return;
    try { if (csvResult && csvResult.rows.length > 0) {
      for (const row of csvResult.rows) onEnqueue(selected, row.values, row.quantity);
      toast.success(`${csvResult.rows.length} trabalho(s) adicionado(s) à fila simulada.`);
    } else {
      const id=onEnqueue(selected, values, quantity);
      if(operator) onSimulate?.(id);
      toast.success(operator?"Simulação iniciada.":"Trabalho adicionado à fila simulada.");
    } } catch(error) { toast.error(operator?friendlyIssue(error instanceof Error?error.message:"Peça ajuda ao TI."):String(error));return; }
    setConfirmOpen(false);
    setMediaConfirmed(false);
    onOpenQueue();
  };

  return (
    <section>
      <div className="mb-7 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="eyebrow mb-3">{operator?"MODO OPERADOR • PASSO "+step+" DE 3":"FLUXO INTELIGENTE • LOCAL"}</div>
          <h1 className="section-title">{operator?["Escolha sua etiqueta","Preencha os dados","Confira antes de imprimir"][step-1]:"Nova impressão"}</h1>
          <p className="section-subtitle mt-3">{operator?"Escolha, revise a mídia e confirme a impressão USB ou simule.":"Escolha, preencha e revise. Impressão física USB separada da simulação."}</p>
        </div>
        <div className="flex items-center gap-2">
          {[1, 2, 3].map((item) => (
            <div key={item} className="flex items-center gap-2">
              <div className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs font-extrabold ${step === item ? "step-active border-transparent" : step > item ? "step-done" : "border-glass-border text-muted-foreground"}`}>
                {step > item ? <Check className="h-4 w-4" /> : item}
              </div>
              <span className={`hidden text-[11px] font-bold sm:block ${step === item ? "text-foreground" : "text-muted-foreground"}`}>{item === 1 ? "Modelo" : item === 2 ? "Dados" : "Revisão"}</span>
              {item < 3 ? <div className="h-px w-5 bg-glass-border" /> : null}
            </div>
          ))}
        </div>
      </div>

      {step === 1 ? (
        <div>
          {templates.some(t=>t.imported) ? <div className="mb-5"><Notice>Selecione o modelo pelo código ou pelo rolo P/G. Configuração solicitada: 6 ips, tonalidade 18 e 1 cópia inicial. Confirme a mídia física antes de usar na Zebra.</Notice></div> : recommendation ? (
            <button type="button" onClick={() => selectTemplate(recommendation)} className="glass-card mb-5 flex w-full items-center gap-4 p-4 text-left transition-colors hover:border-cyan/40">
              <div className="rounded-[13px] bg-cyan/10 p-3 text-cyan"><Sparkles className="h-5 w-5" /></div>
              <div className="min-w-0 flex-1"><div className="text-xs font-extrabold">Recomendado para sua mídia</div><p className="mt-1 truncate text-xs text-muted-foreground">{recommendation.name} • {recommendation.widthMm}×{recommendation.heightMm} mm {operator?" • cabe no rolo configurado":" • compatibilidade por dimensões e DPI"}</p></div>
              <ArrowRight className="h-4 w-4 shrink-0 text-cyan" />
            </button>
          ) : <Notice tone="warning">{operator?"Nenhuma etiqueta cabe no rolo atual. Peça ao TI para conferir o tamanho do rolo.":"Nenhum modelo cabe na mídia atual. Ajuste a mídia na aba Impressora ou crie um modelo menor."}</Notice>}
          <div className="glass-card mb-5 flex flex-col gap-3 p-3 lg:flex-row lg:items-center">
            <div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por nome ou código…" className="field-control pl-9" /></div>
            <div className="flex gap-1 overflow-x-auto">
              {([["all", "Todos"], ["favorites", "Favoritos"], ["recent", "Recentes"]] as const).map(([key, label]) => <button key={key} type="button" onClick={() => setFilter(key)} className={`whitespace-nowrap rounded-full px-3 py-2 text-[11px] font-bold ${filter === key ? "bg-cyan/15 text-cyan" : "text-muted-foreground hover:text-foreground"}`}>{label}</button>)}
            </div>
          </div>
          <div className="mb-5 flex gap-2 overflow-x-auto pb-1">{categories.map((item) => <button key={item} type="button" onClick={() => setCategory(item)} className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-[11px] font-bold ${category === item ? "border-cyan/40 bg-cyan/10 text-cyan" : "border-glass-border text-muted-foreground"}`}>{item}</button>)}</div>
          {filtered.length > 0 ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{filtered.map((template) => <TemplateCard key={template.id} template={template} settings={settings} selected={selectedId === template.id} onSelect={() => selectTemplate(template)} onToggleFavorite={() => onToggleFavorite(template.id)} />)}</div> : <div className="glass-card p-10 text-center text-sm text-muted-foreground">Nenhum modelo encontrado. {!operator&&<button type="button" className="font-bold text-cyan" onClick={onOpenTemplates}>Criar um modelo</button>}</div>}
        </div>
      ) : null}

      {step === 1 && selected && validateCompatibility(selected,settings).length>0 && operator && <div className="mt-4"><Notice tone="warning">{selected.imported?validateCompatibility(selected,settings)[0]:"Essa etiqueta não cabe no rolo configurado. Escolha outro modelo ou peça ajuda ao TI."}</Notice></div>}
      {step === 2 && selected ? (
        <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
          <div className="glass-card p-5 sm:p-6">
            <div className="mb-6 flex items-start justify-between gap-4"><div><div className="eyebrow mb-2">DADOS DA ETIQUETA</div><h2 className="text-lg font-extrabold">{selected.name}</h2><p className="mt-1 text-xs text-muted-foreground">{operator?"Edite os dados de exemplo e informe quantas etiquetas precisa.":"Campos fictícios de exemplo. Nada é enviado a um servidor."}</p></div><span className="pill pill-cyan">{importedDimensions(selected)}</span></div>
            {selected.imported&&<div className="glass-inset mb-4 p-3 text-xs"><p className="font-extrabold">Rolo {selected.imported.roll} • {importedDimensions(selected)} • 203 DPI</p><p className="mt-1 text-muted-foreground">Perfil desejado: {selected.imported.id==="102"?4:6} ips · intensidade 18 · quantidade inicial 1. Configuração observada no CATALOGO: 3 ips · 15 · 1. {selected.imported.roll==="G"?"Contínuo · Cortar":"Espaço/Ranhura · Rasgar"}. Prepare a Zebra abaixo após trocar o rolo; o perfil também é conferido antes de imprimir.</p></div>}
            {selected.imported&&<div className="glass-inset mb-4 space-y-3 p-4 text-xs">
              <div className="font-extrabold">Preparar a impressora antes de despausar</div>
              <label className="flex items-start gap-2"><input type="checkbox" checked={profileConfirmed} disabled={profileBusy} onChange={e=>setProfileConfirmed(e.target.checked)}/><span>{selected.imported.roll==="G"?"Rolo contínuo na largura indicada e cortador físico instalados.":"Rolo P 60 × 60 instalado."} A fila precisa estar vazia.</span></label>
              <Button type="button" variant="outline" disabled={!profileConfirmed||profileBusy||!usb?.connected||validateCompatibility(selected,settings).length>0} onClick={()=>void prepareProfile()}>{profileBusy?"Configurando…":"Aplicar configuração na Zebra"}</Button>
              <p className="text-muted-foreground">Aplica somente o perfil, inclusive com a Zebra pausada. Não imprime nem despausa automaticamente.</p>
              {profileMessage&&<Notice>{profileMessage}</Notice>}
            </div>}
            <div className="grid gap-4 sm:grid-cols-2">
              {selected.fields.map((item) => (
                <div key={item.id} className={item.type === "qrcode" ? "sm:col-span-2" : ""}>
                  <label className="field-label" htmlFor={`field-${item.id}`}>{item.label}{item.required ? " *" : ""}</label>
                  {item.type === "qrcode" ? <textarea id={`field-${item.id}`} value={values[item.key] ?? ""} maxLength={item.maxLength} onChange={(event) => updateValue(item.key, event.target.value)} className="field-control min-h-20 w-full border p-3 text-sm outline-hidden focus:ring-1 focus:ring-ring" /> : <Input id={`field-${item.id}`} value={values[item.key] ?? ""} maxLength={item.maxLength} onChange={(event) => updateValue(item.key, event.target.value)} className="field-control" inputMode={item.type === "price" || item.type === "ean13" ? "numeric" : undefined} />}
                  {validation.errors.filter((error) => error.field === item.key).map((error) => <p key={error.message} className="mt-1 text-[11px] font-semibold text-amber">{operator?friendlyIssue(error.message):error.message}</p>)}
                  {item.type === "ean13" ? <p className="mt-1 text-[10px] text-muted-foreground">Aceita 12 dígitos (calcula o verificador) ou 13 válidos.</p> : null}
                </div>
              ))}
              <div><label className="field-label" htmlFor="quantity">Quantidade de cópias *</label><Input id="quantity" type="number" min={1} max={500} step={1} value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} className="field-control" /><p className="mt-1 text-[10px] text-muted-foreground">Inteiro de 1 a 500. Confira a mídia antes de imprimir.</p></div>
            </div>
            {validation.errors.filter(error=>!error.field).map(error=><div className="mt-3" key={error.message}><Notice tone="warning">{operator?friendlyIssue(error.message):error.message}</Notice></div>)}
            {!operator&&<><div className="divider my-6" />
            <div className="rounded-[14px] border border-dashed border-glass-border p-4">
              <div className="flex items-start gap-3"><FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0 text-lilac" /><div><h3 className="text-xs font-extrabold">Lote CSV opcional</h3><p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">Separador ponto e vírgula. Cabeçalhos: {selected.fields.map((item) => item.key).join(";")};quantity. Comandos ZPL não são aceitos.</p></div></div>
              <input type="file" accept=".csv,text/csv" onChange={(event) => void readCsv(event.target.files?.[0])} className="mt-4 block w-full text-xs text-muted-foreground file:mr-3 file:rounded-[10px] file:border file:border-glass-border file:bg-glass file:px-3 file:py-2 file:text-xs file:font-bold file:text-foreground" />
              {csvResult ? <div className="mt-4 rounded-[12px] bg-glass/40 p-3"><div className="flex items-center justify-between gap-2"><span className="text-xs font-extrabold">{csvResult.rows.length} linha(s) no lote</span><button type="button" onClick={() => setCsvResult(null)} className="text-muted-foreground hover:text-foreground" aria-label="Remover lote CSV"><X className="h-4 w-4" /></button></div>{csvResult.errors.map((error) => <p key={error} className="mt-2 text-[11px] text-amber">{error}</p>)}{csvResult.rows.slice(0, 5).map((row) => <div key={row.line} className="mt-2 border-t border-glass-border pt-2 text-[11px]"><span className="font-bold">Linha {row.line}</span><span className="ml-2 text-muted-foreground">{row.quantity} cópia(s)</span>{row.errors.length > 0 ? <p className="mt-1 text-amber">{row.errors.map((error) => error.message).join(" ")}</p> : <p className="mt-1 text-mint">Validada para simulação</p>}</div>)}</div> : null}
            </div></>}
          </div>
          <div className="glass-card h-fit p-5"><div className="eyebrow mb-4">PRÉVIA AO VIVO</div><LabelPreview template={selected} values={values} settings={settings} className="w-full" /><div className="mt-4 text-center text-[11px] text-muted-foreground">{importedDimensions(selected)} {!operator&&<>• {settings.dpi} DPI</>}</div></div>
        </div>
      ) : null}

      {step===3 && selected && operator && <div className="grid gap-5 lg:grid-cols-[1fr_.8fr]">
        <div className="glass-card p-5 sm:p-7"><div className="eyebrow mb-4">SUA ETIQUETA</div><div className="mx-auto max-w-[440px]"><LabelPreview template={selected} values={values} settings={settings} className="w-full"/></div><p className="mt-4 text-center text-xs text-muted-foreground">Prévia aproximada • {importedDimensions(selected)}</p></div>
        <div className="glass-card p-5 sm:p-7"><div className="eyebrow mb-3">CONFIRMAÇÃO</div><h2 className="text-xl font-extrabold">{selected.name}</h2><div className="glass-inset mt-5 p-4"><p className="text-xs text-muted-foreground">Quantidade</p><p className="mt-1 text-3xl font-extrabold">{quantity} <span className="text-sm font-medium text-muted-foreground">etiqueta(s)</span></p></div>
        {validation.warnings.map(w=><div className="mt-3" key={w.message}><Notice tone="warning">{friendlyIssue(w.message)}</Notice></div>)}
        {validation.errors.map(e=><div className="mt-3" key={e.message}><Notice tone="warning">{friendlyIssue(e.message)}</Notice></div>)}
        {quantity>=50&&<div className="mt-4"><Notice tone="warning">Você escolheu {quantity} etiquetas. Confira se é essa a quantidade desejada.</Notice></div>}
        <div className="mt-4"><Notice tone="success">Selecione impressão real para enviar à Zebra. Confira o visor antes de confirmar.</Notice></div>
        <Button type="button" className="glass-button primary-button operator-action mt-5 w-full" disabled={!usb?.connected||!zpl||validation.errors.length>0||!!csvResult||realBusy||submitted} onClick={()=>{setRealConfirmed(false);setRealOpen(true)}}><Printer/>Imprimir na Zebra<ArrowRight/></Button>
        <Button type="button" variant="outline" onClick={()=>setConfirmOpen(true)} disabled={!zpl||validation.errors.length>0} className="glass-button mt-3 w-full">Simular sem imprimir</Button>
        {!usb?.ready&&<div className="mt-3"><Notice tone="warning">{usb?.message??"Verificando USB…"}</Notice><Button type="button" variant="outline" className="glass-button mt-2" onClick={()=>void onRefreshUSB()}>Verificar conexão</Button></div>}
        {receipt&&<div className="mt-3"><Notice>{receipt}</Notice><Button type="button" variant="outline" className="glass-button mt-2" onClick={onOpenQueue}>Ver histórico USB</Button></div>}</div>
      </div>}
      {step === 3 && selected && !operator ? (
        <div className="grid gap-5 xl:grid-cols-[360px_1fr]">
          <div className="space-y-5">
            <div className="glass-card p-5"><div className="eyebrow mb-4">PRÉVIA DO FORMATO</div><LabelPreview template={selected} values={values} settings={settings} className="w-full" /><div className="mt-5 grid grid-cols-2 gap-3 text-xs"><div className="glass-inset p-3"><div className="text-muted-foreground">Dimensões</div><div className="mt-1 font-extrabold">{importedDimensions(selected)}</div></div><div className="glass-inset p-3"><div className="text-muted-foreground">Resolução</div><div className="mt-1 font-extrabold">{mmToDots(selected.widthMm, settings.dpi)}×{mmToDots(selected.heightMm, settings.dpi)} dots</div></div></div></div>
            <div className="glass-card p-5"><h3 className="text-xs font-extrabold">Área útil e alertas</h3><p className="mt-2 text-xs text-muted-foreground">Área útil: {getUsableArea(selected, settings).widthMm.toFixed(0)}×{getUsableArea(selected, settings).heightMm.toFixed(0)} mm, com zona silenciosa de {settings.quietZoneMm} mm.</p>{validation.warnings.map((warning) => <div className="mt-3" key={warning.message}><Notice tone="warning">{warning.message}</Notice></div>)}{validation.errors.length === 0 ? <div className="mt-3"><Notice tone="success">Dados válidos para gerar ZPL sintético e simular a fila.</Notice></div> : validation.errors.map((error) => <div className="mt-3" key={error.message}><Notice tone="warning">{error.message}</Notice></div>)}</div>
          </div>
          <div className="glass-card overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-glass-border p-5 sm:flex-row sm:items-center sm:justify-between"><div><div className="eyebrow mb-2">ZPL GERADO LOCALMENTE</div><h2 className="text-lg font-extrabold">Revisão do arquivo</h2></div><div className="flex gap-2"><Button type="button" variant="outline" onClick={() => void copyZpl()} disabled={!batchZpl} className="glass-button"><Clipboard />Copiar</Button><Button type="button" onClick={downloadZpl} disabled={!batchZpl || validation.errors.length > 0 || csvInvalid} className="glass-button primary-button"><Download />Baixar .zpl</Button></div></div>
            <pre className="zpl-code scrollbar-thin max-h-[430px] overflow-auto p-5 text-muted-foreground">{batchZpl || "Corrija os dados para gerar o ZPL."}</pre>
            <div className="border-t border-glass-border p-5"><Notice>O arquivo contém apenas comandos de etiqueta não persistentes. “Concluído” na próxima tela sempre significa concluído simulado.</Notice><Button type="button" onClick={() => setConfirmOpen(true)} disabled={!batchZpl || validation.errors.length > 0 || csvInvalid} className="glass-button primary-button mt-4 w-full"><Printer />Enviar para fila simulada<ArrowRight /></Button></div>
          </div>
        </div>
      ) : null}

      {step===3 && selected?.imported && !operator && <section className="glass-card mt-5 p-5">
        <div className="eyebrow mb-2">IMPRESSÃO REAL • USB</div>
        <h2 className="text-base font-extrabold">Enviar à Zebra ZT230</h2>
        <p className="mt-2 text-xs text-muted-foreground">Rolo {selected.imported.roll} · {importedDimensions(selected)} · 203 DPI · {selected.imported.roll==="G"?"Contínuo · Cortar":"Espaço/Ranhura · Rasgar"} · {selected.imported.id==="102"?4:6} ips · intensidade 18 · {quantity} cópia(s). O perfil é conferido antes do trabalho.</p>
        {receipt && <div className="mt-3"><Notice>{receipt}</Notice></div>}
        {csvResult && <p className="mt-2 text-amber text-xs">Lotes CSV continuam apenas na simulação.</p>}
        <Button type="button" className="glass-button primary-button mt-4" disabled={!usb?.connected||!zpl||validation.errors.length>0||!!csvResult||realBusy||submitted} onClick={()=>{setRealConfirmed(false);setRealOpen(true)}}><Printer/>Imprimir na Zebra</Button>
      </section>}
      <div className="mt-7 flex items-center justify-between gap-3">
        <Button type="button" variant="outline" onClick={() => step === 1 ? onOpenTemplates() : setStep(step - 1)} className="glass-button"><ArrowLeft />{step === 1 ? (operator?"Voltar ao início":"Gerenciar modelos") : "Voltar"}</Button>
        {step < 3 ? <Button type="button" onClick={() => setStep(step + 1)} disabled={!canAdvance||profileBusy} className="glass-button primary-button">{operator&&step===2?"Conferir etiqueta":"Continuar"}<ArrowRight /></Button> : null}
      </div>

      <Dialog open={realOpen} onOpenChange={open=>{if(!realBusy){setRealOpen(open);setRealConfirmed(false);}}}>
        <DialogContent className="glass-card border-glass-border bg-popover text-popover-foreground sm:rounded-[19px]">
          <DialogHeader><DialogTitle>Confirmar impressão física</DialogTitle><DialogDescription>Envia {quantity} cópia(s) à ZT230 USB. Confira o rolo e o ribbon. O rolo G corta após cada etiqueta. Não há repetição automática.</DialogDescription></DialogHeader>
          <div className="glass-inset p-4 text-xs">{selected?.name} · {selected?importedDimensions(selected):""} · {selected?.imported?.roll==="G"?"Contínuo · Cortar":"Espaço/Ranhura · Rasgar"} · {selected?.imported?.id==="102"?4:6} ips · 18</div>
          <label className="flex cursor-pointer items-start gap-3 text-xs"><input type="checkbox" checked={realConfirmed} onChange={e=>setRealConfirmed(e.target.checked)} disabled={realBusy}/><span>{selected?.imported?.roll==="G"?"Confirmei o rolo amarelo contínuo na largura indicada, o cortador físico instalado, e a quantidade. Se pausada, o perfil será configurado antes da liberação.":"Confirmei o rolo P 60 × 60, e a quantidade. Se pausada, o perfil será configurado antes da liberação."}</span></label>
          <DialogFooter><Button variant="outline" disabled={realBusy} onClick={()=>setRealOpen(false)}>Voltar</Button><Button disabled={!realConfirmed||realBusy} onClick={()=>void sendReal()} className="glass-button primary-button">{realBusy?"Enviando…":"Confirmar impressão real"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={confirmOpen} onOpenChange={open=>{setConfirmOpen(open);if(!open)setMediaConfirmed(false)}}>
        <DialogContent className="glass-card border-glass-border bg-popover text-popover-foreground sm:rounded-[19px]">
          <DialogHeader><DialogTitle>{operator?"Confirme a quantidade":"Confirmar mídia antes de simular"}</DialogTitle><DialogDescription>Esta opção é uma simulação; não envia comandos à ZT230.</DialogDescription></DialogHeader>
          <div className="glass-inset p-4 text-xs leading-relaxed"><div className="font-extrabold">{selected?.name}</div><p className="mt-2 text-muted-foreground">{selected?.imported?"Formato CATALOGO: "+importedDimensions(selected)+" • Rolo "+selected.imported.roll:"Mídia configurada: "+settings.mediaWidthMm+"×"+settings.mediaHeightMm+" mm"} {!operator&&<> • {settings.dpi} DPI • {settings.method === "direct" ? "térmica direta" : "transferência térmica"} • {settings.mediaType}.</>}</p>{csvResult ? <p className="mt-2 text-cyan">Lote com {csvResult.rows.length} trabalho(s).</p> : <p className="mt-2 text-cyan">{quantity} cópia(s).</p>}</div>
          <label className="flex cursor-pointer items-start gap-3 text-xs leading-relaxed"><input type="checkbox" checked={mediaConfirmed} onChange={(event) => setMediaConfirmed(event.target.checked)} className="mt-1 h-4 w-4 accent-[var(--cyan)]" /><span>{operator?"Conferi a etiqueta e a quantidade. Entendo que nada será impresso fisicamente.":"Confirmo que revisei as dimensões e o tipo de mídia. Entendo que esta é uma simulação local, sem impressão física."}</span></label>
          <DialogFooter><Button type="button" variant="outline" onClick={() => setConfirmOpen(false)} className="glass-button">Voltar</Button><Button type="button" onClick={confirmEnqueue} disabled={!mediaConfirmed} className="glass-button primary-button"><Heart />{operator?"Confirmar simulação":"Confirmar e enfileirar"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
