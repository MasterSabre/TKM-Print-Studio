import { useEffect, useMemo, useRef, useState } from "react";
import JsBarcode from "jsbarcode";
import QRCode from "qrcode";
import { normalizeEan13 } from "@/lib/print-studio/zpl";
import type { FieldType } from "@/lib/print-studio/types";

function QrGraphic({ value }: { value: string }) {
  const graphic = useMemo(() => {
    try {
      const qr = QRCode.create(value || "DEMO", { errorCorrectionLevel: "M" });
      const size = qr.modules.size;
      let path = "";
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          if (qr.modules.data[y * size + x] === 1) path += `M${x + 4} ${y + 4}h1v1h-1z`;
        }
      }
      return { size, path };
    } catch {
      return null;
    }
  }, [value]);
  if (!graphic) return <div className="flex h-full items-center justify-center text-[9px] font-bold">QR inválido</div>;
  return (
    <svg viewBox={`0 0 ${graphic.size + 8} ${graphic.size + 8}`} role="img" aria-label="QR Code gerado localmente">
      <path d={graphic.path} fill="currentColor" />
    </svg>
  );
}

export function BarcodeGraphic({ type, value, stretch=false }: { type: FieldType; value: string; stretch?:boolean }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    if (type === "qrcode" || !svgRef.current) return;
    try {
      const ean = type === "ean13" ? normalizeEan13(value) : null;
      if (ean && !ean.valid) throw new Error("EAN inválido");
      JsBarcode(svgRef.current, ean ? ean.normalized : value || "DEMO", {
        format: type === "ean13" ? "EAN13" : "CODE128",
        displayValue: !stretch,
        font: "Manrope",
        fontSize: 12,
        textMargin: 2,
        margin: 12,
        width: 1.5,
        height: 44,
        lineColor: "#000000",
        background: "transparent",
      });
      svgRef.current.setAttribute("preserveAspectRatio", stretch?"none":"xMidYMid meet");
      setInvalid(false);
    } catch {
      setInvalid(true);
    }
  }, [type, value, stretch]);
  if (type === "qrcode") return <QrGraphic value={value} />;
  
  return <div className="h-full w-full relative"><svg ref={svgRef} style={{ visibility: invalid ? "hidden" : "visible", width: "100%", height: "100%" }} aria-label={type === "ean13" ? "EAN-13 gerado localmente" : "Code128 gerado localmente"} />{invalid && <div className="absolute inset-0 flex items-center justify-center text-[9px] font-extrabold">CÓDIGO INVÁLIDO</div>}</div>;
}
