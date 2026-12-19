export type L10n = { zh: string; en: string };
export type Spec = { id: string; name: L10n; price: number };
export type Item = {
  id: string; cat: string; photo?: string; tags: string[]; name: L10n; desc: L10n; specs: Spec[];
  spicy: number; soldOut?: boolean; hidden?: boolean; soldOutBy?: "owner" | "kitchen"; soldOutAt?: number;
};
export type Menu = {
  schema: string;
  shop: { id: string; name: L10n; tagline: L10n; note: L10n; currency: string; tables: number };
  categories: { id: string; name: L10n }[];
  items: Item[];
  recommended?: string[];
  version: number;
  updatedAt: string;
};
export type OrderLine = { itemId: string; specId: string; name: L10n; spec: L10n; unitPrice: number; qty: number; lineTotal: number };
export type Order = {
  id: string; no: string; day: string; createdAt: string;
  mode: "dine" | "take"; table: number | null;
  lines: OrderLine[]; total: number; count: number; menuVersion: number;
  notes: string[];
  scannedAt: number | null; scanSource: "qr" | "link" | "again"; placedAt: number; pushedAt: number | null; kitchenAt: number | null;
  status: "new" | "cooking" | "ready" | "done" | "cancelled"; cookingAt: number | null; readyAt: number | null;
  doneLines?: boolean[]; rush?: boolean; calledAt?: number | null; calls?: number; doneAt?: number | null;
  source: "tap" | "chat" | "voice" | "mixed"; bigMode: boolean; taps: number | null; lang: "zh" | "en";
  secret: string;
  customerRef: null | string;
  test?: boolean; demo?: boolean; sample?: boolean;
};
export type SoldOutHit = { at: number; itemId: string; via: "tap" | "order" | "chat" | "voice"; test?: boolean; sample?: boolean };
