import { DualPrinterPanel } from "./dual-printer-panel";
import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Cable, Check, CircleHelp, Gauge, Network, Package, RotateCcw, Save, ScanLine, Scissors, Settings2, ShieldCheck, Usb, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ZebraBrowserPrintAdapter, type LocalStatus } from "@/lib/print-studio/adapter";
import { mmToDots } from "@/lib/print-studio/zpl";
import { ZT230, ZT230_SOURCES, maxRollDiameterMm, maxTearOffMm, minLabelHeightMm, recommendedCalibrationLengthMm, validatePrinterProfile } from "@/lib/print-studio/zt230-spec";
import type { Dpi, PrinterSettings, CalibrationAction } from "@/lib/print-studio/types";
import { Notice, SectionHeader } from "./ui";

function Field({ label, hint, children }: {label:string;hint?:string;children:(id:string)=>ReactNode}) {
 const id=useId();
 return <div className="min-w-0"><label htmlFor={id} className="field-label">{label}</label>{children(id)}{hint&&<p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">{hint}</p>}</div>;
}
function Num({label,value,onChange,min,max,step=1,hint,disabled=false}:{label:string;value:number;onChange:(v:number)=>void;min:number;max:number;step?:number;hint?:string;disabled?:boolean}) {
 return <Field label={label} {...(hint?{hint}:{})}>{id=><Input id={id} type="number" inputMode="decimal" min={min} max={max} step={step} disabled={disabled} value={Number.isFinite(value)?value:""} onChange={e=>onChange(e.target.value===""?NaN:Number(e.target.value))} className="field-control"/>}</Field>;
}
function TextField({label,value,onChange,hint}:{label:string;value:string;onChange:(v:string)=>void;hint?:string}){
 return <Field label={label} {...(hint?{hint}:{})}>{id=><Input id={id} value={value} onChange={e=>onChange(e.target.value)} className="field-control"/>}</Field>;
}
function Choice({label,value,options,onChange,hint}:{label:string;value:string|number;options:readonly (readonly [string|number,string])[];onChange:(v:string)=>void;hint?:string}){
 return <Field label={label} {...(hint?{hint}:{})}>{id=><select id={id} className="field-control w-full border px-3 text-sm" value={value} onChange={e=>onChange(e.target.value)}>{options.map(([v,t])=><option key={v} value={v}>{t}</option>)}</select>}</Field>;
}
function Toggle({label,detail,checked,onChange}:{label:string;detail?:string;checked:boolean;onChange:(v:boolean)=>void}){
 const id=useId();return <div className="flex items-center justify-between gap-3 rounded-[12px] border border-glass-border p-3"><div><label className="text-xs font-bold" htmlFor={id}>{label}</label>{detail&&<p className="mt-1 text-[10px] text-muted-foreground">{detail}</p>}</div><Switch id={id} checked={checked} onCheckedChange={onChange}/></div>;
}
function Card({icon,title,eyebrow,children}:{icon:ReactNode;title:string;eyebrow:string;children:ReactNode}){
 return <section className="glass-card p-5 sm:p-6"><div className="mb-5 flex items-center gap-3"><div className="rounded-[12px] bg-cyan/10 p-2.5 text-cyan">{icon}</div><div><div className="eyebrow mb-1">{eyebrow}</div><h2 className="text-base font-extrabold">{title}</h2></div></div>{children}</section>;
}
const actions = [["calibrate","Calibração completa"],["feed","Avançar uma etiqueta"],["length","Medir comprimento"],["no-motion","Não movimentar"],["short-cal","Calibração curta"]] as const;
export function PrinterPanel({settings,onUpdate,onReset,onLog,usb}:{usb:LocalStatus|null;settings:PrinterSettings;onUpdate:(patch:Partial<PrinterSettings>)=>void;onReset:()=>void;onLog:(message:string,level?:"info"|"warning"|"error")=>void}){
 const fixed=(v:PrinterSettings):PrinterSettings=>({...v,mediaType:"gap",mode:"tear-off",sensor:"transmissive",speedIps:6,darkness:18});
 const [s,setDraft]=useState<PrinterSettings>(fixed(settings));
 const [detecting,setDetecting]=useState(false),[restoreOpen,setRestoreOpen]=useState(false);
 const [connected,setConnected]=useState(false);
 const [detectMessage,setDetectMessage]=useState("Nenhuma impressora detectada. Os dados abaixo são preferências, não leituras reais.");
 const adapter=useMemo(()=>new ZebraBrowserPrintAdapter(),[]);
 useEffect(()=>setDraft(fixed(settings)),[settings]);
 useEffect(()=>{if(usb){setConnected(usb.connected);setDetectMessage(usb.message);if(usb.connected)setDraft(current=>fixed({...current,connectionType:"USB",usbPort:usb.port??"USB001",windowsQueue:usb.queue??"ZDesigner ZT230-200dpi ZPL",dpi:203}));}},[usb]);
 const patch=(value:Partial<PrinterSettings>)=>setDraft(current=>fixed({...current,...value,mediaTested:value.mediaTested??false}));
 const dirty=JSON.stringify(s)!==JSON.stringify(settings);
 const result=validatePrinterProfile(s),maxLength=ZT230.printLengthByDpiMm[s.dpi],minLength=minLabelHeightMm(s.mode),rollMax=maxRollDiameterMm(s.rollCoreMm),tearMax=maxTearOffMm(s.dpi),calibration=recommendedCalibrationLengthMm(s);
 const optional=["Ethernet","Wi-Fi","Paralela"].includes(s.connectionType);
 const network=["Ethernet","Wi-Fi"].includes(s.connectionType);
 const changeMedia=(value:PrinterSettings["mediaType"])=>patch({mediaType:value,sensor:value==="gap"?"transmissive":"reflective",gapMm:value==="gap"?3:0});
 const detect=async()=>{setDetecting(true);try{const r=await adapter.detect();setDetectMessage(r.message);setConnected(r.connected);if(r.connected){patch({connectionType:"USB",usbPort:r.port??"USB001",windowsQueue:r.queue??"ZDesigner ZT230-200dpi ZPL",dpi:203});onLog(r.message);toast.success("ZT230 detectada pelo Windows.");}else{onLog(r.message,"warning");toast.warning(r.message);}}finally{setDetecting(false);}};
 const save=()=>{if(result.errors.length){toast.error("Corrija os limites do perfil antes de salvar.");return;}onUpdate(s);onLog("Perfil ZT230 validado e salvo no navegador. Nenhum comando físico enviado.");toast.success("Perfil local salvo. A impressora não foi alterada.");};
 return <section>
  <DualPrinterPanel/><SectionHeader eyebrow="MODO TÉCNICO • ZEBRA ZT230" title="Configurações da impressora" description="Perfil técnico baseado nas especificações da ZT230 e no manual ZT200. Escolha apenas os recursos realmente instalados. O perfil real seleciona P: Espaço/Ranhura + Rasgar; G: Contínuo + Cortar (cortador físico confirmado). 6 ips e intensidade 18. Os demais campos são referências locais, sem gravar no firmware." action={<Button variant="outline" type="button" onClick={()=>setRestoreOpen(true)} className="glass-button"><RotateCcw/>Restaurar perfil local</Button>}/>
  <div className="glass-card mb-5 p-4 sm:p-5">
   <div className="flex flex-wrap items-center gap-2 justify-between"><div className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-cyan"/><h2 className="text-sm font-extrabold">Limites oficiais e envelope seguro do app</h2></div><span className="pill pill-amber">Sensores não verificados</span></div>
   <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">{[
    ["Resolução","203 / 300 DPI","8 ou 12 pontos/mm"],["Área imprimível","104 mm","832 / 1248 dots"],["Mídia física","19–114 mm","Largura total com liner"],["Velocidade","2–6 ips","51–152 mm/s"]
   ].map(([label,value,detail])=><div key={label} className="glass-inset p-3"><p className="text-[11px] text-muted-foreground">{label}</p><strong className="mt-1 block text-lg font-extrabold">{value}</strong><p className="text-[10px] text-muted-foreground">{detail}</p></div>)}</div>
   <p className="mt-3 text-xs text-muted-foreground">A ficha informa comprimento de impressão de 3.988 mm (203 DPI) ou 1.854 mm (300 DPI). O manual de mídia especifica etiquetas até 991 mm. O TKM limita a etiqueta a 991 mm e a área de impressão a 104 mm, conservadoramente, até teste real. São medidas distintas; o DPI é uma característica do cabeçote instalado.</p>
  </div>
  <div className="grid gap-5 xl:grid-cols-2">
   <div className="space-y-5">
    <Card icon={<Cable className="h-5 w-5"/>} title="Conexão e driver" eyebrow="01 • COMUNICAÇÃO">
      <div className="grid gap-4 sm:grid-cols-2">
       <TextField label="Nome do perfil" value={s.profileName} onChange={v=>patch({profileName:v})}/>
       <Choice label="Interface" value={s.connectionType} options={[["USB","USB (padrão)"],["RS-232","Serial RS-232 (padrão)"],["Ethernet","Ethernet 10/100 (opcional)"],["Wi-Fi","Wi-Fi (opcional)"],["Paralela","IEEE 1284 / LPT (opcional)"]]} onChange={v=>patch({connectionType:v as PrinterSettings["connectionType"],connectionOptionConfirmed:false})}/>
       {s.connectionType==="USB"&&<><TextField label="Porta USB no Windows" value={s.usbPort} onChange={v=>patch({usbPort:v})}/><TextField label="Fila do driver" value={s.windowsQueue} onChange={v=>patch({windowsQueue:v})}/><Num label="Comprimento do cabo USB (m)" min={0.1} max={5} step={0.1} value={s.usbCableLengthM} onChange={v=>patch({usbCableLengthM:v})}/></>}
       {s.connectionType==="RS-232"&&<>
        <TextField label="Porta COM" value={s.serialPort} onChange={v=>patch({serialPort:v})}/>
        <Choice label="Baud rate" value={s.serialBaud} options={ZT230.serialBaudRates.map(v=>[v,String(v)] as const)} onChange={v=>patch({serialBaud:Number(v)})}/>
        <Choice label="Bits de dados" value={s.serialDataBits} options={[[7,"7"],[8,"8"]]} onChange={v=>patch({serialDataBits:Number(v) as 7|8})}/>
        <Choice label="Bits de parada" value={s.serialStopBits} options={[[1,"1"],[2,"2"]]} onChange={v=>patch({serialStopBits:Number(v) as 1|2})}/>
        <Choice label="Paridade" value={s.serialParity} options={[["none","Nenhuma"],["even","Par"],["odd","Ímpar"]]} onChange={v=>patch({serialParity:v as PrinterSettings["serialParity"]})}/>
        <Choice label="Controle de fluxo" value={s.serialHandshake} options={[["XON/XOFF","XON/XOFF"],["RTS/CTS","RTS/CTS"],["DSR/DTR","DSR/DTR"]]} onChange={v=>patch({serialHandshake:v as PrinterSettings["serialHandshake"]})}/>
        <Num label="Cabo serial (m)" value={s.serialCableLengthM} min={0.1} max={15.24} step={0.1} onChange={v=>patch({serialCableLengthM:v})}/>
        <p className="text-xs leading-relaxed text-muted-foreground">Use cabo null-modem compatível e os mesmos parâmetros no PC e impressora. Não abrimos a COM nesta versão.</p>
       </>}
       {network&&<><Choice label="Protocolo de IP (referência)" value={s.networkProtocol} options={[["dhcp","DHCP"],["static","IP fixo"]]} onChange={v=>patch({networkProtocol:v as PrinterSettings["networkProtocol"]})}/><TextField label="Endereço IPv4 da impressora" value={s.ethernetAddress} onChange={v=>patch({ethernetAddress:v})} hint="Consulte a etiqueta de configuração; não há varredura de rede."/></>}
       {s.connectionType==="Paralela"&&<TextField label="Porta paralela" value={s.parallelPort} onChange={v=>patch({parallelPort:v})}/>}
      </div>
      {optional&&<div className="mt-4"><Toggle label="Confirmo que esta interface opcional está instalada" checked={s.connectionOptionConfirmed} onChange={v=>patch({connectionOptionConfirmed:v})}/></div>}
      <div className="mt-5 flex flex-wrap items-center gap-3"><Button className="glass-button" onClick={()=>void detect()} disabled={detecting}><ScanLine/>{detecting?"Verificando…":"Verificar comunicação"}</Button><span className={connected?"pill pill-mint":"pill pill-amber"}>{connected?<Check className="h-3 w-3"/>:<WifiOff className="h-3 w-3"/>}{connected?"ZT230 USB detectada":"Sem conexão verificada"}</span></div><p className="mt-3 text-xs text-muted-foreground">{detectMessage}</p>
      <div className="mt-4"><a href={ZT230_SOURCES.support} target="_blank" rel="noreferrer" className="text-xs font-bold text-cyan hover:underline">Driver oficial e Zebra Setup Utilities</a><p className="mt-1 text-[11px] text-muted-foreground">Instale o driver compatível antes de ligar a USB; A ponte local consulta a fila USB do Windows.</p></div>
    </Card>
    <Card icon={<Package className="h-5 w-5"/>} title="Mídia, rolo e geometria" eyebrow="02 • DIMENSÕES">
     <div className="mb-4 grid grid-cols-2 gap-2">{([203,300] as Dpi[]).map(dpi=><button key={dpi} type="button" aria-pressed={s.dpi===dpi} onClick={()=>patch({dpi})} className={`rounded-[14px] border p-3 text-left ${s.dpi===dpi?"border-cyan/50 bg-cyan/10":"border-glass-border bg-glass/30"}`}><strong className="block text-base">{dpi} DPI</strong><span className="text-[10px] text-muted-foreground">{dpi===203?"8 dots/mm":"12 dots/mm (opcional)"}</span></button>)}</div>
     <Notice>Escolha o DPI do cabeçote físico. O aplicativo não consegue transformar um cabeçote de 203 em 300 DPI.</Notice>
     <div className="mt-4 grid gap-4 sm:grid-cols-2">
      <Num label="Largura imprimível da etiqueta (mm)" value={s.mediaWidthMm} min={19} max={104} step={0.1} onChange={v=>patch({mediaWidthMm:v})} hint={`Limite: 19–104 mm; ${mmToDots(s.mediaWidthMm,s.dpi)} dots`}/>
      <Num label="Largura total da mídia (mm)" value={s.stockWidthMm} min={19} max={114} step={0.1} onChange={v=>patch({stockWidthMm:v})} hint="Inclua o liner, se houver; até 114 mm."/>
      <Num label="Comprimento da etiqueta (mm)" value={s.mediaHeightMm} min={minLength} max={991} step={0.1} onChange={v=>patch({mediaHeightMm:v})} hint={`Mínimo do modo: ${minLength} mm; máximo do perfil: 991 mm`}/>
      <Num label="Espessura total (mm)" value={s.mediaThicknessMm} min={0.076} max={0.25} step={0.001} onChange={v=>patch({mediaThicknessMm:v})} hint="0,076–0,250 mm, incluindo liner."/>
      <Choice label="Tipo de mídia" value={s.mediaType} options={[["gap","Espaço/Ranhura (fixo)"]]} onChange={v=>changeMedia(v as PrinterSettings["mediaType"])}/>
      {s.mediaType==="gap"&&<Num label="Intervalo entre etiquetas (mm)" value={s.gapMm} min={2} max={4} step={0.1} onChange={v=>patch({gapMm:v})} hint="Mínimo 2; preferido 3; máximo 4 mm."/>}
      <Choice label="Alimentação de mídia" value={s.mediaSupply} options={[["roll","Rolo interno"],["fanfold","Mídia sanfonada externa"]]} onChange={v=>patch({mediaSupply:v as PrinterSettings["mediaSupply"]})}/>
      {s.mediaSupply==="roll"&&<><Choice label="Núcleo interno do rolo" value={s.rollCoreMm} options={[[25,"25 mm (1 polegada)"],[76,"76 mm (3 polegadas)"]]} onChange={v=>patch({rollCoreMm:Number(v) as 25|76})}/><Num label="Diâmetro externo do rolo (mm)" value={s.rollDiameterMm} min={s.rollCoreMm} max={rollMax} step={1} onChange={v=>patch({rollDiameterMm:v})} hint={`Até ${rollMax} mm neste núcleo.`}/></>}
      <Choice label="Sensor de mídia" value={s.sensor} options={[["transmissive","Transmissivo (perfil Gap)"]]} onChange={v=>patch({sensor:v as PrinterSettings["sensor"]})}/>
     </div>
     <div className="mt-4"><Notice>{s.mediaType==="blackmark"?"Marca preta no verso, sensor reflexivo; confirme densidade/posição e calibre.":s.mediaType==="continuous"?"Mídia contínua: sem gap, comprimento informado no formato ZPL.":"Gap simples: sensor transmissivo; intervalo recomendado de 3 mm. O manual também prevê mídia com furo/entalhe, dependente de posição e calibração."}</Notice></div>
    </Card>
    <Card icon={<Gauge className="h-5 w-5"/>} title="Qualidade e posicionamento" eyebrow="03 • IMPRESSÃO">
      <div className="grid gap-4 sm:grid-cols-2">
       <Choice label="Velocidade (ips)" value={s.speedIps} options={[[6,"6 ips • 152 mm/s (fixo)"]]} onChange={v=>patch({speedIps:Number(v)})} hint="Velocidade menor tende a melhorar a qualidade."/>
       <Num disabled label="Intensidade (fixa no USB)" value={s.darkness} min={0} max={30} step={0.1} onChange={v=>patch({darkness:v})} hint="Use a menor intensidade que dê impressão legível."/>
       <Num label="Offset X de layout (mm)" value={s.offsetXmm} min={-20} max={20} step={0.5} onChange={v=>patch({offsetXmm:v})} hint="Ajuste do desenho no app, não ajuste do firmware."/>
       <Num label="Offset Y de layout (mm)" value={s.offsetYmm} min={-20} max={20} step={0.5} onChange={v=>patch({offsetYmm:v})} hint="O app impede conteúdo fora do desenho."/>
       <Num label="Margem do layout (mm)" value={s.quietZoneMm} min={0} max={10} step={0.5} onChange={v=>patch({quietZoneMm:v})} hint="Não substitui as zonas de silêncio exigidas por cada código."/>
       <Num label="Destacamento (mm)" value={s.tearOffPositionMm} min={-tearMax} max={tearMax} step={s.dpi===203?0.125:0.083333333} onChange={v=>patch({tearOffPositionMm:v})} hint={`±120 dots = ±${tearMax} mm neste DPI.`}/>
       <Choice label="Orientação do desenho" value={s.orientation} options={[[0,"0°"],[180,"180°"]]} onChange={v=>patch({orientation:Number(v) as PrinterSettings["orientation"]})} hint="90°/270° aguardam teste físico do app."/>
      </div>
      <div className="mt-4"><Notice>Velocidade, intensidade e destacamento são registros do perfil. Não são aplicados ao equipamento nem incluídos como comandos de configuração persistente no ZPL exportado.</Notice></div>
    </Card>
   </div>
   <div className="space-y-5">
    <Card icon={<PrinterIcon/>} title="Método térmico e ribbon" eyebrow="04 • CONSUMÍVEIS">
     <Choice label="Método de impressão" value={s.method} options={[["direct","Térmica direta (sem ribbon)"],["transfer","Transferência térmica (com ribbon)"]]} onChange={v=>patch({method:v as PrinterSettings["method"]})}/>
     <p className="my-3 text-xs leading-relaxed text-muted-foreground">{s.method==="direct"?"Use etiqueta termossensível, sem fita. O teste de risco do manual ajuda a identificar a mídia.":"A versão equipada com transferência precisa de ribbon correto, cobrindo a largura total da mídia."}</p>
     {s.method==="transfer"&&<><Toggle label="Unidade de ribbon instalada" checked={s.transferConfirmed} onChange={v=>patch({transferConfirmed:v})}/><div className="mt-4 grid gap-4 sm:grid-cols-2"><Num label="Largura do ribbon (mm)" min={19} max={110} value={s.ribbonWidthMm} step={0.1} onChange={v=>patch({ribbonWidthMm:v})} hint="Máx. 110 mm; deve cobrir o liner."/><Num label="Comprimento da fita (m)" min={1} max={450} value={s.ribbonLengthM} onChange={v=>patch({ribbonLengthM:v})} hint="Máx. 450 m na ZT230; núcleo de 25 mm."/></div>{s.ribbonWidthMm<=51&&<div className="mt-3"><Toggle label="Ribbon estreito confirmado em teste específico" detail="O manual recomenda acima de 51 mm; abaixo disso só após ensaio compatível." checked={s.narrowRibbonConfirmed} onChange={v=>patch({narrowRibbonConfirmed:v})}/></div>}</>}
     <div className="glass-inset mt-4 p-3 text-xs text-muted-foreground"><strong className="text-foreground">Capacidade da ZT230:</strong> ribbon até 450 m, largura até 110 mm, núcleo 25 mm. Consulte a mídia e fabricante da fita.</div>
    </Card>
    <Card icon={<Scissors className="h-5 w-5"/>} title="Saída da etiqueta e acessórios" eyebrow="05 • OPÇÕES FÍSICAS">
      <Choice label="Modo de saída" value={s.mode} options={[["tear-off","Rasgar / Tear-off (fixo)"]]} onChange={v=>patch({mode:v as PrinterSettings["mode"]})}/>
      <div className="mt-4 grid gap-3 grid-cols-2">{[["Tear-off","17,8 mm"],["Peel-off","12,7 mm"],["Liner take-up","20,3 mm"],["Cutter","25,4 mm"]].map(([a,b])=><div key={a} className="glass-inset p-3"><p className="text-[10px] text-muted-foreground">{a} mín.</p><strong className="text-sm">{b}</strong></div>)}</div>
      <div className="mt-4 space-y-3"><Toggle label="Descascador (peel) instalado" checked={s.peelConfirmed} onChange={v=>patch({peelConfirmed:v})}/><Toggle label="Recolhedor de liner instalado" checked={s.linerTakeupConfirmed} onChange={v=>patch({linerTakeupConfirmed:v})}/><Toggle label="Guilhotina (cutter) instalada" checked={s.cutterConfirmed} onChange={v=>patch({cutterConfirmed:v})}/></div>
      <p className="mt-4 text-xs text-muted-foreground">O modo altera a altura mínima. Não selecione opções não instaladas. Não use o cortador para cortar através do adesivo da etiqueta.</p>
    </Card>
    <Card icon={<Settings2 className="h-5 w-5"/>} title="Calibração e comportamento" eyebrow="06 • FERRAMENTAS">
      <div className="grid gap-4 sm:grid-cols-2"><Choice label="Ação ao ligar" value={s.powerUpAction} options={actions} onChange={v=>patch({powerUpAction:v as CalibrationAction})}/><Choice label="Ação ao fechar o cabeçote" value={s.headCloseAction} options={actions} onChange={v=>patch({headCloseAction:v as CalibrationAction})}/></div>
      {s.mediaType!=="continuous"&&<div className="mt-4"><div className="glass-inset p-4"><p className="text-xs text-muted-foreground">Comprimento máximo recomendado para calibrar</p><strong className="mt-1 block text-xl text-cyan">{Number.isFinite(calibration)?calibration.toFixed(1):"—"} mm</strong><p className="mt-1 text-[11px] text-muted-foreground">Comprimento da etiqueta + gap + 25,4 mm (margem do manual). Capacidade nominal do motor: {maxLength} mm.</p></div><div className="mt-3"><Toggle label="Usar cálculo recomendado localmente" checked={s.calibrationMaxMm===null} onChange={v=>patch({calibrationMaxMm:v?null:calibration})}/>{s.calibrationMaxMm!==null&&<div className="mt-3"><Num label="Limite máximo de calibração (mm)" value={s.calibrationMaxMm} min={calibration} max={maxLength} step={0.1} onChange={v=>patch({calibrationMaxMm:v})}/></div>}</div></div>}
      <div className="mt-4"><Toggle label="Reimpressão pela tecla do painel" detail="Referência do menu da Zebra; recomendamos desativada para evitar duplicatas." checked={s.printerReprintEnabled} onChange={v=>patch({printerReprintEnabled:v})}/></div>
      <div className="mt-4"><Notice>A calibração real deve ser feita no menu SENSORS / MEDIA-RIBBON CAL ou no Zebra Setup Utilities após carregar a mídia. Não enviamos comandos de calibração, reset ou firmware.</Notice></div>
    </Card>
    <Card icon={<CircleHelp className="h-5 w-5"/>} title="Referências e cuidados" eyebrow="07 • DOCUMENTAÇÃO ZEBRA">
      <div className="space-y-2 text-xs leading-relaxed text-muted-foreground"><p><strong className="text-foreground">Ambiente:</strong> transferência 5–40°C, direta 0–40°C; 20–85% de umidade sem condensação.</p><p><strong className="text-foreground">Fonte:</strong> 100–240 V CA. Não há controle de energia no navegador.</p><p><strong className="text-foreground">Validação:</strong> primeiro, imprima uma amostra de teste e confira o tamanho e a leitura dos códigos. Limpe o cabeçote conforme o manual.</p></div>
      <div className="mt-4 grid gap-2">{[["Ficha técnica ZT200 / ZT230",ZT230_SOURCES.specs],["Manual oficial em português (PDF)",ZT230_SOURCES.manual],["Especificações de mídia",ZT230_SOURCES.media],["Especificações de ribbon",ZT230_SOURCES.ribbon],["Configuração de portas",ZT230_SOURCES.ports],["Driver, firmware e guias ZT230",ZT230_SOURCES.support],["Zebra Browser Print",ZT230_SOURCES.browserPrint]].map(([label,href])=><a key={href} href={href} target="_blank" rel="noreferrer" className="rounded-[10px] border border-glass-border bg-glass/30 px-3 py-2 text-xs font-semibold text-cyan hover:underline">{label} ↗</a>)}</div>
    </Card>
   </div>
  </div>
  <section className="glass-card mt-5 p-5 sm:p-6" aria-live="polite">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><div className="eyebrow mb-2">VALIDAÇÃO DO PERFIL</div><h2 className="text-lg font-extrabold">{result.errors.length?"Corrija os parâmetros":"Perfil dentro dos limites cadastrados"}</h2><p className="mt-1 text-xs text-muted-foreground">{dirty?"Você tem alterações não salvas.":"Perfil atual salvo localmente."} Esta validação não comprova o hardware físico.</p></div><span className={`pill ${result.errors.length?"pill-amber":"pill-mint"}`}>{result.errors.length?result.errors.length+" erro(s)":"Parâmetros válidos"}</span></div>
    {result.errors.length>0&&<ul className="mt-4 space-y-2 text-xs text-amber">{result.errors.map((e,i)=><li key={i}>• {e.message}</li>)}</ul>}
    {result.warnings.length>0&&<div className="mt-4 space-y-2">{result.warnings.map((w,i)=><Notice key={i} tone="warning">{w.message}</Notice>)}</div>}
    <div className="mt-4"><Toggle label="Marcar perfil como testado fisicamente por mim" detail="Só marque após teste real de mídia e leitura; marcação manual, não verificação automática. Qualquer ajuste desmarca." checked={s.mediaTested} onChange={v=>patch({mediaTested:v})}/></div>
    <div className="mt-4 flex flex-wrap gap-2"><Button type="button" className="glass-button primary-button" disabled={result.errors.length>0} onClick={save}><Save/>Salvar perfil local</Button>{dirty&&<Button type="button" variant="outline" className="glass-button" onClick={()=>setDraft(settings)}>Descartar alterações</Button>}</div>
  </section>
  <Dialog open={restoreOpen} onOpenChange={setRestoreOpen}><DialogContent className="glass-card border-glass-border bg-popover text-popover-foreground"><DialogHeader><DialogTitle>Restaurar preferências locais?</DialogTitle><DialogDescription>Redefine apenas o perfil deste navegador. Não restaura, reinicia ou calibra a Zebra.</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" className="glass-button" onClick={()=>setRestoreOpen(false)}>Cancelar</Button><Button className="glass-button primary-button" onClick={()=>{onReset();setRestoreOpen(false);toast.success("Preferências locais restauradas.");}}><Check/>Restaurar perfil local</Button></DialogFooter></DialogContent></Dialog>
 </section>;
}
function PrinterIcon(){return <Usb className="h-5 w-5"/>;}
