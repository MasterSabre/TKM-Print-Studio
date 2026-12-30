export const printerHelp = {
  "no-paper": { title: "Acabaram as etiquetas", action: "Coloque um novo rolo de etiquetas e confira se está bem posicionado." },
  "no-ribbon": { title: "Falta fita de impressão", action: "Se a impressora usa ribbon, peça ao técnico para colocar uma fita compatível." },
  "head-open": { title: "Tampa de impressão aberta", action: "Feche a tampa e confira se a trava ficou firme, sem forçar." },
  paused: { title: "Impressão pausada", action: "Confira o visor da impressora. Se estiver tudo certo, pressione Pausa para retomar." },
  offline: { title: "Impressora não encontrada", action: "Confira se está ligada e se o cabo USB está conectado. Se continuar, chame o TI." },
  "communication-error": { title: "Não foi possível comunicar com a impressora", action: "Confira o cabo e peça ajuda ao TI. Não reenvie uma impressão real sem conferir se ela saiu." },
} as const;
export type HelpScenario = keyof typeof printerHelp;
export function friendlyIssue(message: string): string {
  if (message.startsWith("Perfil da impressora:")) return "O perfil do equipamento precisa de ajustes. Peça ajuda ao TI antes de continuar.";
  if (/largura maior|altura maior|largura acima|altura acima/i.test(message)) return "Essa etiqueta não cabe no rolo configurado. Escolha outro modelo ou peça ao técnico para conferir o tamanho do rolo.";
  if (/rotação|peel|cutter|sensor|DPI|margens e deslocamentos|zona silenciosa/i.test(message)) return "O perfil da impressora precisa de um ajuste. Peça ajuda ao técnico.";
  if (/comprimento|largura útil|não cabe|longo demais|sem espaço/i.test(message)) return "O texto ou código não cabe nesta etiqueta. Reduza o conteúdo ou escolha uma etiqueta maior.";
  if (/dígito verificador|EAN-13/i.test(message)) return "Confira os números do código de barras. Digite 12 ou 13 dígitos válidos.";
  return message;
}
