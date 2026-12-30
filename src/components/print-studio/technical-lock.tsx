import { useEffect, useState } from "react";
import { LockKeyhole, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter } from "@/components/ui/dialog";

export async function technicalStatus():Promise<{configured:boolean;authenticated:boolean}>{
  const r=await fetch("/api/technical/status",{cache:"no-store",signal:AbortSignal.timeout(5000)});
  if(!r.ok)throw Error("Não foi possível consultar a proteção.");
  const data=await r.json();
  if(typeof data.configured!=="boolean"||typeof data.authenticated!=="boolean")throw Error("Proteção indisponível.");
  return data;
}
async function technicalRequest(action:"login"|"setup"|"logout",body:Record<string,string>){
  const status=await fetch("/api/printer/status",{cache:"no-store",signal:AbortSignal.timeout(18000)});
  if(!status.ok)throw Error("Não foi possível acessar o painel local.");
  const token=(await status.json()).token;
  if(typeof token!=="string")throw Error("Proteção indisponível.");
  const res=await fetch("/api/technical/"+action,{method:"POST",headers:{"Content-Type":"application/json","X-TKM-Token":token},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
  const result=await res.json();
  if(!res.ok)throw Error(result.message??"Não foi possível confirmar o acesso.");
  return result;
}
export async function technicalLogout(){try{await technicalRequest("logout",{});}catch{/* Fail closed in UI; session has a server expiry. */}}
export function TechnicalLock({open,onClose,onUnlock}:{open:boolean;onClose:()=>void;onUnlock:()=>void}){
  const [configured,setConfigured]=useState<boolean|null>(null);
  const [password,setPassword]=useState("");
  const [confirm,setConfirm]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    if(!open)return;
    setConfigured(null);setPassword("");setConfirm("");setError("");let active=true;
    void technicalStatus().then(s=>{if(active)setConfigured(s.configured);}).catch(e=>{if(active)setError(e instanceof Error?e.message:"Proteção indisponível.");});
    return()=>{active=false;};
  },[open]);
  const submit=async(e:React.FormEvent)=>{
    e.preventDefault();if(busy||configured===null)return;
    if(!password||(configured===false&&(password.length<8||password!==confirm))){setError("Use pelo menos 8 caracteres e confirme a senha.");return;}
    setBusy(true);setError("");
    try{
      const r=await technicalRequest(configured?"login":"setup",configured?{password}:{password,confirm});
      if(r.authenticated!==true)throw Error("Acesso não confirmado.");
      setPassword("");setConfirm("");onUnlock();
    }catch(e){setError(e instanceof Error?e.message:"Falha ao validar a senha.");setPassword("");setConfirm("");}
    finally{setBusy(false);}
  };
  return <Dialog open={open} onOpenChange={v=>{if(!v&&!busy)onClose();}}>
    <DialogContent className="glass-card border-glass-border bg-popover text-popover-foreground sm:rounded-2xl">
      <DialogHeader><div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan/10 text-cyan"><LockKeyhole className="h-7 w-7"/></div><DialogTitle>{configured===false?"Criar senha do Modo Técnico":"Acesso ao Modo Técnico"}</DialogTitle><DialogDescription>{configured===false?"Defina uma senha exclusiva para o TI. O operador continuará imprimindo sem senha.":"Informe a senha para abrir as configurações avançadas."}</DialogDescription></DialogHeader>
      <form onSubmit={submit} className="space-y-4">
        {configured!==null?<><div><label className="field-label" htmlFor="technical-password">Senha</label><Input id="technical-password" type="password" autoComplete={configured?"current-password":"new-password"} className="field-control h-12" value={password} maxLength={128} onChange={e=>setPassword(e.target.value)} required minLength={configured?1:8} disabled={busy}/></div>{!configured&&<div><label className="field-label" htmlFor="technical-confirm">Confirmar senha</label><Input id="technical-confirm" type="password" autoComplete="new-password" className="field-control h-12" value={confirm} maxLength={128} minLength={8} required onChange={e=>setConfirm(e.target.value)} disabled={busy}/><p className="mt-2 text-xs text-muted-foreground">Mínimo de 8 caracteres. Guarde-a em local seguro.</p></div>}</>:<p className="text-sm text-muted-foreground">Consultando a proteção…</p>}
        {error&&<p role="alert" className="rounded-lg bg-amber/10 p-3 text-sm font-bold text-amber">{error}</p>}
        <DialogFooter><Button variant="outline" type="button" disabled={busy} onClick={onClose}>Voltar</Button><Button type="submit" className="primary-button min-h-12" disabled={busy||configured===null||!password||(configured===false&&(password.length<8||password!==confirm))}><ShieldCheck/>{busy?"Validando…":configured===false?"Criar senha e entrar":"Entrar"}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
