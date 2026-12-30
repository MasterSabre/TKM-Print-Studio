import type { CsvParseResult, LabelTemplate, PrinterSettings } from "./types";
import { validatePrint } from "./zpl";

function parseLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index] ?? "";
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === ";" && !quoted) {
      cells.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  if (quoted) throw new Error("Aspas não fechadas no CSV.");
  cells.push(current.trim());
  return cells;
}

export function parseCsv(text: string, template: LabelTemplate, settings: PrinterSettings): CsvParseResult {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length === 0) return { rows: [], errors: ["O CSV está vazio."], headers: [] };
  let headers: string[];
  try { headers = parseLine(lines[0] ?? ""); } catch { return { rows: [], errors: ["Cabeçalho CSV inválido."], headers: [] }; }
  const allowed = new Set([...template.fields.map((item) => item.key), "quantity"]);
  const errors: string[] = [];
  const unknown = headers.filter((header) => !allowed.has(header));
  if (unknown.length > 0) errors.push(`Colunas não reconhecidas: ${unknown.join(", ")}. Use apenas campos do modelo e quantity.`);
  const missing = template.fields.filter((field) => field.required && !headers.includes(field.key));
  if (missing.length) errors.push("Campos obrigatórios ausentes: " + missing.map(field => field.key).join(", "));
  if (new Set(headers).size !== headers.length) errors.push("O CSV contém cabeçalhos duplicados.");
  const rows = lines.slice(1, 501).map((line, index) => {
    let cells: string[];
    try { cells = parseLine(line); } catch { return { line: index + 2, values: {}, quantity: 0, errors: [{ message: "Aspas não fechadas na linha." }] }; }
    const values = Object.fromEntries(template.fields.map((item) => {
      const column = headers.indexOf(item.key);
      return [item.key, column >= 0 ? (cells[column] ?? "") : ""];
    }));
    const quantityIndex = headers.indexOf("quantity");
    const quantity = quantityIndex >= 0 ? Number(cells[quantityIndex] ?? "") : 1;
    const validation = validatePrint(template, values, settings, quantity);
    if (cells.length !== headers.length) validation.errors.push({ message: "Número de colunas diferente do cabeçalho." });
    return { line: index + 2, values, quantity, errors: validation.errors };
  });
  if (lines.length > 501) errors.push("O lote foi limitado a 500 linhas por vez.");
  if (rows.reduce((sum, row) => sum + (Number.isFinite(row.quantity) ? row.quantity : 0), 0) > 500) errors.push("O lote deve conter no máximo 500 etiquetas no total.");
  if (rows.length === 0) errors.push("Adicione ao menos uma linha de dados após o cabeçalho.");
  return { rows, errors, headers };
}
