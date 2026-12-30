import type { LabelTemplate, PrintValues, PrinterSettings, TemplateField } from "./types";
export interface ImportedImport {
 id:string;name:string;roll:"P"|"G";widthDots:number[];heightDots:number[];placeholders:string[];portalSpeed:number;portalDarkness:number;portalQuantity:number;template:string;physicalBlocked?:string;layoutNote?:string;fieldLimits?:Record<string,number>;
}
export const CATALOGO_DEFAULTS={speed:6,darkness:18,quantity:1} as const;
const optionFields=["kvelocidadek","ktonalidadek","kqtdk"];
const labels:Record<string,string>={katacadok:"Preço atacado (R$)",kespecialk:"Preço Preço especial (R$)",kvarejok:"Preço varejo (R$)",kminimok:"Mínimo de unidades",kcaixaqtdk:"Caixa: quantidade",kcaixavalork:"Caixa: valor",kamaqtdk:"Amarração: quantidade",kamavalork:"Amarração: valor",kunidadek:"Unidade de referência (kg, un.)",katacadounk:"Atacado por unidade",kvarejounk:"Varejo por unidade",keank:"EAN-13",kdatamatrixk:"Data Matrix (opcional)",kprodutok:"Descrição do produto",kbalancak:"Código da balança",kcodinternok:"Código interno",klojak:"Nome da loja",klojaidk:"Número da loja",kdiak:"Data",khorak:"Hora",kfilialk:"Filial",ksequencialk:"Sequencial"};
export function fieldLabel(key:string){return labels[key]??(key.match(/^klinha(\d+)k$/)?"Linha "+key.match(/^klinha(\d+)k$/)?.[1]:key);}
export function importedFieldValue(key:string){const now=new Date();return key==="ksequencialk"?"1":key==="kdiak"?now.toLocaleDateString("pt-BR"):key==="khorak"?now.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"}):""}
const PRICE_TEST_DEFAULTS:Record<string,string>={kprodutok:"PRODUTO FICTÍCIO 1KG",katacadok:"12,34",kespecialk:"12,34",kvarejok:"15,67",kminimok:"03",kcaixaqtdk:"8",kcaixavalork:"98,72",kamaqtdk:"3",kamavalork:"37,02",kunidadek:"1kg",katacadounk:"12,34",kvarejounk:"15,67",keank:"2000000000008",klojaidk:"000",kdatamatrixk:"TESTE-SEM-VALOR"};
export function normalizeCatalog(value:unknown):LabelTemplate[]{
 if(!Array.isArray(value)||!value.length||value.length>1000)throw Error("Catálogo CATALOGO inválido.");
 const seen=new Set<string>(),now=new Date().toISOString();
 return value.map((raw:unknown)=>{
  const m=raw as ImportedImport;
  if(!m||typeof m.id!=="string"||!/^\d+$/.test(m.id)||seen.has(m.id)||typeof m.name!=="string"||!m.name.trim()||!["P","G"].includes(m.roll)||typeof m.template!=="string"||m.template.length>2_000_000||!Array.isArray(m.widthDots)||m.widthDots.length!==1||!Number.isInteger(m.widthDots[0])||!m.widthDots[0]||!Array.isArray(m.heightDots)||m.heightDots.length>1||!Array.isArray(m.placeholders))throw Error("Modelo CATALOGO inválido.");
  seen.add(m.id);const widthDots=m.widthDots[0]!,heightDots=m.heightDots[0]??null;
  const fields:TemplateField[]=m.placeholders.filter(k=>!optionFields.includes(k)&&/^k[a-z0-9]+k$/.test(k)).sort((a,b)=>fieldLabel(a).localeCompare(fieldLabel(b),"pt-BR",{numeric:true})).map(key=>({id:m.id+"-"+key,key,label:fieldLabel(key),type:"text",required:["kprodutok","kbalancak","klojak","klojaidk","kcodinternok","kfilialk","ksequencialk"].includes(key)||(m.id==="9001"&&["katacadok","kespecialk","kvarejok","kminimok","keank","kdiak","khorak"].includes(key)),maxLength:Math.min(80,m.fieldLimits?.[key]??80),defaultValue:m.id==="9001"?(PRICE_TEST_DEFAULTS[key]??importedFieldValue(key)):importedFieldValue(key)}));
  const name=m.name.replace(/\s*\([PG]\)\s*$/,"").trim();const code=name.split(/\s+-\s+/)[0]??m.id;
  return {id:"imported-"+m.id,name,code,category:"Rolo "+m.roll,description:m.layoutNote??"Modelo original do CATALOGO • formato declarado em ZPL, 8 dots/mm.",widthMm:widthDots/8,heightMm:heightDots!==null?heightDots/8:0,layout:"imported",fields,favorite:false,createdAt:now,updatedAt:now,imported:{id:m.id,roll:m.roll,widthDots,heightDots,raw:m.template,placeholders:m.placeholders,portalSpeed:m.portalSpeed,portalDarkness:m.portalDarkness,portalQuantity:m.portalQuantity,...(m.physicalBlocked?{physicalBlocked:m.physicalBlocked}:{}),...(m.layoutNote?{layoutNote:m.layoutNote}:{})}};
 });
}
export function importedDimensions(t:LabelTemplate){return t.imported? t.widthMm.toLocaleString("pt-BR",{maximumFractionDigits:3})+" × "+(t.imported.heightDots===null?"altura indefinida":t.heightMm.toLocaleString("pt-BR",{maximumFractionDigits:3}))+" mm":t.widthMm+" × "+t.heightMm+" mm";}
export interface ZplToken {code:string;args:string}
export function zplTokens(raw:string):ZplToken[]{
 const matches=[...raw.matchAll(/[\^~][A-Z][A-Z0-9]/g)];
 return matches.map((m,i)=>{const code=m[0]!,field=raw.slice(m.index!+3,matches[i+1]?.index??raw.length);return {code,args:code==='^FD'||code==='^SN'?field.replace(/^[\r\n]+|[\r\n]+$/g,''):field.trim()};});
}
export function printableTokens(raw:string):ZplToken[]{
 const groups=[...raw.matchAll(/\^XA([\s\S]*?)\^XZ/g)].map(m=>m[1]??"").filter(s=>/\^(FD|GF|GB|SN|XG)/.test(s));
 if(groups.length!==1)throw Error("O modelo exige revisão do formato original.");
 return zplTokens(groups[0]!);
}
const allowed=new Set(["^A0","^BC","^BE","^BX","^BY","^CI","^FB","^FC","^FD","^FH","^FO","^FR","^FS","^FT","^GB","^GF","^LH","^LL","^LR","^LS","^LT","^PM","^PO","^PQ","^PW","^SN"]);
const removed=new Set(["^ID","^JM","^JU","^MM","^MN","^MT","^PR","~CC","~CD","~CT","~DG","~JS","~SD","~TA"]);
export function formatIssues(t:LabelTemplate,s?:PrinterSettings):string[]{
 const g=t.imported;if(!g)return [];
 const e:string[]=[];
 if(g.physicalBlocked)e.push(g.physicalBlocked);
 if(g.heightDots===null)e.push("O CATALOGO não declarou a altura (^LL); confirme a medida física antes de gerar o ZPL.");
 if(g.widthDots>832)e.push("Formato original acima de 832 dots (104 mm), limite conservador do TKM. Aguarda teste físico.");
 if(g.widthDots<152)e.push("Formato abaixo da largura mínima de mídia.");
 if(g.heightDots!==null&&(g.heightDots/8<12.7||g.heightDots/8>991))e.push("Comprimento fora do envelope de mídia do TKM.");
 if(g.heightDots!==null&&g.heightDots<0)e.push("Comprimento original inválido.");
 if(s&&s.dpi!==203)e.push("O modelo original usa 8 dots/mm (203 DPI); não converta automaticamente para 300 DPI.");
 try{
  const tokens=printableTokens(g.raw);
  if(tokens.some(t=>t.code==="^XG")||g.raw.includes("~DG"))e.push("O modelo referência gráfico armazenado na impressora; precisa validação local antes de exportar.");
  if(tokens.some(t=>!allowed.has(t.code)&&!removed.has(t.code)&&t.code!=="^XG"))e.push("O formato contém comandos ainda não validados.");
 }catch{e.push("Estrutura ZPL não validada.");}
 return e;
}
export function effectiveImportedProfile(t:LabelTemplate,s:PrinterSettings):PrinterSettings{
 if(!t.imported)return s;
 if(t.imported.id==="9001")return {...s,mediaWidthMm:t.widthMm,mediaHeightMm:t.heightMm,stockWidthMm:Math.max(s.stockWidthMm,t.widthMm),mediaTested:false,speedIps:3,darkness:18.9};
 // O formato vem do ZPL. Não altera a configuração real nem declara a mídia verificada.
 return {...s,mediaWidthMm:t.widthMm,mediaHeightMm:t.heightMm,stockWidthMm:Math.max(s.stockWidthMm,t.widthMm),mediaTested:false,speedIps:CATALOGO_DEFAULTS.speed,darkness:CATALOGO_DEFAULTS.darkness};
}
function encodeField(text:string,indicator:string):string {
 return Array.from(text).map(ch=>{
  const n=ch.codePointAt(0)??0;
  if(ch==="^"||ch==="~"||ch===indicator||n<32||n===127)return indicator+n.toString(16).toUpperCase().padStart(2,"0");
  return ch;
 }).join("");
}
export function safeImportedZpl(t:LabelTemplate,values:PrintValues,quantity:number):string{
 if(!t.imported)throw Error("Modelo CATALOGO esperado.");
 const issues=formatIssues(t);if(issues.length)throw Error(issues.join(" "));
 if(!Number.isInteger(quantity)||quantity<1||quantity>500)throw Error("Quantidade inválida.");
 const g=t.imported,sequential=g.id==="104",start=values["ksequencialk"]??"";
 if(sequential&&(!/^[1-9][0-9]{0,5}$/.test(start)||Number(start)+quantity-1>999999))throw Error("Sequencial acima do limite. Use números de 1 a 999999.");
 let serialFields=0;
 const tokens=printableTokens(g.raw),lines=["^XA","^PW"+g.widthDots,"^LL"+g.heightDots];let indicator:string|null=null;
 for(const token of tokens){
  if(removed.has(token.code)||["^PQ","^PW","^LL"].includes(token.code))continue;
  if(!allowed.has(token.code))throw Error("Comando não permitido no formato local: "+token.code);
  if(token.code==="^FH"){indicator=token.args[0]||"_";if(indicator==="^"||indicator==="~")throw Error("Indicador hexadecimal inválido.");lines.push("^FH"+indicator);continue;}
  let args=token.args;
  if(sequential&&token.code==="^FD"&&args==="ksequencialk"){
   if(indicator!==null&&lines.at(-1)?.startsWith("^FH"))lines.pop();
   indicator=null;lines.push("^SN"+start+",1,N");serialFields++;continue;
  }
  if(token.code==="^FD"||token.code==="^SN"){
   const keys=g.placeholders.filter(k=>!optionFields.includes(k)&&args.includes(k));
   if(keys.length){
    const esc=indicator??"_";
    if(indicator===null){args=args.replaceAll("_","_5F");lines.push("^FH_");}
    for(const key of keys)args=args.replaceAll(key,()=>encodeField(g.id==="9001"&&key==="keank"?(values[key]??"").slice(0,12):values[key]??"",esc));
    for(const key of optionFields)if(args.includes(key))throw Error("Campo de configuração em texto não reconhecido.");
   }
  }else if(g.placeholders.some(k=>args.includes(k)))throw Error("Placeholder fora de um campo de dados não permitido.");
  lines.push(token.code+args);
  if(token.code==="^FS")indicator=null;
 }
 if(sequential&&serialFields!==1)throw Error("Campo sequencial original inválido.");
 if(g.id==="9001"&&!values["kdatamatrixk"]){const i=lines.findIndex(line=>line.startsWith("^BX"));if(i>0){const end=lines.indexOf("^FS",i);if(end>=0)lines.splice(i-1,end-i+2);}}
 lines.push("^PQ"+quantity+(sequential?",0,0,Y":g.id==="9001"?",1,1,Y":""),"^XZ");
 return lines.join("\n");
}
