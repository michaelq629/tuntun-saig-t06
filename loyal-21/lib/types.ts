export type L10n = { zh: string; en: string };
type Spec = { id: string; name: L10n; price: number };
type Item = { id: string; cat: string; emoji: string; tags: string[]; name: L10n; desc: L10n; specs: Spec[]; spicy: number; soldOut?: boolean; hidden?: boolean };
export type Menu = { schema: string; shop: { id: string; name: L10n; tagline: L10n; note: L10n; currency: string; tables: number }; categories: { id: string; name: L10n }[]; items: Item[] };

export type Channel = "sms" | "wechat";
export const CHANNELS: readonly Channel[] = Object.freeze(["wechat", "sms"]);
export type Seg = "regular" | "frequent" | "occasional" | "trial";

export type Member = {
  id: string;
  code: string;
  nick: string;
  nickEn: string;
  joinedAt: number;
  joinSrc: "after-order" | "member-tab" | "sim";
  joinTaps: number | null;
  status: "active" | "left";
  leftAt: number | null;
  birthday: string | null;
  birthdaySetAt: number | null;
  phone: string | null;
  keyHash: string;
  seg: Seg | null;
  demo?: boolean;
};

export type OrderLine = { itemId: string; specId: string; name: L10n; spec: L10n; unitPrice: number; qty: number; lineTotal: number };
export type Order = {
  id: string; no: string; m: string | null; at: number; day: string;
  lines: OrderLine[]; subtotal: number;
  couponId: string | null; couponOff: number; pointsUsed: number; pointsOff: number; paid: number; earned: number;
  mode: "dine" | "take"; src: "phone" | "counter" | "sim";
  status: "done" | "cancelled"; cancelledAt: number | null;
  earnedAt: number | null;
  claim: string | null;
  demo?: boolean; test?: boolean;
};

export type Entry = { id: string; m: string; at: number; kind: "earn" | "redeem" | "expire"; pts: number; order?: string; lot?: string; alloc?: { lot: string; pts: number }[]; demo?: boolean };

export type Coupon = {
  id: string; m: string; kind: "bday"; year: number; value: number; min: number;
  from: number; to: number; issuedAt: number;
  status: "open" | "used" | "expired"; usedAt: number | null; order: string | null; demo?: boolean;
};

export type ConsentSrc = "member" | "member-off" | "unsub-link" | "sms-reply" | "leave";
export type Consent = { id: string; m: string; ch: Channel; act: "grant" | "revoke"; at: number; src: ConsentSrc; demo?: boolean };

export type MsgKind = "comeback" | "birthday" | "points" | "custom";
export type Message = { id: string; m: string; ch: Channel; at: number; kind: MsgKind; text: L10n; campaign: string; consentId: string; demo?: boolean };
export type Blocked = { at: number; m: string; ch: string; reason: BlockReason; campaign: string; demo?: boolean };
export type BlockReason = "no-consent" | "revoked" | "left" | "no-member" | "bad-channel" | "no-phone" | "too-soon" | "bad-kind" | "bad-text";
export type Campaign = { id: string; at: number; kind: MsgKind; audience: string; by: "owner" | "sim" | "judge"; sent: number; blocked: number; demo?: boolean };
