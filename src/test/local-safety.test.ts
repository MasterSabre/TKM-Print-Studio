import { describe, it, expect } from "vitest";
import { createDefaultTemplates, defaultPrinterSettings } from "@/lib/print-studio/defaults";
import { encodeZplField, generateZpl, initialValues, validatePrint, positionedLayout } from "@/lib/print-studio/zpl";
import { parseCsv } from "@/lib/print-studio/csv";
describe("Revisão local do TKM Print Studio", () => {
  for (const template of createDefaultTemplates()) {
    for (const dpi of [203, 300] as const) {
      it(`gera ${template.name} em ${dpi} dpi`, () => {
        const profile = {...defaultPrinterSettings, dpi, mediaWidthMm: template.widthMm, stockWidthMm: template.widthMm, mediaHeightMm: template.heightMm};
        expect(validatePrint(template, initialValues(template), profile, 1).errors).toEqual([]);
        const zpl = generateZpl(template, initialValues(template), profile, 1);
        expect(zpl).toContain("^PQ1");
        expect(zpl.endsWith("^XZ")).toBe(true);
        for (const part of positionedLayout(template, profile)) {
          expect(part.x + part.width).toBeLessThanOrEqual(template.widthMm + 0.01);
          expect(part.y + part.height).toBeLessThanOrEqual(template.heightMm + 0.01);
        }
      });
    }
  }
  it("escapa também o próprio prefixo hexadecimal", () => expect(encodeZplField("_5E^~")).toBe("_5F5E_5E_7E"));
  it("não deixa deslocamento cortar o layout", () => {
    const t = createDefaultTemplates()[0]!;
    expect(validatePrint(t, initialValues(t), {...defaultPrinterSettings, offsetXmm: 20}, 1).errors.length).toBeGreaterThan(0);
  });
  it("bloqueia rotação não validada e permite 180 em uma só orientação da etiqueta", () => {
    const t = createDefaultTemplates()[0]!;
    expect(() => generateZpl(t, initialValues(t), {...defaultPrinterSettings, orientation: 90}, 1)).toThrow();
    expect(generateZpl(t, initialValues(t), {...defaultPrinterSettings, orientation: 180}, 1)).toContain("^POI");
  });
  it("rejeita CSV malformado e lotes acima de 500 etiquetas", () => {
    const t = createDefaultTemplates()[0]!;
    expect(parseCsv('productName;price;quantity\n"DEMO;19,90;1',t,defaultPrinterSettings).rows[0]?.errors.length).toBeGreaterThan(0);
    expect(parseCsv("productName;price;quantity\nDEMO;19,90;300\nDEMO;19,90;300",t,defaultPrinterSettings).errors.length).toBeGreaterThan(0);
  });
  it("envia 12 dígitos EAN para cálculo do verificador na impressora", () => {
    const t = createDefaultTemplates()[2]!;
    const zpl = generateZpl(t, initialValues(t), defaultPrinterSettings, 1);
    expect(zpl).toContain("^FD000000000000^FS");
  });
});
