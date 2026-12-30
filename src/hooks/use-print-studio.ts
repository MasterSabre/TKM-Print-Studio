import { useCallback, useEffect, useState } from "react";
import { defaultPrinterSettings, testTemplate } from "@/lib/print-studio/defaults";
import { normalizeCatalog, CATALOGO_DEFAULTS } from "@/lib/print-studio/imported-catalog";
import { generateZpl, initialValues } from "@/lib/print-studio/zpl";
import type { LabelTemplate, PrinterSettings, PrintValues, QueueJob, StudioLog, StudioSnapshot, Theme } from "@/lib/print-studio/types";

const STORAGE_KEY = "tkm-print-studio:v1";
const makeId = (): string => typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

function readSnapshot(): StudioSnapshot | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !("version" in parsed) || parsed.version !== 1) return null;
    return parsed as StudioSnapshot;
  } catch {
    return null;
  }
}

export function usePrintStudio(technical=false) {
  const [theme, setTheme] = useState<Theme>("dark");
  const [templates, setTemplates] = useState<LabelTemplate[]>([]);
  const [catalogState,setCatalogState]=useState<"loading"|"ready"|"error">("loading");
  const [settings, setSettings] = useState<PrinterSettings>(defaultPrinterSettings);
  const [jobs, setJobs] = useState<QueueJob[]>([]);
  const [logs, setLogs] = useState<StudioLog[]>([]);
  const [recentTemplateIds, setRecentTemplateIds] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const snapshot = readSnapshot();
    if (snapshot) {
      setTheme(snapshot.theme);
      const prior=Array.isArray(snapshot.templates)?snapshot.templates:[];
      const old=prior.filter(t=>!t.imported);
      if(old.length){try{if(!localStorage.getItem("tkm-print-studio:legacy-catalog-backup"))localStorage.setItem("tkm-print-studio:legacy-catalog-backup",JSON.stringify(old));}catch{}}
      setTemplates(prior.filter(t=>!!t.imported&&t.imported.id!=="9001"));
      setSettings({ ...defaultPrinterSettings, ...snapshot.settings, stockWidthMm: snapshot.settings?.stockWidthMm ?? snapshot.settings?.mediaWidthMm ?? defaultPrinterSettings.stockWidthMm, mediaType:"gap", mode:"tear-off", sensor:"transmissive", speedIps:6, darkness:18 });
      setJobs(Array.isArray(snapshot.jobs) ? snapshot.jobs.map((job) => job.status === "simulating" ? { ...job, status: "pending" } : job) : []);
      setLogs(Array.isArray(snapshot.logs) ? snapshot.logs : []);
      setRecentTemplateIds(Array.isArray(snapshot.recentTemplateIds) ? snapshot.recentTemplateIds : []);
    }
    setHydrated(true);
  }, []);

  useEffect(()=>{let alive=true;
    fetch(technical?"/api/technical/catalog":"./imported-catalog.json",{cache:"no-store"}).then(r=>{if(!r.ok)throw Error("Catálogo indisponível");return r.json()}).then(data=>{
      const imported=normalizeCatalog(data);
      if(!alive)return;
      setTemplates(current=>imported.map(t=>{const previous=current.find(p=>p.id===t.id);return previous?{...t,favorite:previous.favorite,...(previous.lastUsedAt?{lastUsedAt:previous.lastUsedAt}:{})}:t;}));
      setRecentTemplateIds(current=>current.filter(id=>imported.some(t=>t.id===id)));
      try{if(!localStorage.getItem("tkm-print-studio:imported-configuration-v1")){setSettings(current=>({...current,speedIps:CATALOGO_DEFAULTS.speed,darkness:CATALOGO_DEFAULTS.darkness,mediaTested:false}));localStorage.setItem("tkm-print-studio:imported-configuration-v1","1")}}catch{}
      setCatalogState("ready");
    }).catch(()=>{if(alive)setCatalogState("error")});
    return()=>{alive=false};
  }, [technical]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  useEffect(() => {
    if (!hydrated) return;
    const snapshot: StudioSnapshot = { version: 1, theme, templates:templates.filter(t=>t.imported?.id!=="9001"), settings, jobs, logs, recentTemplateIds:recentTemplateIds.filter(id=>id!=="imported-9001") };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot)); } catch { console.warn("Armazenamento local indisponível; exporte os dados antes de fechar."); }
  }, [theme, templates, settings, jobs, logs, recentTemplateIds, hydrated]);

  const addLog = useCallback((message: string, level: StudioLog["level"] = "info") => {
    setLogs((current) => [{ id: makeId(), at: new Date().toISOString(), level, message }, ...current].slice(0, 200));
  }, []);

  const markRecent = useCallback((templateId: string) => {
    setRecentTemplateIds((current) => [templateId, ...current.filter((id) => id !== templateId)].slice(0, 6));
    setTemplates((current) => current.map((template) => template.id === templateId ? { ...template, lastUsedAt: new Date().toISOString() } : template));
  }, []);

  const toggleFavorite = useCallback((templateId: string) => {
    setTemplates((current) => current.map((template) => template.id === templateId ? { ...template, favorite: !template.favorite, updatedAt: new Date().toISOString() } : template));
  }, []);

  const upsertTemplate = useCallback((template: LabelTemplate) => {
    if (!template.imported) return;
    setTemplates((current) => {
      const exists = current.some((item) => item.id === template.id);
      const next = { ...template, updatedAt: new Date().toISOString() };
      return exists ? current.map((item) => item.id === template.id ? next : item) : [next, ...current];
    });
    addLog(`Modelo ${template.name} salvo localmente.`);
  }, [addLog]);

  const duplicateTemplate = useCallback((template: LabelTemplate): LabelTemplate => {
    if(template.imported) return template;
    const now = new Date().toISOString();
    const copy: LabelTemplate = {
      ...template,
      id: makeId(),
      name: `${template.name} — cópia`,
      code: `${template.code}-COPY`,
      favorite: false,
      createdAt: now,
      updatedAt: now,
      fields: template.fields.map((item) => ({ ...item, id: makeId() })),
    };
    delete copy.lastUsedAt;
    setTemplates((current) => [copy, ...current]);
    addLog(`Modelo ${template.name} duplicado.`);
    return copy;
  }, [addLog]);

  const deleteTemplate = useCallback((templateId: string) => {
    if(templateId.startsWith("imported-")) return;
    setTemplates((current) => current.filter((template) => template.id !== templateId));
    setRecentTemplateIds((current) => current.filter((id) => id !== templateId));
    addLog("Modelo removido do catálogo local.", "warning");
  }, [addLog]);

  const updateSettings = useCallback((patch: Partial<PrinterSettings>) => {
    setSettings((current) => ({ ...current, ...patch }));
  }, []);

  const resetSettings = useCallback(() => {
    setSettings({ ...defaultPrinterSettings });
    addLog("Preferências locais da impressora restauradas.", "warning");
  }, [addLog]);

  const enqueueJob = useCallback((template: LabelTemplate, values: PrintValues, quantity: number, isTest = false): string => {
    const zpl = generateZpl(template, values, settings, quantity);
    const now = new Date().toISOString();
    const id = makeId();
    const job: QueueJob = {
      id,
      template: { ...template, fields: template.fields.map((item) => ({ ...item })) },
      values: { ...values },
      quantity,
      zpl,
      ...(template.imported?{printPreferences:{speedIps:CATALOGO_DEFAULTS.speed,darkness:CATALOGO_DEFAULTS.darkness,roll:template.imported.roll}}:{}),
      status: "pending",
      createdAt: now,
      updatedAt: now,
      isTest,
      logs: [{ at: now, message: "Trabalho adicionado à fila simulada. Nenhum dado foi enviado à impressora." }],
    };
    setJobs((current) => [job, ...current]);
    markRecent(template.id);
    addLog(`${isTest ? "Teste" : "Impressão"} ${template.name} adicionado à fila simulada (${quantity} etiqueta${quantity === 1 ? "" : "s"}).`);
    return id;
  }, [settings, markRecent, addLog]);

  const enqueueTest = useCallback((): string => {
    const values = { ...initialValues(testTemplate), detail: `${settings.dpi} DPI • ${settings.mediaWidthMm}×${settings.mediaHeightMm} MM` };
    const template = { ...testTemplate, widthMm: Math.min(60, settings.mediaWidthMm), heightMm: Math.min(30, settings.mediaHeightMm) };
    return enqueueJob(template, values, 1, true);
  }, [enqueueJob, settings]);

  const simulateJob = useCallback((jobId: string, outcome: "success" | "error" = "success") => {
    const startedAt = new Date().toISOString();
    setJobs((current) => current.map((job) => job.id === jobId && (job.status === "pending" || job.status === "error") ? {
      ...job,
      status: "simulating",
      updatedAt: startedAt,
      logs: [...job.logs, { at: startedAt, message: "Simulação iniciada pelo usuário." }],
    } : job));
    window.setTimeout(() => {
      const finishedAt = new Date().toISOString();
      setJobs((current) => current.map((job) => {
        if (job.id !== jobId || job.status !== "simulating") return job;
        if (outcome === "error") {
          return { ...job, status: "error", error: "Falha simulada de comunicação. Nenhuma impressão física ocorreu.", updatedAt: finishedAt, logs: [...job.logs, { at: finishedAt, message: "Falha simulada de comunicação." }] };
        }
        const next = { ...job, status: "completed_simulated" as const, updatedAt: finishedAt, logs: [...job.logs, { at: finishedAt, message: "Concluído simulado. Nenhuma etiqueta física foi impressa." }] };
        delete next.error;
        return next;
      }));
      setLogs((current) => [{ id: makeId(), at: finishedAt, level: (outcome === "error" ? "error" : "info") as StudioLog["level"], message: outcome === "error" ? "Trabalho simulado terminou com erro de comunicação fictício." : "Trabalho concluído apenas no modo simulado." }, ...current].slice(0, 200));
    }, 900);
  }, []);

  const cancelJob = useCallback((jobId: string) => {
    const now = new Date().toISOString();
    setJobs((current) => current.map((job) => job.id === jobId && (job.status === "pending" || job.status === "simulating") ? { ...job, status: "cancelled", updatedAt: now, logs: [...job.logs, { at: now, message: "Cancelado pelo usuário antes de qualquer envio físico." }] } : job));
    addLog("Trabalho cancelado na fila simulada.", "warning");
  }, [addLog]);

  const reprintJob = useCallback((job: QueueJob): string => { if(!job.template.imported&&!job.isTest)throw Error("Modelo antigo removido do catálogo. Escolha uma etiqueta do CATALOGO."); return enqueueJob(job.template,job.values,job.quantity,job.isTest); }, [enqueueJob]);

  const clearLogs = useCallback(() => setLogs([]), []);

  return {
    hydrated,
    catalogState,
    theme,
    setTheme,
    templates,
    settings,
    jobs,
    logs,
    recentTemplateIds,
    updateSettings,
    resetSettings,
    toggleFavorite,
    upsertTemplate,
    duplicateTemplate,
    deleteTemplate,
    markRecent,
    enqueueJob,
    enqueueTest,
    simulateJob,
    cancelJob,
    reprintJob,
    addLog,
    clearLogs,
  };
}
