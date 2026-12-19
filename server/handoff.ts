import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

// "Transfer to front desk" requests from the Bagong House guest assistant.
// Only a room number (optional), the guest's note and the last few chat turns are kept,
// all with passport and ID numbers removed. No name, ID, phone or photo field exists.

export type HandoffStatus = "waiting" | "on-it" | "done";
export type HandoffTurn = { role: "user" | "assistant"; content: string };
export type Handoff = { id: string; ts: number; room: string; note: string; lang: string; turns: HandoffTurn[]; status: HandoffStatus; reply: string; person: string; kind: "desk" | "booking" };

// A booking request is checked field by field and written out as plain text for the desk.
// No name, phone, ID or card field exists; staff confirm availability and price on the guest's screen.
// Room types as named on the hotel's Ctrip listing.
export const ROOM_TYPES: Record<string, { en: string; zh: string }> = {
  any: { en: "any room type", zh: "房型不限" },
  double: { en: "Superior double room (高级大床房, one large bed)", zh: "高级大床房" },
  twin: { en: "Superior twin room (高级双床房, two beds)", zh: "高级双床房" },
  boutique: { en: "Boutique suite (精品套房)", zh: "精品套房" },
  deluxe: { en: "Deluxe suite (豪华套房)", zh: "豪华套房" },
  suite: { en: "Bagong suite (巴公套房)", zh: "巴公套房" },
};

export function bookingNote(b: unknown, lang: string): string | null {
  if (!b || typeof b !== "object") return null;
  const r = b as Record<string, unknown>;
  const date = typeof r.date === "string" && /^20\d\d-[01]\d-[0-3]\d$/.test(r.date) ? r.date : "";
  const nights = Math.min(30, Math.max(1, Math.floor(Number(r.nights) || 1)));
  const guests = Math.min(8, Math.max(1, Math.floor(Number(r.guests) || 1)));
  const type = ROOM_TYPES[typeof r.roomType === "string" && r.roomType in ROOM_TYPES ? r.roomType : "any"]!;
  if (!date) return null;
  return lang === "zh"
    ? `订房请求：${date} 入住，${nights} 晚，${guests} 位客人，${type.zh}。`
    : `Booking request: check-in ${date}, ${nights} night${nights > 1 ? "s" : ""}, ${guests} guest${guests > 1 ? "s" : ""}, ${type.en}.`;
}

// Passport numbers (1–2 letters + 7–9 digits), Chinese ID numbers (17 digits + digit/X),
// and any run of 9+ digits (other ID or card numbers). Room numbers, times and years are untouched.
// Full-width digits and letters (１２３) are read as ASCII, and digits split by spaces, dots or hyphens
// ("E 1234 5678", "4201-0219-...") count as one number. Only Latin letters and digits end a token,
// so an ID typed right after Chinese text (护照E12345678) is still caught.
const CANDIDATE = /(?<![A-Za-z0-9])(?:[A-Za-z]{1,2}[ .-]?)?\d(?:[\d .-]*[\dXx])?(?![A-Za-z0-9])/g;
const ID_SHAPE = /^(?:[1-9]\d{5}(?:19|20)\d{2}\d{7}[\dXx]|[A-Za-z]{1,2}\d{7,9}|\d{9,}[Xx]?)$/;
const isId = (span: string) => ID_SHAPE.test(span.replace(/[ .-]/g, ""));
// Full-width letters and digits only (Ｅ１２３ → E123); Chinese punctuation is left as typed.
const halfWidth = (text: string) => text.replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
// "id 4201...": if the letters in front do not belong to the number, test the number alone.
const redactSpan = (m: string) => {
  if (isId(m)) return "[number removed]";
  const lead = m.match(/^[A-Za-z]{1,2}[ .-]?/)?.[0] ?? "";
  return lead && isId(m.slice(lead.length)) ? `${lead}[number removed]` : m;
};

// Spelled-out digits, as speech-to-text often writes a number read aloud: Chinese numerals
// (E一二三四五六七八, 四二零一…, 幺 for 1, 两 for 2, 叉 for X) and English number words
// ("E one two three…", "double seven"), alone or mixed with digits. A run is read as digits and
// tested with the same ID rules. Runs with no spelled digit are left to CANDIDATE above, so
// "rooms 305, 306, 307" stays as typed.
const ZH_DIGIT: Record<string, string> = { 零: "0", 〇: "0", "○": "0", 一: "1", 幺: "1", 壹: "1", 二: "2", 两: "2", 贰: "2", 三: "3", 叁: "3", 四: "4", 肆: "4", 五: "5", 伍: "5", 六: "6", 陆: "6", 七: "7", 柒: "7", 八: "8", 捌: "8", 九: "9", 玖: "9" };
const EN_DIGIT: Record<string, string> = { zero: "0", oh: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9" };
const WORDS = Object.keys(EN_DIGIT).join("|");
const ZH_CLASS = `[${Object.keys(ZH_DIGIT).join("")}]`;
const SEP = "[\\s,.，、·-]*";
const UNIT = `(?:\\d|${ZH_CLASS}|(?<![A-Za-z])(?:(?:double|triple)[\\s-]*)?(?:${WORDS}|\\d)(?![A-Za-z]))`;
const SPOKEN = new RegExp(`(?<![A-Za-z0-9])(?:[A-Za-z]{1,2}(?![A-Za-z])${SEP})?${UNIT}(?:${SEP}${UNIT})*(?:${SEP}[Xx叉](?![A-Za-z]))?`, "gi");
const SPELLED = new RegExp(`${ZH_CLASS}|叉|(?<![A-Za-z])(?:${WORDS}|double|triple)(?![A-Za-z])`, "i");
const digitsOf = (span: string) =>
  span
    .toLowerCase()
    .replace(new RegExp(`(double|triple)[\\s-]*(${WORDS}|\\d)`, "g"), (_, k: string, d: string) => (EN_DIGIT[d] ?? d).repeat(k === "double" ? 2 : 3))
    .replace(new RegExp(WORDS, "g"), (w) => EN_DIGIT[w] ?? w)
    .replace(new RegExp(ZH_CLASS, "g"), (c) => ZH_DIGIT[c] ?? c)
    .replace(/叉/g, "x")
    .replace(/[\s,.，、·-]/g, "");
const redactSpoken = (m: string) => {
  const lead = m.match(/^[A-Za-z]{1,2}(?![A-Za-z])[\s,.，、·-]*/)?.[0] ?? "";
  if (!SPELLED.test(m.slice(lead.length))) return m;
  if (ID_SHAPE.test(digitsOf(m))) return "[number removed]";
  return lead && ID_SHAPE.test(digitsOf(m.slice(lead.length))) ? `${lead}[number removed]` : m;
};

export function redactIds(text: string): string {
  return halfWidth(text).replace(CANDIDATE, redactSpan).replace(SPOKEN, redactSpoken);
}

export function hasIdNumber(text: string): boolean {
  return redactIds(text) !== halfWidth(text);
}

const clean = (s: unknown, max: number) => redactIds(typeof s === "string" ? s : "").replace(/\s+/g, " ").trim().slice(0, max);

export class Handoffs {
  private db: DatabaseSync;

  constructor(path = process.env.TUNTUN_DB ?? "tuntun.db") {
    this.db = new DatabaseSync(path);
    this.db.exec(`create table if not exists handoffs (
      id text primary key, ts integer, person text, room text, note text, lang text, turns text, status text, reply text
    )`);
    try {
      this.db.exec("alter table handoffs add column kind text default 'desk'");
    } catch {
      // column already there
    }
  }

  create(input: { room?: unknown; note?: unknown; lang?: unknown; turns?: unknown; kind?: unknown; booking?: unknown }, person: string): Handoff {
    const turns = (Array.isArray(input.turns) ? input.turns : [])
      .filter((t): t is HandoffTurn => Boolean(t) && (t.role === "user" || t.role === "assistant") && typeof t.content === "string")
      .slice(-6)
      .map((t) => ({ role: t.role, content: clean(t.content, 600) }));
    const room = clean(input.room, 12).replace(/[^\p{L}\p{N} -]/gu, "");
    const lang = input.lang === "zh" ? "zh" : "en";
    const booked = input.kind === "booking" ? bookingNote(input.booking, lang) : null;
    const note = [booked, clean(input.note, 500)].filter(Boolean).join(" ");
    const h: Handoff = { id: randomUUID(), ts: Date.now(), person, room, note, lang, turns, status: "waiting", reply: "", kind: booked ? "booking" : "desk" };
    this.db.prepare("insert into handoffs (id, ts, person, room, note, lang, turns, status, reply, kind) values (?,?,?,?,?,?,?,?,?,?)").run(h.id, h.ts, h.person, h.room, h.note, h.lang, JSON.stringify(h.turns), h.status, h.reply, h.kind);
    return h;
  }

  get(id: string): Handoff | null {
    const r = this.db.prepare("select * from handoffs where id = ?").get(id) as Record<string, string | number> | undefined;
    return r ? this.row(r) : null;
  }

  // Every open request first (oldest waiting at the top would be lost otherwise), then the latest closed ones.
  list(limit = 300): Handoff[] {
    return (this.db.prepare("select * from handoffs order by status = 'done', ts desc limit ?").all(limit) as Record<string, string | number>[]).map((r) => this.row(r));
  }

  countSince(since: number): number {
    return (this.db.prepare("select count(*) n from handoffs where ts >= ?").get(since) as { n: number }).n;
  }

  openTotal(): number {
    return Number((this.db.prepare("select count(*) as n from handoffs where status != 'done'").get() as { n: number }).n);
  }

  // One guest can have at most a few open requests, so a single phone cannot flood the desk.
  openCount(person: string): number {
    return Number((this.db.prepare("select count(*) as n from handoffs where person = ? and status != 'done'").get(person) as { n: number }).n);
  }

  update(id: string, patch: { status?: unknown; reply?: unknown }): Handoff | null {
    const h = this.get(id);
    if (!h) return null;
    const status = patch.status === "on-it" || patch.status === "done" || patch.status === "waiting" ? patch.status : h.status;
    const reply = typeof patch.reply === "string" ? clean(patch.reply, 500) : h.reply;
    this.db.prepare("update handoffs set status = ?, reply = ? where id = ?").run(status, reply, id);
    return { ...h, status, reply };
  }

  private row(r: Record<string, string | number>): Handoff {
    return { id: String(r.id), ts: Number(r.ts), person: String(r.person), room: String(r.room ?? ""), note: String(r.note ?? ""), lang: String(r.lang), turns: JSON.parse(String(r.turns ?? "[]")) as HandoffTurn[], status: String(r.status) as HandoffStatus, reply: String(r.reply ?? ""), kind: r.kind === "booking" ? "booking" : "desk" };
  }
}
