import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

// "Transfer to front desk" requests from the Bagong House guest assistant.
// Only a room number (optional), the guest's note and the last few chat turns are kept,
// all with passport and ID numbers removed. No name, ID, phone or photo field exists.

export type HandoffStatus = "waiting" | "on-it" | "done";
export type HandoffTurn = { role: "user" | "assistant"; content: string };
export type Handoff = { id: string; ts: number; room: string; note: string; lang: string; turns: HandoffTurn[]; status: HandoffStatus; reply: string; person: string };

// Passport numbers (1–2 letters + 7–9 digits), Chinese ID numbers (17 digits + digit/X),
// and any run of 9+ digits (other ID or card numbers). Room numbers (≤5 digits) are untouched.
export const ID_NUMBER = /(?<![\p{L}\p{N}])(?:[1-9]\d{5}(?:19|20)\d{2}\d{7}[\dXx]|[A-Za-z]{1,2}\d{7,9}|\d{9,})(?![\p{L}\p{N}])/gu;

export function hasIdNumber(text: string): boolean {
  ID_NUMBER.lastIndex = 0;
  const hit = ID_NUMBER.test(text);
  ID_NUMBER.lastIndex = 0;
  return hit;
}

export function redactIds(text: string): string {
  return text.replace(ID_NUMBER, "[number removed]");
}

const clean = (s: unknown, max: number) => redactIds(typeof s === "string" ? s : "").replace(/\s+/g, " ").trim().slice(0, max);

export class Handoffs {
  private db: DatabaseSync;

  constructor(path = process.env.TUNTUN_DB ?? "tuntun.db") {
    this.db = new DatabaseSync(path);
    this.db.exec(`create table if not exists handoffs (
      id text primary key, ts integer, person text, room text, note text, lang text, turns text, status text, reply text
    )`);
  }

  create(input: { room?: unknown; note?: unknown; lang?: unknown; turns?: unknown }, person: string): Handoff {
    const turns = (Array.isArray(input.turns) ? input.turns : [])
      .filter((t): t is HandoffTurn => Boolean(t) && (t.role === "user" || t.role === "assistant") && typeof t.content === "string")
      .slice(-6)
      .map((t) => ({ role: t.role, content: clean(t.content, 600) }));
    const room = clean(input.room, 12).replace(/[^\p{L}\p{N} -]/gu, "");
    const h: Handoff = { id: randomUUID(), ts: Date.now(), person, room, note: clean(input.note, 500), lang: input.lang === "zh" ? "zh" : "en", turns, status: "waiting", reply: "" };
    this.db.prepare("insert into handoffs values (?,?,?,?,?,?,?,?,?)").run(h.id, h.ts, h.person, h.room, h.note, h.lang, JSON.stringify(h.turns), h.status, h.reply);
    return h;
  }

  get(id: string): Handoff | null {
    const r = this.db.prepare("select * from handoffs where id = ?").get(id) as Record<string, string | number> | undefined;
    return r ? this.row(r) : null;
  }

  list(limit = 50): Handoff[] {
    return (this.db.prepare("select * from handoffs order by ts desc limit ?").all(limit) as Record<string, string | number>[]).map((r) => this.row(r));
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
    return { id: String(r.id), ts: Number(r.ts), person: String(r.person), room: String(r.room ?? ""), note: String(r.note ?? ""), lang: String(r.lang), turns: JSON.parse(String(r.turns ?? "[]")) as HandoffTurn[], status: String(r.status) as HandoffStatus, reply: String(r.reply ?? "") };
  }
}
