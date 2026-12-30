import {describe,it,expect} from "vitest";
import {friendlyIssue,printerHelp} from "@/lib/print-studio/friendly";
describe("orientações para operadores",()=>{
  it("explica incompatibilidade de rolo sem exigir conhecimento técnico",()=>expect(friendlyIssue("Largura maior que a mídia configurada (40 mm).")).toContain("Escolha outro modelo"));
  it("fornece ação para cada cenário de falha",()=>{expect(Object.keys(printerHelp)).toHaveLength(6);expect(printerHelp["no-paper"].action).toContain("Coloque um novo rolo");});
  it("não recomenda reenviar impressão real sem conferir",()=>expect(printerHelp["communication-error"].action).toContain("Não reenvie"));
});
