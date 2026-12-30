import { describe, expect, it } from "vitest";
import { createDefaultTemplates, defaultPrinterSettings } from "@/lib/print-studio/defaults";
import { encodeZplField, generateZpl, initialValues, mmToDots, normalizeEan13, validatePrint } from "@/lib/print-studio/zpl";
import { parseCsv } from "@/lib/print-studio/csv";

describe("TKM Print Studio — validação e ZPL", () => {
  it("calcula EAN-13 com 12 dígitos e aceita 13 válidos", () => {
    expect(normalizeEan13("000000000000")).toEqual({ valid: true, normalized: "0000000000000" });
    expect(normalizeEan13("0000000000000").valid).toBe(true);
  });

  it("recusa EAN-13 com dígito verificador incorreto", () => {
    expect(normalizeEan13("0000000000001").valid).toBe(false);
    expect(normalizeEan13("123").valid).toBe(false);
  });

  it("converte milímetros em dots conforme o DPI", () => {
    expect(mmToDots(104, 203)).toBe(832);
    expect(mmToDots(104, 300)).toBe(1248);
    expect(mmToDots(60, 203)).toBe(480);
  });

  it("escapa caracteres de controle e delimitadores ZPL", () => {
    expect(encodeZplField("A^~B\n")).toBe("A_5E_7EB_0A");
  });

  it("gera ZPL de etiqueta com dimensões, campos e quantidade", () => {
    const template = createDefaultTemplates()[0]!;
    const zpl = generateZpl(template, initialValues(template), defaultPrinterSettings, 2);
    expect(zpl).toContain("^XA");
    expect(zpl).toContain("^PW480");
    expect(zpl).toContain("^LL240");
    expect(zpl).toContain("^A0N");
    expect(zpl).toContain("^PQ2");
    expect(zpl.endsWith("^XZ")).toBe(true);
  });

  it("não permite que texto do CSV injete comandos ZPL", () => {
    const template = createDefaultTemplates()[0]!;
    const values = { ...initialValues(template), productName: "DEMO^XZ" };
    const zpl = generateZpl(template, values, defaultPrinterSettings, 1);
    expect(zpl).toContain("DEMO_5EXZ");
    expect(zpl).not.toContain("DEMO^XZ");
  });

  it("recusa quantidade fora do intervalo e texto fora da área útil", () => {
    const template = { ...createDefaultTemplates()[0]!, widthMm: 20 };
    const values = initialValues(template);
    expect(validatePrint(template, values, defaultPrinterSettings, 0).errors.length).toBeGreaterThan(0);
    expect(validatePrint(template, values, defaultPrinterSettings, 1).errors.some((error) => error.message.includes("largura útil") || error.message.includes("mídia"))).toBe(true);
  });

  it("valida lote CSV local antes de enfileirar", () => {
    const template = createDefaultTemplates()[0]!;
    const result = parseCsv("productName;price;quantity\nCAFÉ DEMO;19,90;2\n", template, defaultPrinterSettings);
    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.quantity).toBe(2);
    expect(result.rows[0]?.errors).toEqual([]);
  });

  it("recusa colunas CSV que não pertencem ao modelo", () => {
    const template = createDefaultTemplates()[0]!;
    const result = parseCsv("productName;zpl\nDEMO;^XA\n", template, defaultPrinterSettings);
    expect(result.errors.some((error) => error.includes("não reconhecidas"))).toBe(true);
  });
});
