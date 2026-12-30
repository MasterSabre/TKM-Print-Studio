import { positionedLayout, fittedFont, formatPrice } from "@/lib/print-studio/zpl";
import type { LabelTemplate, PrinterSettings, PrintValues } from "@/lib/print-studio/types";
import { ImportedPreview } from "./imported-preview";
import { BarcodeGraphic } from "./barcode";

export function LabelPreview({ template, values, settings, className = "" }: { template: LabelTemplate; values: PrintValues; settings: PrinterSettings; className?: string }) {
  if(template.imported)return <ImportedPreview template={template} values={values} className={className}/>;
  const elements = positionedLayout(template, settings);
  return (
    <div className={`label-paper relative overflow-hidden rounded-[3px] ${className}`} style={{ aspectRatio: `${template.widthMm} / ${template.heightMm}`, containerType: "size", transform: settings.orientation === 180 ? "rotate(180deg)" : undefined }} data-testid="label-preview">
      {elements.map((item) => {
        const definition = template.fields.find((candidate) => candidate.key === item.key);
        if (!definition) return null;
        let value = (values[item.key] ?? "").trim();
        if (!value) return null;
        if (definition.type === "price") value = formatPrice(value);
        const style = {
          left: `${(item.x / template.widthMm) * 100}%`,
          top: `${(item.y / template.heightMm) * 100}%`,
          width: `${(item.width / template.widthMm) * 100}%`,
          height: `${(item.height / template.heightMm) * 100}%`,
          fontSize: `${(fittedFont(item, value) / template.heightMm) * 100}cqh`,
        };
        return (
          <div key={`${item.key}-${item.x}-${item.y}`} className="label-element" style={style} title={definition.label}>
            {item.kind === "text" ? (
              <div className={`h-full overflow-hidden font-extrabold tracking-tight ${definition.type === "price" ? "flex items-center" : ""}`}>{value}</div>
            ) : (
              <BarcodeGraphic type={definition.type} value={value} />
            )}
          </div>
        );
      })}
      
    </div>
  );
}
