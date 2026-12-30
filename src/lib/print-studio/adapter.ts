export interface PrinterStatus {
  connected: boolean;
  source: "simulated" | "browser-print" | "local-bridge";
  message: string;
}

export interface PrinterAdapter {
  detect(): Promise<PrinterStatus>;
  status(): Promise<PrinterStatus>;
  send(zpl: string): Promise<PrinterStatus>;
}

export class SimulatedPrinterAdapter implements PrinterAdapter {
  async detect(): Promise<PrinterStatus> {
    return { connected: false, source: "simulated", message: "Modo simulado: nenhum dispositivo foi lido." };
  }
  async status(): Promise<PrinterStatus> {
    return { connected: false, source: "simulated", message: "Simulação local sem conexão física." };
  }
  async send(_zpl: string): Promise<PrinterStatus> {
    return { connected: false, source: "simulated", message: "ZPL processado apenas na fila simulada." };
  }
}

export interface LocalStatus extends PrinterStatus {ready?: boolean; queue?: string; port?: string; dpi?: number; token?: string; pending?: number}
export async function localPrinterStatus(): Promise<LocalStatus> {
  try {
    const res = await fetch("/api/printer/status", {cache:"no-store", signal:AbortSignal.timeout(18000)});
    if (!res.ok) throw Error("Ponte indisponível");
    const value=await res.json();
    return {...value,source:"local-bridge"};
  } catch { return {connected:false,ready:false,source:"local-bridge",message:"Ponte USB local indisponível."}; }
}
export async function printLocalLabel(modelId:string, values:Record<string,string>, quantity:number, requestId:string, cutterConfirmed=false) {
  const status=await localPrinterStatus();
  if (!status.connected || !status.token) throw Error(status.message);
  const res=await fetch(modelId==="9001"?"/api/technical/price/print":"/api/printer/print",{method:"POST",headers:{"Content-Type":"application/json","X-TKM-Token":status.token},body:JSON.stringify({modelId,values,quantity,requestId,confirmed:true,cutterConfirmed})});
  const result=await res.json();
  if (!res.ok || !result.accepted) throw Object.assign(Error(result.message??"Envio incerto: confira a fila antes de repetir."),{notSent:result.notSent===true});
  return result as {jobId:number;bytes:number;accepted:boolean;message:string};
}
export class ZebraBrowserPrintAdapter implements PrinterAdapter {
  async detect(): Promise<LocalStatus> { return localPrinterStatus(); }
  async status(): Promise<LocalStatus> { return this.detect(); }
  async send(_zpl:string): Promise<PrinterStatus> { throw Error("Use o fluxo de modelo validado e confirmação de mídia."); }
}

export interface LocalReceipt { id:string; modelId?:string; modelName?:string; quantity?:number; at?:string; jobId?:number; bytes?:number; accepted?:boolean; message:string }
export async function localPrinterHistory(): Promise<LocalReceipt[]> {
  const res=await fetch("/api/printer/history",{cache:"no-store",signal:AbortSignal.timeout(10000)});
  if(!res.ok)throw Error("Histórico indisponível");
  const data=await res.json();
  if(!Array.isArray(data.jobs))throw Error("Histórico inválido");
  return data.jobs;
}

export async function cancelLocalQueue(roll?:"P"|"G"): Promise<{cleared:boolean;message:string;cancellationRequested?:boolean}> {
  const status=await localPrinterStatus();
  if(!status.connected||!status.token)throw Error(status.message);
  const res=await fetch("/api/printer/cancel",{method:"POST",headers:{"Content-Type":"application/json","X-TKM-Token":status.token},body:JSON.stringify({confirmCancelAll:true,...(roll?{roll}:{})})});
  const data=await res.json();
  return {cleared:data.cleared===true,cancellationRequested:data.cancellationRequested===true,message:data.message??"Confira o visor e a fila antes de repetir."};
}

export async function prepareLocalProfile(modelId:string,cutterConfirmed:boolean) {
  const status=await localPrinterStatus();
  if(!status.connected||!status.token)throw Error(status.message);
  const res=await fetch(modelId==="9001"?"/api/technical/price/prepare":"/api/printer/prepare",{method:"POST",headers:{"Content-Type":"application/json","X-TKM-Token":status.token},body:JSON.stringify({modelId,mediaConfirmed:true,cutterConfirmed})});
  const data=await res.json();
  if(!res.ok||!data.prepared)throw Error(data.message??"Perfil não confirmado.");
  return data as {prepared:boolean;paused:boolean;message:string};
}
