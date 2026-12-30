import {useState} from "react";
import {Search,Star,Printer} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import type {LabelTemplate,PrinterSettings} from "@/lib/print-studio/types";
import {TemplateCard} from "./template-card";
import {EmptyState,Notice,SectionHeader} from "./ui";
export function TemplatesPanel({templates,settings,onToggleFavorite,onSelect}:{templates:LabelTemplate[];settings:PrinterSettings;onToggleFavorite:(id:string)=>void;onUpsert:(t:LabelTemplate)=>void;onDuplicate:(t:LabelTemplate)=>LabelTemplate;onDelete:(id:string)=>void;onSelect:(id:string)=>void}){
 const [search,setSearch]=useState(""),[roll,setRoll]=useState("Todos"),[favorites,setFavorites]=useState(false);
 const filtered=templates.filter(t=>t.imported&&(!favorites||t.favorite)&&(roll==="Todos"||t.imported.roll===roll)&&`${t.name} ${t.code}`.toLowerCase().includes(search.toLowerCase()));
 return <section><SectionHeader eyebrow="CATÁLOGO LOCAL • CATALOGO" title="Modelos de etiqueta" description={`${templates.length} modelos importados. Apenas formatos existentes no CATALOGO estão disponíveis; os exemplos antigos foram retirados da seleção.`}/>
  <div className="mb-5"><Notice>O tamanho do formato vem de ^PW e ^LL no ZPL original (8 dots/mm). Rolo P ou G é a classificação do portal, não medição física. As prévias são aproximadas; modelos que exigem confirmação permanecem visíveis, mas bloqueados para exportação.</Notice></div>
  <div className="glass-card mb-5 flex flex-wrap gap-3 p-3">
   <div className="relative min-w-[220px] flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/><Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar nome ou código" className="field-control pl-9"/></div>
   {["Todos","P","G"].map(r=><Button key={r} variant="outline" className={`glass-button ${r===roll?"text-cyan":""}`} onClick={()=>setRoll(r)}>{r==="Todos"?"Todos":`Rolo ${r}`}</Button>)}
   <Button variant="outline" className={`glass-button ${favorites?"text-amber":""}`} onClick={()=>setFavorites(v=>!v)}><Star/>Favoritos</Button>
  </div><p className="mb-3 text-xs text-muted-foreground">{filtered.length} modelo(s)</p>
  {filtered.length?<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{filtered.map(template=><TemplateCard key={template.id} template={template} settings={settings} onSelect={()=>onSelect(template.id)} onToggleFavorite={()=>onToggleFavorite(template.id)}/>)}</div>:<EmptyState icon={<Printer className="h-8 w-8"/>} title="Nenhum modelo encontrado" description="Ajuste o filtro ou aguarde o carregamento do catálogo CATALOGO."/>}
 </section>
}
