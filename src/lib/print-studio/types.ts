export type Theme = "dark" | "light";
export type Dpi = 203 | 300;
export type FieldType = "text" | "price" | "ean13" | "code128" | "qrcode";
export type TemplateLayout = "price" | "promo" | "ean" | "asset" | "stock" | "custom" | "test" | "imported";
export interface ImportedFormat { id:string; roll:"P"|"G"; widthDots:number; heightDots:number|null; raw:string; placeholders:string[]; portalSpeed:number; portalDarkness:number; portalQuantity:number; physicalBlocked?:string; layoutNote?:string; }

export interface TemplateField {
  id: string;
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  maxLength: number;
  defaultValue: string;
}

export interface LabelTemplate {
  id: string;
  name: string;
  code: string;
  category: string;
  description: string;
  widthMm: number;
  heightMm: number;
  layout: TemplateLayout;
  fields: TemplateField[];
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
  lastUsedAt?: string;
  imported?: ImportedFormat;
}

export type PrintValues = Record<string, string>;
export type ConnectionType = "USB" | "RS-232" | "Ethernet" | "Wi-Fi" | "Paralela";
export type MediaType = "continuous" | "gap" | "blackmark";
export type ThermalMethod = "direct" | "transfer";
export type SensorType = "transmissive" | "reflective";
export type PrintMode = "tear-off" | "peel" | "liner-takeup" | "cutter";
export type CalibrationAction = "calibrate" | "feed" | "length" | "no-motion" | "short-cal";
export type Orientation = 0 | 90 | 180 | 270;

export interface PrinterSettings {
  profileName: string;
  connectionType: ConnectionType;
  usbPort: string;
  windowsQueue: string;
  serialPort: string;
  ethernetAddress: string;
  connectionOptionConfirmed: boolean;
  usbCableLengthM: number;
  serialCableLengthM: number;
  serialBaud: number;
  serialDataBits: 7 | 8;
  serialStopBits: 1 | 2;
  serialParity: "none" | "even" | "odd";
  serialHandshake: "XON/XOFF" | "RTS/CTS" | "DSR/DTR";
  networkProtocol: "dhcp" | "static";
  parallelPort: string;
  dpi: Dpi;
  mediaWidthMm: number;
  stockWidthMm: number;
  mediaThicknessMm: number;
  mediaSupply: "roll" | "fanfold";
  rollCoreMm: 25 | 76;
  mediaHeightMm: number;
  gapMm: number;
  rollDiameterMm: number;
  method: ThermalMethod;
  transferConfirmed: boolean;
  ribbonWidthMm: number;
  ribbonLengthM: number;
  narrowRibbonConfirmed: boolean;
  mediaType: MediaType;
  sensor: SensorType;
  speedIps: number;
  darkness: number;
  offsetXmm: number;
  offsetYmm: number;
  orientation: Orientation;
  quietZoneMm: number;
  tearOffPositionMm: number;
  mode: PrintMode;
  peelConfirmed: boolean;
  linerTakeupConfirmed: boolean;
  powerUpAction: CalibrationAction;
  headCloseAction: CalibrationAction;
  calibrationMaxMm: number | null;
  printerReprintEnabled: boolean;
  cutterConfirmed: boolean;
  mediaTested: boolean;
}

export type JobStatus = "pending" | "simulating" | "completed_simulated" | "error" | "cancelled";

export interface JobLog {
  at: string;
  message: string;
}

export interface QueueJob {
  id: string;
  template: LabelTemplate;
  values: PrintValues;
  quantity: number;
  zpl: string;
  printPreferences?: {speedIps:number;darkness:number;roll:"P"|"G"};
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
  isTest: boolean;
  error?: string;
  logs: JobLog[];
}

export interface StudioLog {
  id: string;
  at: string;
  level: "info" | "warning" | "error";
  message: string;
}

export interface StudioSnapshot {
  version: 1;
  theme: Theme;
  templates: LabelTemplate[];
  settings: PrinterSettings;
  jobs: QueueJob[];
  logs: StudioLog[];
  recentTemplateIds: string[];
}

export interface ValidationIssue {
  field?: string;
  message: string;
}

export interface ValidationResult {
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
}

export interface CsvRowResult {
  line: number;
  values: PrintValues;
  quantity: number;
  errors: ValidationIssue[];
}

export interface CsvParseResult {
  rows: CsvRowResult[];
  errors: string[];
  headers: string[];
}
