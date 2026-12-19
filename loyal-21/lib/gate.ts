import { check } from "./guard.ts";
import { RULES, DAY } from "./rules.ts";
import { CHANNELS, type Channel, type Consent, type ConsentSrc, type Member, type Message, type Blocked, type BlockReason, type MsgKind, type L10n } from "./types.ts";

const REVOKE_SRCS: readonly ConsentSrc[] = ["member-off", "unsub-link", "sms-reply", "leave"];
const KINDS: readonly MsgKind[] = ["comeback", "birthday", "points", "custom"];
const isChannel = (c: unknown): c is Channel => typeof c === "string" && (CHANNELS as readonly string[]).includes(c);

const MAX_BLOCKED_LOG = 60_000;
const MAX_TEXT_ZH = 200;
const MAX_TEXT_EN = 400;

export class ConsentBook {
  #log: Consent[] = [];
  #by = new Map<string, Consent[]>();
  #seq = 0;
  load(list: Consent[]) {
    for (const c of list) this.#push(c);
  }
  #push(c: Consent) {
    const e = Object.freeze({ ...c });
    this.#log.push(e);
    const k = `${e.m}|${e.ch}`;
    const arr = this.#by.get(k) ?? [];
    arr.push(e);
    this.#by.set(k, arr);
    const n = Number(e.id.slice(1));
    if (n > this.#seq) this.#seq = n;
  }
  record(m: string, ch: Channel, act: "grant" | "revoke", src: ConsentSrc, now: number, demo?: boolean): Consent {
    if (!isChannel(ch)) throw new Error("bad channel");
    if (act === "grant" && src !== "member") throw new Error("只有顾客本人能点同意");
    if (act === "revoke" && !REVOKE_SRCS.includes(src)) throw new Error("bad revoke source");
    const last = this.latest(m, ch);
    if (last && now < last.at) now = last.at;
    const c: Consent = { id: `c${++this.#seq}`, m, ch, act, at: now, src, ...(demo ? { demo: true } : {}) };
    this.#push(c);
    return this.#by.get(`${m}|${ch}`)!.at(-1)!;
  }
  latest(m: string, ch: Channel, at = Infinity): Consent | null {
    const arr = this.#by.get(`${m}|${ch}`);
    if (!arr) return null;
    for (let i = arr.length - 1; i >= 0; i--) if (arr[i].at <= at) return arr[i];
    return null;
  }
  grantAt(m: string, ch: Channel, at = Infinity): Consent | null {
    const l = this.latest(m, ch, at);
    return l && l.act === "grant" ? l : null;
  }
  channels(m: string, at = Infinity): Channel[] { return CHANNELS.filter((ch) => this.grantAt(m, ch, at)); }
  history(m: string): readonly Consent[] { return this.#log.filter((c) => c.m === m); }
  all(): readonly Consent[] { return this.#log.slice(); }
}

type SendReq = { m: string; ch: unknown; kind: unknown; text: L10n; campaign: string; demo?: boolean };
export type SendResult = { ok: true; msg: Message } | { ok: false; reason: BlockReason };

export const FOOTER: Record<Channel, L10n> = {
  sms: { zh: " 回T退订", en: " Reply T to unsubscribe" },
  wechat: { zh: "（不想再收？点“退订”，一下就好）", en: " (Don't want these? Tap “Unsubscribe” — one tap.)" },
};
const SMS_HEAD: L10n = { zh: "【陶仙居】", en: "[Taoxianju] " };

export class Gate {
  #outbox: Message[] = [];
  #blocked: Blocked[] = [];
  #quarantined: Message[] = [];
  #last = new Map<string, number>();
  #seq = 0;
  constructor(private consents: ConsentBook, private memberOf: (id: string) => Member | undefined) {}

  send(req: SendReq, now: number): SendResult {
    const block = (reason: BlockReason): SendResult => {
      this.#blocked.push(Object.freeze({ at: now, m: String(req.m).slice(0, 40), ch: String(req.ch).slice(0, 20), reason, campaign: String(req.campaign).slice(0, 40), ...(req.demo ? { demo: true } : {}) }));
      if (this.#blocked.length > MAX_BLOCKED_LOG) this.#blocked.splice(0, this.#blocked.length - MAX_BLOCKED_LOG);
      return { ok: false, reason };
    };
    if (!isChannel(req.ch)) return block("bad-channel");
    const ch = req.ch;
    const mem = typeof req.m === "string" ? this.memberOf(req.m) : undefined;
    if (!mem) return block("no-member");
    if (mem.status !== "active") return block("left");
    const grant = this.consents.grantAt(mem.id, ch, now);
    if (!grant) return block(this.consents.latest(mem.id, ch, now) ? "revoked" : "no-consent");
    if (ch === "sms" && !mem.phone) return block("no-phone");
    if (!KINDS.includes(req.kind as MsgKind)) return block("bad-kind");
    const last = this.#last.get(mem.id);
    if (last !== undefined && now - last < RULES.reminderGapDays * DAY) return block("too-soon");
    const zh = String(req.text?.zh ?? "").trim(), en = String(req.text?.en ?? "").trim();
    if (!zh || zh.length > MAX_TEXT_ZH || en.length > MAX_TEXT_EN || check(zh).length || check(en).length) return block("bad-text");
    const head = ch === "sms" ? SMS_HEAD : { zh: "", en: "" };
    const msg: Message = Object.freeze({
      id: `msg${++this.#seq}`, m: mem.id, ch, at: now, kind: req.kind as MsgKind,
      text: Object.freeze({ zh: head.zh + zh + FOOTER[ch].zh, en: head.en + (en || zh) + FOOTER[ch].en }),
      campaign: String(req.campaign).slice(0, 40), consentId: grant.id, ...(req.demo ? { demo: true } : {}),
    });
    this.#outbox.push(msg);
    this.#last.set(mem.id, now);
    return { ok: true, msg };
  }

  load(messages: Message[], blocked: Blocked[]) {
    for (const raw of messages) {
      const g = isChannel(raw.ch) ? this.consents.grantAt(raw.m, raw.ch, raw.at) : null;
      const mem = this.memberOf(raw.m);
      const ok = g && g.id === raw.consentId && mem && (mem.status === "active" || (mem.leftAt ?? Infinity) > raw.at);
      const m = Object.freeze({ ...raw, text: Object.freeze({ ...raw.text }) });
      if (!ok) { this.#quarantined.push(m); continue; }
      this.#outbox.push(m);
      const prev = this.#last.get(m.m) ?? -Infinity;
      if (m.at > prev) this.#last.set(m.m, m.at);
      const n = Number(m.id.replace(/\D/g, ""));
      if (n > this.#seq) this.#seq = n;
    }
    this.#blocked.push(...blocked.map((b) => Object.freeze({ ...b })));
  }

  audit() {
    const violations: { id: string; m: string; ch: string; at: number; why: string }[] = [];
    for (const msg of this.#outbox) {
      const g = this.consents.grantAt(msg.m, msg.ch, msg.at);
      if (!g) violations.push({ id: msg.id, m: msg.m, ch: msg.ch, at: msg.at, why: "发出时没有有效同意" });
      else if (g.id !== msg.consentId) violations.push({ id: msg.id, m: msg.m, ch: msg.ch, at: msg.at, why: "凭据不是当时最新的同意记录" });
      if (!msg.text.zh.endsWith(FOOTER[msg.ch].zh)) violations.push({ id: msg.id, m: msg.m, ch: msg.ch, at: msg.at, why: "缺退订方式" });
    }
    return { messages: this.#outbox.length, violations, quarantined: this.#quarantined.length };
  }
  messages(): readonly Message[] { return this.#outbox.slice(); }
  blocked(): readonly Blocked[] { return this.#blocked.slice(); }
  quarantined(): readonly Message[] { return this.#quarantined.slice(); }
  lastTo(m: string) { return this.#last.get(m) ?? null; }
}
