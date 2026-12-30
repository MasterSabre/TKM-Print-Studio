import QRCode from "qrcode";
import {effectiveImportedProfile,formatIssues,safeImportedZpl,importedFieldValue} from "./imported-catalog";
import { ZT230, minLabelHeightMm, validatePrinterProfile } from "./zt230-spec";
import type { Dpi, LabelTemplate, PrinterSettings, PrintValues, ValidationResult } from "./types";

export const dotsPerMm = (dpi: Dpi): number => (dpi === 203 ? 8 : 12);
export const mmToDots = (mm: number, dpi: Dpi): number => Math.round(mm * dotsPerMm(dpi));
export const maxPrintWidthMm = ZT230.printWidthMm;
export const maxPrintWidthDots = (dpi: Dpi): number => mmToDots(maxPrintWidthMm, dpi);
export const maxLabelLengthMm = (dpi: Dpi): number => ZT230.printLengthByDpiMm[dpi];

export function normalizeEan13(value: string): { valid: boolean; normalized: string; message?: string } {
  const digits = value.trim();
  if (!/^\d{12,13}$/.test(digits)) {
    return { valid: false, normalized: digits, message: "Informe 12 dígitos para calcular ou 13 dígitos válidos." };
  }
  const body = digits.slice(0, 12);
  const sum = body.split("").reduce((total, char, index) => total + Number(char) * (index % 2 === 0 ? 1 : 3), 0);
  const check = (10 - (sum % 10)) % 10;
  const normalized = `${body}${check}`;
  if (digits.length === 13 && digits !== normalized) {
    return { valid: false, normalized: digits, message: `Dígito verificador inválido. O esperado é ${check}.` };
  }
  return { valid: true, normalized };
}

export function encodeZplField(value: string): string {
  return Array.from(value)
    .map((char) => {
      const code = char.codePointAt(0) ?? 0;
      if (char === "^" || char === "~" || char === "_" || code < 32 || code === 127) {
        return `_${code.toString(16).toUpperCase().padStart(2, "0")}`;
      }
      return char;
    })
    .join("");
}

export function formatPrice(value: string): string {
  const normalized = value.trim().replace(/\s/g, "").replace("R$", "");
  const number = Number(normalized.replace(",", "."));
  if (!Number.isFinite(number)) return value;
  return `R$ ${number.toFixed(2).replace(".", ",")}`;
}

export function initialValues(template: LabelTemplate): PrintValues {
  return Object.fromEntries(template.fields.map((item) => [item.key, template.imported?.id === "9001" ? (["kdiak","khorak"].includes(item.key) ? importedFieldValue(item.key) : item.defaultValue) : template.imported ? importedFieldValue(item.key) : item.defaultValue]));
}

export function getUsableArea(template: LabelTemplate, settings: PrinterSettings) {
  return {
    widthMm: Math.max(0, template.widthMm - settings.quietZoneMm * 2),
    heightMm: Math.max(0, template.heightMm - settings.quietZoneMm * 2),
  };
}

export function validateCompatibility(template: LabelTemplate, settings: PrinterSettings): string[] {
  if(template.imported) return formatIssues(template,settings);
  const errors: string[] = [];
  if (!Number.isFinite(template.widthMm) || template.widthMm < ZT230.mediaMinWidthMm || !Number.isFinite(template.heightMm) || template.heightMm < minLabelHeightMm(settings.mode)) errors.push("Dimensões inválidas do modelo.");
  if (![203, 300].includes(settings.dpi)) errors.push("DPI não suportado.");
  if (template.widthMm > maxPrintWidthMm) errors.push(`Largura acima do máximo da ZT230 (${maxPrintWidthMm} mm).`);
  if (template.widthMm > settings.mediaWidthMm) errors.push(`Largura maior que a mídia configurada (${settings.mediaWidthMm} mm).`);
  if (template.heightMm > settings.mediaHeightMm) errors.push(`Altura maior que a mídia configurada (${settings.mediaHeightMm} mm).`);
  if (template.heightMm > ZT230.mediaMaxLabelLengthMm) errors.push("Comprimento acima do limite de mídia de 991 mm usado pelo app.");
  if (template.heightMm > maxLabelLengthMm(settings.dpi)) errors.push(`Altura acima do limite de ${maxLabelLengthMm(settings.dpi)} mm para ${settings.dpi} DPI.`);
  return errors;
}

export function validatePrint(
  template: LabelTemplate,
  values: PrintValues,
  settings: PrinterSettings,
  quantity: number,
): ValidationResult {
  const errors: ValidationResult["errors"] = [];
  const warnings: ValidationResult["warnings"] = [];
  if(template.imported){
    const profile=effectiveImportedProfile(template,settings);
    errors.push(...formatIssues(template,settings).map(message=>({message})));
    const issues=validatePrinterProfile(profile);
    errors.push(...issues.errors.map(issue=>({message:"Perfil para simulação: "+issue.message})));
    warnings.push({message:"Formato e rolo de referência do CATALOGO; a mídia física ainda precisa ser medida e validada."});
    if(!Number.isInteger(quantity)||quantity<1||quantity>500)errors.push({message:"A quantidade deve ser um inteiro entre 1 e 500."});
    for(const field of template.fields){const v=(values[field.key]??"").trim();if(field.required&&!v)errors.push({field:field.key,message:field.label+" é obrigatório."});if(v.length>field.maxLength)errors.push({field:field.key,message:field.label+" excede o limite de caracteres."});}
    if(!errors.length){try{safeImportedZpl(template,values,quantity);}catch(e){errors.push({message:e instanceof Error?e.message:"Formato ainda não validado."});}}
    return {errors,warnings};
  }

  errors.push(...validateCompatibility(template, settings).map((message) => ({ message })));
  const profile=validatePrinterProfile(settings);
  errors.push(...profile.errors.map(issue=>({message:"Perfil da impressora: "+issue.message})));
  warnings.push(...profile.warnings.map(issue=>({message:issue.message})));
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 500) {
    errors.push({ message: "A quantidade deve ser um número inteiro entre 1 e 500." });
  }
  const usable = getUsableArea(template, settings);
  if (usable.widthMm <= 0 || usable.heightMm <= 0) {
    errors.push({ message: "A zona silenciosa deixou a etiqueta sem área útil." });
  }
  for (const item of template.fields) {
    const raw = values[item.key] ?? "";
    const value = raw.trim();
    if (item.required && !value) {
      errors.push({ field: item.key, message: `${item.label} é obrigatório.` });
      continue;
    }
    if (!value) continue;
    if (value.length > item.maxLength) {
      errors.push({ field: item.key, message: `${item.label} excede ${item.maxLength} caracteres.` });
    }
    if (item.type === "price" && !/^\d+([.,]\d{1,2})?$/.test(value.replace("R$", "").trim())) {
      errors.push({ field: item.key, message: `${item.label} deve usar um valor como 19,90.` });
    }
    if (item.type === "ean13") {
      const ean = normalizeEan13(value);
      if (!ean.valid) errors.push({ field: item.key, message: ean.message ?? "EAN-13 inválido." });
    }
    if (item.type === "code128" && !/^[\x20-\x7E]+$/.test(value)) {
      errors.push({ field: item.key, message: `${item.label} deve conter apenas caracteres ASCII imprimíveis.` });
    }
    if (item.type === "qrcode" && new TextEncoder().encode(value).length > 80) {
      errors.push({ field: item.key, message: "O conteúdo do QR deve ter no máximo 80 caracteres nesta demonstração." });
    }
  }
  if (!Number.isFinite(settings.quietZoneMm) || settings.quietZoneMm < 0 || settings.quietZoneMm > 10 ||
      !Number.isFinite(settings.offsetXmm) || !Number.isFinite(settings.offsetYmm)) errors.push({ message: "Margens e deslocamentos inválidos." });
  if (settings.orientation !== 0 && settings.orientation !== 180) errors.push({ message: "Rotação 90°/270° requer validação física e ainda não pode ser exportada." });
  const elements = positionedLayout(template, settings);
  for (const item of template.fields) {
    const value = (values[item.key] ?? "").trim();
    if (!value) continue;
    const e = elements.find((part) => part.key === item.key);
    if (!e || e.width <= 0 || e.height <= 0 || e.x < 0 || e.y < 0 || e.x + e.width > template.widthMm + 0.001 || e.y + e.height > template.heightMm + 0.001) {
      errors.push({ field: item.key, message: item.label + " não cabe na área de impressão." });
      continue;
    }
    if ((item.type === "text" || item.type === "price") && fittedFont(e, item.type === "price" ? formatPrice(value) : value) < 1.8) {
      errors.push({ field: item.key, message: item.label + " não cabe na largura útil com tamanho legível." });
    }
    if (item.type === "code128" && (value.includes(">") || barcodeModule(e, value, false, settings.dpi) < 1)) {
      errors.push({ field: item.key, message: "Code128 longo demais ou contém > (reservado pelo ZPL). Amplie a etiqueta." });
    }
    if (item.type === "qrcode" && qrMagnification(e, value, settings.dpi) < 2) errors.push({ field: item.key, message: "QR Code sem área suficiente." });
    if (item.type === "ean13" && barcodeModule(e, value, true, settings.dpi) < 1) errors.push({ field: item.key, message: "EAN-13 sem espaço suficiente." });
  }
  if (settings.mode === "peel" && !settings.peelConfirmed) errors.push({ message: "O modo peel exige confirmação da opção instalada." });
  if (settings.mode === "cutter" && !settings.cutterConfirmed) errors.push({ message: "O modo cutter exige confirmação da opção instalada." });
  if (template.widthMm < settings.mediaWidthMm || template.heightMm < settings.mediaHeightMm) {
    warnings.push({ message: "O modelo é menor que a mídia configurada; confira o alinhamento antes de usar em produção." });
  }
  return { errors, warnings };
}

const fieldValue = (values: PrintValues, key: string): string => (values[key] ?? "").trim();

interface ZplElement {
  key: string;
  x: number;
  y: number;
  width: number;
  height: number;
  font: number;
  kind: "text" | "barcode" | "qr";
}

function element(template: LabelTemplate, key: string, x: number, y: number, width: number, height: number, font: number, kind: ZplElement["kind"] = "text"): ZplElement | null {
  return template.fields.some((item) => item.key === key) ? { key, x, y, width, height, font, kind } : null;
}

export function buildLayout(template: LabelTemplate): ZplElement[] {
  const w = template.widthMm;
  const h = template.heightMm;
  const items: (ZplElement | null)[] = [];
  if (template.layout === "price") {
    items.push(
      element(template, "productName", 4, 3, w - 8, 6, 3.4),
      element(template, "price", 4, 10, w - 8, 11, 9),
      element(template, "sku", 4, h - 6, w - 8, 3, 2.4),
    );
  } else if (template.layout === "promo") {
    items.push(
      element(template, "productName", 4, 3, w - 8, 6, 3.4),
      element(template, "oldPrice", 4, 10, w / 2 - 5, 5, 3),
      element(template, "price", 4, 16, w - 8, 11, 9),
      element(template, "validity", 4, h - 7, w - 8, 4, 2.5),
    );
  } else if (template.layout === "ean") {
    items.push(
      element(template, "productName", 3, 2, w - 6, 5, 3),
      element(template, "ean", 3, 8, w - 6, 13, 3, "barcode"),
      element(template, "sku", 3, h - 5, w - 6, 3, 2.2),
    );
  } else if (template.layout === "asset") {
    items.push(
      element(template, "description", 3, 2, w - 6, 4, 2.8),
      element(template, "assetCode", 3, 7, w - 6, 11, 3, "barcode"),
      element(template, "location", 3, h - 5, w - 6, 3, 2.2),
    );
  } else if (template.layout === "stock") {
    items.push(
      element(template, "productName", 4, 3, w - 8, 7, 4),
      element(template, "boxCode", 4, 12, w - 8, 17, 3, "barcode"),
      element(template, "quantityLabel", 4, 32, w / 2 - 5, 5, 3),
      element(template, "lot", w / 2, 32, w / 2 - 4, 5, 3),
    );
  } else if (template.layout === "test") {
    items.push(
      element(template, "title", 4, 5, w - 8, 7, 4.5),
      element(template, "detail", 4, 15, w - 8, 5, 3),
    );
  } else {
    let textY = 3;
    for (const item of template.fields) {
      const kind = item.type === "qrcode" ? "qr" : item.type === "ean13" || item.type === "code128" ? "barcode" : "text";
      const height = kind === "qr" ? 24 : kind === "barcode" ? 15 : 6;
      const width = kind === "qr" ? Math.min(w - 6, 24) : w - 6;
      items.push(element(template, item.key, 3, textY, width, height, item.type === "price" ? 5 : 3, kind));
      textY += height + 2;
    }
  }
  const result = items.filter((item): item is ZplElement => item !== null);
  if (template.layout !== "custom" && template.fields.some((f) => !result.some((e) => e.key === f.key && e.kind === (f.type === "qrcode" ? "qr" : f.type === "code128" || f.type === "ean13" ? "barcode" : "text")))) {
    return buildLayout({ ...template, layout: "custom" });
  }
  return result;
}

export function positionedLayout(template: LabelTemplate, settings: PrinterSettings): ZplElement[] {
  const margin = Math.max(0, settings.quietZoneMm);
  const w = template.widthMm, h = template.heightMm;
  const sx = Math.max(0, w - 2 * margin) / w;
  const sy = Math.max(0, h - 2 * margin) / h;
  return buildLayout(template).map(e => ({
    ...e, x: margin + e.x * sx + settings.offsetXmm, y: margin + e.y * sy + settings.offsetYmm,
    width: e.width * sx, height: e.height * sy, font: e.font * Math.min(sx, sy),
  }));
}
export function fittedFont(e: ZplElement, value: string): number {
  return Math.min(e.font, e.height * 0.86, e.width / Math.max(1, Array.from(value).length * 0.78));
}
export function barcodeModule(e: ZplElement, value: string, ean: boolean, dpi: Dpi): number {
  const modules = ean ? 113 : 11 * (value.length + 2) + 13 + 20;
  return Math.min(3, Math.floor(mmToDots(e.width, dpi) / modules));
}

export function qrMagnification(e: ZplElement, value: string, dpi: Dpi): number {
  try {
    const size = QRCode.create(value, { errorCorrectionLevel: "M" }).modules.size + 8;
    return Math.min(8, Math.floor(mmToDots(Math.min(e.width, e.height), dpi) / size));
  } catch { return 0; }
}

export function generateZpl(template: LabelTemplate, values: PrintValues, settings: PrinterSettings, quantity: number): string {
  const validation = validatePrint(template, values, settings, quantity);
  if (validation.errors.length > 0) throw new Error(validation.errors.map((item) => item.message).join(" "));
  if(template.imported)return safeImportedZpl(template,values,quantity);
  const dpi = settings.dpi;
  const orientation = "N";
  const lines = [
    "^XA",
    "^CI28",
    `^PW${mmToDots(template.widthMm, dpi)}`,
    `^LL${mmToDots(template.heightMm, dpi)}`,
    `^FW${orientation}`,
    `^PO${settings.orientation === 180 ? "I" : "N"}`,
    "^FX TKM PRINT STUDIO - DEMO SIMULADO",
  ];
  for (const item of positionedLayout(template, settings)) {
    const definition = template.fields.find((candidate) => candidate.key === item.key);
    if (!definition) continue;
    let value = fieldValue(values, item.key);
    if (!value) continue;
    if (definition.type === "price") value = formatPrice(value);
    if (definition.type === "ean13") value = normalizeEan13(value).normalized;
    const x = mmToDots(item.x, dpi);
    const y = mmToDots(item.y, dpi);
    if (item.kind === "barcode") {
      const height = mmToDots(Math.max(2, item.height - 4), dpi);
      const module = barcodeModule(item, value, definition.type === "ean13", dpi);
      lines.push(`^BY${module},2,${height}`);
      if (definition.type === "ean13") {
        lines.push(`^FO${x},${y}^BE${orientation},${height},2,2^FD${value.slice(0, 12)}^FS`);
      } else {
        lines.push(`^FO${x},${y}^BC${orientation},${height},Y,N,N^FH^FD${encodeZplField(value)}^FS`);
      }
    } else if (item.kind === "qr") {
      const magnification = qrMagnification(item, value, dpi);
      lines.push(`^FO${x},${y}^BQ${orientation},2,${magnification}^FH^FDMA,${encodeZplField(value)}^FS`);
    } else {
      const fontHeight = mmToDots(fittedFont(item, value), dpi);
      const fontWidth = Math.max(1, Math.floor(fontHeight * 0.72));
      lines.push(`^FO${x},${y}^A0${orientation},${fontHeight},${fontWidth}^FH^FD${encodeZplField(value)}^FS`);
    }
  }
  lines.push(`^PQ${quantity}`, "^XZ");
  return lines.join("\n");
}
