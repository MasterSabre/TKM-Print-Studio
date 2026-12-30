import {useEffect,useMemo,useState,useRef} from "react";
import type {LabelTemplate,PrintValues} from "@/lib/print-studio/types";
import {printableTokens,zplTokens} from "@/lib/print-studio/imported-catalog";
import {BarcodeGraphic} from "./barcode";
import "./imported-font.css";

type Item={kind:"text"|"box"|"graphic"|"barcode"|"missing";x:number;y:number;w:number;h:number;value:string;font:number;fontWidth:number;baseline:boolean;rotation:number;stroke:number;reverse:boolean;align:string;blockWidth:number;lines:number;spacing:number;justify:number;rounding?:number;barcodeType?:"ean13"|"code128"|"datamatrix"};
const num=(v:string|undefined,fallback:number)=>{const n=Number(v);return v!==undefined&&v!==""&&Number.isFinite(n)?n:fallback};
// Zebra ^GB uses border thickness as the minimum/default extent of each dimension.
// In particular a zero width or height is a line of full thickness, not invisible.
export function graphicBoxGeometry(w:number,h:number,stroke:number,rounding=0) {
 const t=Math.max(1,stroke),width=Math.max(t,w),height=Math.max(t,h);
 return {w:width,h:height,stroke:t,rounding:Math.max(0,Math.min(8,rounding)),solid:t*2>=Math.min(width,height)};
}
const cp850 = "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´\xad±‗¾¶§÷¸°¨·¹³²■\xa0";
function decodeText(text:string,indicator:string|null){
 if(!indicator)return text;
 const esc=indicator.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
 return text.replace(new RegExp(esc+"([0-9A-Fa-f]{2})","g"),(_,h)=>{const n=parseInt(h,16);return n<128?String.fromCharCode(n):cp850[n-128]??"�";});
}
// Zebra Font 0 is CG Triumvirate Bold Condensed, in printer firmware.
 // Roboto Condensed ExtraBold is a bundled OFL substitute, calibrated against 001.2's
 // original rendered label (headline and form body). Keep the ZPL sizes unchanged.
 export const FONT0_PREVIEW={family:"TKM Label Condensed",weight:800,widthRatio:0.98} as const;
 const FALLBACK_FONT={family:"Arial",weight:700,widthRatio:0.79} as const;
 type PreviewFont=typeof FONT0_PREVIEW|typeof FALLBACK_FONT;
 let fontAvailable=false, fontPending:Promise<boolean>|undefined;
 function loadPreviewFont(){
  if(fontAvailable)return Promise.resolve(true);
  if(!fontPending)fontPending=typeof document!=="undefined"&&document.fonts?document.fonts.load('800 20px "TKM Label Condensed"').then(f=>{fontAvailable=f.length>0;return fontAvailable;}).catch(()=>false):Promise.resolve(false);
  return fontPending;
 }
 export function font0PreviewWidth(measured:number,heightDots:number,widthDots:number,ratio:number=FONT0_PREVIEW.widthRatio){
  return measured*widthDots/Math.max(1,heightDots)*ratio;
 }
let measureContext:CanvasRenderingContext2D|null|undefined;
function measureText(text:string,font:number,width:number,spec:PreviewFont){
 if(measureContext===undefined){try{measureContext=document.createElement("canvas").getContext("2d");}catch{measureContext=null;}}
 if(!measureContext)return text.length*width*.54*spec.widthRatio;
 measureContext.font=spec.weight+" "+font+"px \""+spec.family+"\"";
 return font0PreviewWidth(measureContext.measureText(text).width,font,width,spec.widthRatio);
}
export function normalizedGraphicData(data:string){
 const compact=data.replace(/\s+/g,"");
 const z=compact.match(/^:(Z64|B64):([A-Za-z0-9+/=]+):([0-9A-Fa-f]{4})$/);
 return z?{encoding:z[1]!,payload:z[2]!}:null;
}
// Zebra ASCII graphic compression: repeat counts, fill to end of row, and previous-row replay.
export function decodeAsciiGraphic(data:string,total:number,row:number):Uint8Array{
 if(!Number.isInteger(total)||!Number.isInteger(row)||total<1||total>1600000||row<1||total%row)throw Error("invalid geometry");
 const target=total*2, rowN=row*2, out:string[]=[];
 let current="",count=0,digits=0;
 const append=(str:string)=>{if(str.length+current.length>rowN)throw Error("row overflow");current+=str;if(current.length===rowN){out.push(current);digits+=rowN;current="";if(digits>target)throw Error("image overflow");}};
 for(const ch of data.replace(/\s+/g,"")){
  if(/[G-Y]/.test(ch)){count+=ch.charCodeAt(0)-70;continue;}
  if(/[g-z]/.test(ch)){count+=(ch.charCodeAt(0)-102)*20;continue;}
  if(ch===","||ch==="!"){if(count)throw Error("bad count");append((ch===","?"0":"F").repeat(rowN-current.length));continue;}
  if(ch===":"){if(count||current||!out.length)throw Error("bad row repeat");append(out[out.length-1]!);continue;}
  if(!/^[0-9A-Fa-f]$/.test(ch))throw Error("invalid hex");
  const n=count||1;count=0;
  if(n>target-digits-current.length)throw Error("image overflow");
  // Uncompressed hexadecimal may have no row separators.
  let remain=n;while(remain){const size=Math.min(remain,rowN-current.length);append(ch.repeat(size));remain-=size;}
 }
 if(count||current||digits!==target)throw Error("wrong length");
 return Uint8Array.from(out.join("").match(/../g)??[],h=>parseInt(h,16));
}
function rowSegments(text:string,i:Item,spec:PreviewFont){
 return (text.match(/_+|[^_]+/g)??[]).map(value=>({value,underline:value[0]==="_",width:value[0]==="_"?value.length*i.fontWidth*.5:measureText(value,i.font,i.fontWidth,spec)}));
}
function rowWidth(text:string,i:Item,spec:PreviewFont){return rowSegments(text,i,spec).reduce((n,r)=>n+r.width,0);}
function textRows(i:Item,spec:PreviewFont){
 const logical=i.value.replace(/\\&/g,"\n").replace(/\\-/g,"").split("\n");
 if(i.lines===1||!i.blockWidth)return [logical.join(" ")];
 const rows:string[]=[];
 for(const line of logical){let row="";
  for(const word of line.split(/ +/)){
   const next=row?row+" "+word:word;
   if(row&&rowWidth(next,i,spec)>i.blockWidth){rows.push(row);row=word;}else row=next;
  }
  rows.push(row);
 }
 if(rows.length>i.lines) return [...rows.slice(0,i.lines-1),rows.slice(i.lines-1).join(" ")];
 return rows;
}
function layout(t:LabelTemplate,values:PrintValues){
 const g=t.imported;if(!g)return{items:[] as Item[],height:480,width:832};
 let tokens;try{tokens=printableTokens(g.raw)}catch{return{items:[] as Item[],height:g.heightDots??480,width:g.widthDots}};
 const stored=new Map<string,{args:string;width:number;height:number}>();
 for(const {code,args} of zplTokens(g.raw)){
  if(code!=="~DG")continue;
  const a=args.split(","),name=(a[0]??"").toUpperCase(),total=num(a[1],0),row=num(a[2],0);
  if(name&&total>0&&total<=1600000&&row>0&&row<=300&&total%row===0)stored.set(name,{args:["A",total,total,row,...a.slice(3)].join(","),width:row*8,height:total/row});
 }
 const items:Item[]=[];let x=0,y=0,homeX=0,homeY=0,shiftX=0,shiftY=0,font=28,fontWidth=22,rotation=0,baseline=false,reverse=false,blockWidth=0,lines=1,align="L",hex:string|null=null,barcode=false,barcodeType:"ean13"|"code128"|"datamatrix"="code128",barH=50,barW=2,hasPos=false,globalReverse=false,spacing=0,justify=0;
 const make=(kind:Item["kind"],value:string,w:number,h:number,stroke=0)=>({kind,value,x:x+homeX-shiftX,y:y+homeY+shiftY,w,h,font,fontWidth,rotation,baseline,stroke,reverse:reverse||globalReverse,align,blockWidth,lines,spacing,justify});
 for(const {code,args} of tokens){
  const a=args.split(",");
  if(code==="^LH"){homeX=num(a[0],0);homeY=num(a[1],0);}
  if(code==="^LS")shiftX=num(a[0],0);if(code==="^LT")shiftY=num(a[0],0);
  if(code==="^FO"||code==="^FT"){x=num(a[0],x);y=num(a[1],y);hasPos=true;baseline=code==="^FT";barcode=false;blockWidth=0;lines=1;align="L";spacing=0;justify=num(a[2],0);reverse=false;}
  if(code==="^A0"){const orient=a[0]?.[0];rotation=orient==="R"?90:orient==="I"?180:orient==="B"?270:0;font=Math.max(1,num(a[1],font));fontWidth=Math.max(1,num(a[2],font));}
  if(code==="^FB"){blockWidth=Math.max(0,num(a[0],0));lines=Math.max(1,Math.min(10,num(a[1],1)));align=a[3]??"L";spacing=num(a[2],0);}
  if(code==="^FR")reverse=true;
  if(code==="^LR")globalReverse=args==="Y";
  if(code==="^FH")hex=args[0]||"_";
  if(code==="^GB"){const b=graphicBoxGeometry(num(a[0],0),num(a[1],0),num(a[2],1),num(a[4],0));items.push({...make("box",a[3]??"B",b.w,b.h,b.stroke),rounding:b.rounding});}
  if(code==="^GF"){const bytes=num(a[2],0),row=num(a[3],0);if(row>0&&bytes>0&&bytes<1_600_000)items.push(make("graphic",args,row*8,Math.ceil(bytes/row)));}
  if(code==="^XG"){const img=stored.get((a[0]??"").toUpperCase());if(img)items.push(make("graphic",img.args,img.width*Math.max(1,num(a[1],1)),img.height*Math.max(1,num(a[2],1))));else items.push(make("missing","Imagem externa armazenada na impressora",120,80));}
  if(code==="^BY"){barW=num(a[0],2);barH=num(a[2],50);}
  if(code==="^BC"||code==="^BE"||code==="^BX"){barcode=true;barcodeType=code==="^BE"?"ean13":code==="^BX"?"datamatrix":"code128";barH=code==="^BX"?66:Math.max(15,num(a[1],barH));}
  if((code==="^FD"||code==="^SN")&&hasPos){
   let text=decodeText(code==="^SN"?(a[0]??""):args,hex);
   for(const k of g.placeholders){if(["kvelocidadek","ktonalidadek","kqtdk"].includes(k))continue;text=text.replaceAll(k,values[k]||"");}
   if(text)items.push({...make(barcode?"barcode":"text",text,barcode?Math.min(g.widthDots-x,barcodeType==="datamatrix"?66:barcodeType==="ean13"?115*barW:(text.length+4)*11*barW):Math.max(1,blockWidth||text.length*fontWidth*.63),barcode?(barcodeType==="ean13"?barH+24:barH):font*lines),barcodeType});
  }
  if(code==="^FS"){barcode=false;reverse=false;blockWidth=0;lines=1;hex=null;spacing=0;}
 }
 // If LL not declared, this is only a visual bounding estimate, not a verified measurement.
 const inferred=Math.max(160,...items.map(i=>i.y+(i.baseline?0:i.h)+20));
 return {items,height:g.heightDots??Math.min(7928,inferred),width:g.widthDots};
}
function Graphic({item}: {item:Item}){
 const [src,setSrc]=useState<string|null>(null);
 useEffect(()=>{let active=true;async function run(){try{
  const a=item.value.split(",");const total=Number(a[2]),row=Number(a[3]);if(!Number.isInteger(total)||!Number.isInteger(row)||total<1||total>1600000||row<1||row>300)throw Error("invalid");
  const data=a.slice(4).join(",").trim();let bytes:Uint8Array;
  const z=normalizedGraphicData(data);
  if(z?.encoding==="B64")bytes=Uint8Array.from(atob(z.payload),c=>c.charCodeAt(0));
  else if(z?.encoding==="Z64"){const compressed=Uint8Array.from(atob(z.payload),c=>c.charCodeAt(0));const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate"));const reader=stream.getReader();const parts:Uint8Array[]=[];let size=0;while(true){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>total){await reader.cancel();throw Error("too large");}parts.push(r.value);}bytes=new Uint8Array(size);let pos=0;for(const part of parts){bytes.set(part,pos);pos+=part.length;}}
  else bytes=decodeAsciiGraphic(data,total,row);
  const rows=Math.ceil(total/row),width=row*8;if(rows<1||rows>5000||bytes.length!==total)throw Error("invalid geometry");
  const canvas=document.createElement("canvas");canvas.width=width;canvas.height=rows;const ctx=canvas.getContext("2d");if(!ctx)throw Error("canvas");
  const img=ctx.createImageData(width,rows);for(let i=0;i<width*rows;i++){const bit=(bytes[i>>3]??0)&(128>>(i%8));img.data[i*4]=img.data[i*4+1]=img.data[i*4+2]=item.reverse?255:0;img.data[i*4+3]=bit?255:0;}
  ctx.putImageData(img,0,0);if(active)setSrc(canvas.toDataURL("image/png"));
 }catch{if(active)setSrc(null);}};void run();return()=>{active=false};},[item.value,item.reverse]);
 const x=item.x-(item.justify===1?item.w:0),y=item.y-(item.baseline?item.h:0);
 return src?<image x={x} y={y} width={item.w} height={item.h} href={src} style={item.reverse?{mixBlendMode:"difference"}:undefined}/>:<g><rect x={x} y={y} width={item.w} height={item.h} fill="none" stroke="#999" strokeDasharray="6 4"/><title>Gráfico original ainda não renderizado</title></g>;
}
function MatrixPreview({value}:{value:string}){
 const ref=useRef<HTMLCanvasElement>(null);const [error,setError]=useState(false);
 useEffect(()=>{let live=true;void import("@bwip-js/browser").then(m=>{if(live&&ref.current){m.default.toCanvas(ref.current,{bcid:"datamatrix",text:value,scale:3,paddingwidth:1,paddingheight:1});setError(false)}}).catch(()=>{if(live)setError(true)});return()=>{live=false}},[value]);
 return error?<span className="text-[9px]">Data Matrix inválido</span>:<canvas ref={ref} aria-label="Data Matrix local" style={{width:"100%",height:"100%",imageRendering:"pixelated"}}/>;
}
export function ImportedPreview({template,values,className=""}:{template:LabelTemplate;values:PrintValues;className?:string}){
 const l=useMemo(()=>layout(template,values),[template,values]);
 const [fontReady,setFontReady]=useState(fontAvailable);
 useEffect(()=>{let active=true;void loadPreviewFont().then(ok=>{if(active)setFontReady(ok)});return()=>{active=false}},[]);
 const spec=fontReady?FONT0_PREVIEW:FALLBACK_FONT;
 return <svg viewBox={`0 0 ${l.width} ${l.height}`} className={`label-paper ${className}`} style={{aspectRatio:l.width+"/"+l.height,background:"#fff",color:"#000",isolation:"isolate"}} role="img" aria-label="Prévia ZPL local; fonte 0 aproximada da Zebra" data-testid="label-preview">
  <rect width={l.width} height={l.height} fill="white"/>
  {l.items.map((i,n)=>{
   const transform=i.rotation?`rotate(${i.rotation} ${i.x} ${i.y})`:undefined;
   if(i.kind==="graphic")return <Graphic item={i} key={n}/>;
   if(i.kind==="box"){
    const b=graphicBoxGeometry(i.w,i.h,i.stroke,i.rounding??0),x=i.x-(i.justify===1?i.w:0),y=i.y-(i.baseline?i.h:0);
    const ink=i.value==="W"||i.reverse?"white":"black",style=i.reverse?{mixBlendMode:"difference" as const}:undefined;
    const radius=b.rounding/8*Math.min(b.w,b.h)/2;
    // Filled bars must be drawn as filled rectangles, not zero-area stroked SVGs.
    return b.solid?<rect key={n} x={x} y={y} width={b.w} height={b.h} rx={radius} fill={ink} style={style}/>:<rect key={n} x={x+b.stroke/2} y={y+b.stroke/2} width={b.w-b.stroke} height={b.h-b.stroke} rx={Math.max(0,radius-b.stroke/2)} fill="none" stroke={ink} strokeWidth={b.stroke} style={style}/>;
   }
   if(i.kind==="barcode"&&i.barcodeType==="ean13")return <g key={n}><foreignObject x={i.x} y={i.y} width={i.w} height={i.h-18}><div style={{width:"100%",height:"100%",background:"white",color:"black"}}><BarcodeGraphic type="ean13" value={i.value} stretch/></div></foreignObject><text x={i.x+i.w/2} y={i.y+i.h-2} fontSize="18" fontFamily="Arial" fontWeight="bold" textAnchor="middle" fill="black">{i.value}</text></g>;
   if(i.kind==="barcode")return <foreignObject key={n} x={i.x-(i.justify===1?i.w:0)} y={i.baseline?i.y-i.h:i.y} width={Math.max(1,i.w)} height={i.h}><div style={{width:"100%",height:"100%",background:"white",color:"black"}}>{i.barcodeType==="datamatrix"?<MatrixPreview value={i.value}/>:<BarcodeGraphic type={i.barcodeType==="ean13"?"ean13":"code128"} value={i.value} stretch={i.barcodeType==="ean13"}/>}</div></foreignObject>;
   if(i.kind==="missing")return <g key={n}><rect x={i.x} y={i.y-(i.baseline?i.h:0)} width={i.w} height={i.h} fill="none" stroke="gray" strokeDasharray="5 5"/><title>{i.value}</title></g>;
   const rows=textRows(i,spec);
   const anchor=i.align==="C"?"middle":i.align==="R"||i.justify===1?"end":"start";
   const left=i.x-(i.justify===1&&i.blockWidth?i.blockWidth:0);
   const tx=left+(i.blockWidth?(anchor==="middle"?i.blockWidth/2:anchor==="end"?i.blockWidth:0):0);
   const step=i.font+i.spacing,ty=i.baseline?i.y-(i.lines-1)*step:i.y+i.font*.75;
   return <g key={n} transform={transform} style={i.reverse?{mixBlendMode:"difference"}:undefined}>
    {rows.map((r,j)=>{const parts=rowSegments(r,i,spec),natural=parts.reduce((n,p)=>n+p.width,0);
       // Respect the declared block width; no modification to the original printer command.
       let available=i.blockWidth||Infinity;
       if(!i.rotation&&!i.blockWidth&&anchor==="start"){
        // Keep substitute font glyphs inside the real label or enclosing printed form.
        // The source font metrics and ZPL commands are not modified.
        const frame=l.items.filter(f=>f.kind==="box"&&f.w>i.font*3&&f.h>i.font*2&&f.stroke<Math.min(f.w,f.h)/2&&i.x>=f.x&&i.x<f.x+f.w&&ty+j*step>=f.y&&ty+j*step<=f.y+f.h).sort((a,b)=>a.w-b.w)[0];
        const next=l.items.filter(f=>f.kind==="text"&&f!==i&&f.x>i.x&&Math.abs(f.y-i.y)<=2&&f.baseline===i.baseline&&!f.rotation).sort((a,b)=>a.x-b.x)[0];
        const right=Math.min(l.width,frame?frame.x+frame.w:Infinity,next?next.x:Infinity);
        available=Math.min(available,Math.max(1,right-i.x-12));
       }
       const width=Math.max(.1,Math.min(natural,available));
       if(!r.includes("_"))return <text xmlSpace="preserve" style={{whiteSpace:"pre"}} key={j} x={tx} y={ty+j*step} fill={i.reverse?"white":"black"} fontFamily={spec.family+", sans-serif"} fontSize={i.font} fontWeight={spec.weight} textAnchor={anchor} textLength={width} lengthAdjust="spacingAndGlyphs">{r}</text>;
       const start=tx-(anchor==="middle"?width/2:anchor==="end"?width:0),scale=width/Math.max(.1,natural),ink=i.reverse?"white":"black";
       let cursor=start;
       return <g key={j}>{parts.map((part,k)=>{const x=cursor,w=part.width*scale;cursor+=w;
        return part.underline?<line key={k} x1={x+0.5} x2={x+Math.max(.5,w-0.5)} y1={ty+j*step+i.font*.18} y2={ty+j*step+i.font*.18} stroke={ink} strokeWidth={Math.max(1,i.font*.044)}/>:<text xmlSpace="preserve" style={{whiteSpace:"pre"}} key={k} x={x} y={ty+j*step} fill={ink} fontFamily={spec.family+", sans-serif"} fontSize={i.font} fontWeight={spec.weight} textLength={Math.max(.1,w)} lengthAdjust="spacingAndGlyphs">{part.value}</text>})}</g>})}
   </g>;

  })}
 </svg>;
}
