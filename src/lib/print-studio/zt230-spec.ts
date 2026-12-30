import type { Dpi, PrinterSettings, PrintMode, ValidationResult } from "./types";

// Ficha técnica da série ZT200 (modelo ZT230) + manual do fabricante (especificações de mídia).
// O motor e o transporte são limites distintos; o app adota o envelope mais conservador.
export const ZT230 = {
  printWidthMm: 104,
  mediaMinWidthMm: 19,
  mediaMaxWidthMm: 114,
  mediaMaxLabelLengthMm: 991,
  mediaMinThicknessMm: 0.076,
  mediaMaxThicknessMm: 0.25,
  gapMinMm: 2,
  gapMaxMm: 4,
  gapPreferredMm: 3,
  speedIps: [2,3,4,5,6],
  ribbonMaxWidthMm: 110,
  ribbonMaxLengthM: 450,
  ribbonRecommendedMinWidthMm: 51,
  ribbonCoreMm: 25,
  usbCableMaxM: 5,
  serialCableMaxM: 15.24,
  serialBaudRates: [4800,9600,14400,19200,28800,38400,57600,115200],
  tearOffDots: 120,
  printLengthByDpiMm: {203:3988,300:1854},
} as const;
export const ZT230_SOURCES = {
  specs:"https://www.zebra.com/br/pt/products/spec-sheets/printers/industrial/zt200-series.html",
  manual:"https://www.zebra.com/content/dam/support-dam/pt_br/documentation/unrestricted/guide/product/zt200-ug-ptbr.pdf",
  media:"https://docs.zebra.com/us/en/printers/industrial/zt200-series-industrial-printer-user-guide/c-zt2x0-specifications/r-zt2x0-media-specifications.html",
  ribbon:"https://docs.zebra.com/us/en/printers/industrial/zt200-series-industrial-printer-user-guide/c-zt2x0-specifications/r-zt2x0-ribbon-specifications.html",
  ports:"https://docs.zebra.com/us/en/printers/industrial/zt200-series-industrial-printer-user-guide/configuration/r-zt2x0-changing-printer-settings/r-zt2x0-user-menus/r-zt2x0-port-settings.html",
  support:"https://www.zebra.com/br/pt/support-downloads/printers/industrial/zt230.html",
  browserPrint:"https://www.zebra.com/br/pt/support-downloads/software/printer-software/browser-print.html",
} as const;
export function minLabelHeightMm(mode: PrintMode): number {
  return {"tear-off":17.8,peel:12.7,"liner-takeup":20.3,cutter:25.4}[mode] ?? 17.8;
}
export function maxRollDiameterMm(core: PrinterSettings["rollCoreMm"]): number {
  return core===25?152:203;
}
export function maxTearOffMm(dpi:Dpi):number { return ZT230.tearOffDots/(dpi===203?8:12); }
export function recommendedCalibrationLengthMm(s:PrinterSettings):number {
  const gap=s.mediaType==="gap"?s.gapMm:0;
  return Math.ceil((s.mediaHeightMm+gap+25.4)*10)/10;
}
function inRange(n:number,min:number,max:number){return Number.isFinite(n)&&n>=min&&n<=max;}
export function validatePrinterProfile(s:PrinterSettings):ValidationResult {
 const errors:ValidationResult["errors"]=[],warnings:ValidationResult["warnings"]=[];
 const error=(field:string,message:string)=>errors.push({field,message});
 const warn=(field:string,message:string)=>warnings.push({field,message});
 const range=(field:string,value:number,min:number,max:number,label:string)=>{if(!inRange(value,min,max))error(field,label+" deve ficar entre "+min+" e "+max+".");};
 if(!s.profileName.trim())error("profileName","Informe um nome para o perfil.");
 if(![203,300].includes(s.dpi))error("dpi","Resolução deve ser 203 ou 300 DPI.");
 range("mediaWidthMm",s.mediaWidthMm,ZT230.mediaMinWidthMm,ZT230.printWidthMm,"Largura imprimível (mm)");
 range("stockWidthMm",s.stockWidthMm,ZT230.mediaMinWidthMm,ZT230.mediaMaxWidthMm,"Largura total da mídia (mm)");
 if(s.stockWidthMm<s.mediaWidthMm)error("stockWidthMm","A largura total do rolo deve ser igual ou maior que a etiqueta.");
 range("mediaHeightMm",s.mediaHeightMm,minLabelHeightMm(s.mode),ZT230.mediaMaxLabelLengthMm,"Comprimento da etiqueta (mm)");
 range("mediaThicknessMm",s.mediaThicknessMm,ZT230.mediaMinThicknessMm,ZT230.mediaMaxThicknessMm,"Espessura total (mm)");
 if(s.mediaSupply==="roll"){
  if(![25,76].includes(s.rollCoreMm))error("rollCoreMm","Selecione um núcleo de 25 ou 76 mm.");
  range("rollDiameterMm",s.rollDiameterMm,s.rollCoreMm,maxRollDiameterMm(s.rollCoreMm),"Diâmetro externo do rolo (mm)");
 }
 if(s.mediaType==="gap")range("gapMm",s.gapMm,ZT230.gapMinMm,ZT230.gapMaxMm,"Espaço entre etiquetas (mm)");
 if(s.mediaType!=="gap"&&s.sensor!=="reflective")error("sensor","Sensor reflexivo requerido para mídia contínua ou marca preta neste perfil.");
 if(s.mediaType==="blackmark")warn("mediaType","Confirme a marca preta no verso e calibre pelo painel da Zebra (ODU superior a 1,0).");
 if(s.mediaType==="continuous")warn("mediaType","Mídia contínua não tem intervalo; o arquivo precisa definir o comprimento.");
 if(s.method==="transfer"){
  if(!s.transferConfirmed)error("transferConfirmed","Confirme que a unidade de ribbon está instalada.");
  range("ribbonWidthMm",s.ribbonWidthMm,19,ZT230.ribbonMaxWidthMm,"Largura do ribbon (mm)");
  range("ribbonLengthM",s.ribbonLengthM,1,ZT230.ribbonMaxLengthM,"Comprimento do ribbon (m)");
  if(s.ribbonWidthMm<s.stockWidthMm)error("ribbonWidthMm","Ribbon deve cobrir toda a largura da mídia, incluindo liner.");
  if(s.ribbonWidthMm<=51&&!s.narrowRibbonConfirmed)error("narrowRibbonConfirmed","Ribbon de 51 mm ou menos requer teste de compatibilidade documentado.");
 }
 if(s.mode==="peel"&&!s.peelConfirmed)error("peelConfirmed","Confirme a instalação do destacador.");
 if(s.mode==="liner-takeup"&&(!s.peelConfirmed||!s.linerTakeupConfirmed))error("linerTakeupConfirmed","Confirme destacador e recolhedor de liner na ZT230.");
 if(s.mode==="cutter"&&!s.cutterConfirmed)error("cutterConfirmed","Confirme a instalação da guilhotina.");
 if((s.mode==="peel"||s.mode==="liner-takeup")&&s.mediaType==="continuous")error("mode","Destacamento automático exige etiquetas individuais; não use bobina contínua.");
 if(!(ZT230.speedIps as readonly number[]).includes(s.speedIps))error("speedIps","Velocidade deve ser 2, 3, 4, 5 ou 6 ips.");
 range("darkness",s.darkness,0,30,"Intensidade");
 if(s.darkness>=25)warn("darkness","Intensidade alta pode prejudicar leitura e desgaste. Use o menor valor que dê boa qualidade.");
 range("tearOffPositionMm",s.tearOffPositionMm,-maxTearOffMm(s.dpi),maxTearOffMm(s.dpi),"Posição de destacamento (mm)");
 range("quietZoneMm",s.quietZoneMm,0,10,"Margem de layout (mm)");
 range("offsetXmm",s.offsetXmm,-20,20,"Offset X do layout (mm)");
 range("offsetYmm",s.offsetYmm,-20,20,"Offset Y do layout (mm)");
 if(s.mediaType!=="continuous"&&s.calibrationMaxMm!==null){
  range("calibrationMaxMm",s.calibrationMaxMm,recommendedCalibrationLengthMm(s),ZT230.printLengthByDpiMm[s.dpi]??0,"Comprimento máximo de calibração (mm)");
 }
 if(s.connectionType==="USB")range("usbCableLengthM",s.usbCableLengthM,0.1,ZT230.usbCableMaxM,"Cabo USB (m)");
 if(s.connectionType==="RS-232"){
  range("serialCableLengthM",s.serialCableLengthM,0.1,ZT230.serialCableMaxM,"Cabo serial (m)");
  if(!(ZT230.serialBaudRates as readonly number[]).includes(s.serialBaud))error("serialBaud","Selecione uma taxa documentada no menu PORTS.");
  if(![7,8].includes(s.serialDataBits)||![1,2].includes(s.serialStopBits))error("serialDataBits","Confira os bits da porta serial.");
  if(!/^COM[1-9]\d*$/i.test(s.serialPort.trim()))error("serialPort","Informe uma porta COM válida.");
 }
 if(["Ethernet","Wi-Fi","Paralela"].includes(s.connectionType)&&!s.connectionOptionConfirmed)error("connectionOptionConfirmed","Confirme a interface opcional instalada; ela não foi detectada.");
 if(["Ethernet","Wi-Fi"].includes(s.connectionType)&&s.networkProtocol==="static"&&!/^(\d{1,3}\.){3}\d{1,3}$/.test(s.ethernetAddress.trim()))error("ethernetAddress","Informe o IPv4 configurado no painel da impressora.");
 if(["Ethernet","Wi-Fi"].includes(s.connectionType)&&s.networkProtocol==="static"&&s.ethernetAddress.split(".").some(x=>Number(x)>255))error("ethernetAddress","IPv4 inválido.");
 if(!s.mediaTested)warn("mediaTested","Perfil ainda não confirmado em teste físico. Qualidade e leitura dos códigos não estão validadas.");
 return {errors,warnings};
}
