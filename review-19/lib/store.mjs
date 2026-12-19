import { readFileSync, writeFileSync, existsSync, renameSync, mkdirSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { dirname } from "node:path";
import { checkReply } from "./guard.mjs";

const MAX_STORED_REVIEWS = 2000;
const MAX_BATCH = 50;
export const sha = (s) => createHash("sha256").update(String(s)).digest("hex");

export class Store {
  constructor(file) {
    this.file = file;
    this.state = null;
    this.listeners = new Set();
  }
  load(seedFn) {
    if (existsSync(this.file)) {
      try { this.state = JSON.parse(readFileSync(this.file, "utf8")); } catch { this.state = null; }
    }
    if (!this.state) { this.state = seedFn(); this.save(); }
    return this;
  }
  save() {
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = this.file + ".tmp";
    writeFileSync(tmp, JSON.stringify(this.state));
    renameSync(tmp, this.file);
  }
  emit(ev) { for (const fn of this.listeners) { try { fn(ev); } catch (error) { console.error(`listener failed: ${error.message}`); } } }
  get reviews() { return this.state.reviews; }
  get sent() { return this.state.sent; }
  get audit() { return this.state.audit; }
  find(id) { return this.state.reviews.find((r) => r.id === id); }
  log(entry) {
    this.state.audit.unshift({ at: new Date().toISOString(), ...entry });
    if (this.state.audit.length > 500) this.state.audit.length = 500;
  }

  addReview(r) {
    this.state.reviews.unshift(r);
    if (this.state.reviews.length > MAX_STORED_REVIEWS) this.state.reviews.length = MAX_STORED_REVIEWS;
    this.save();
  }

  approve(id, body) {
    const r = this.find(id);
    if (!r) return this.refuse(id, 404, "not_found", "找不到这条评价", "Review not found");
    if (r.status === "sent") return this.refuse(id, 409, "already_sent", "这条已经回复过了，不能重复发", "Already replied; can't send twice");
    if (body?.confirm !== true) return this.refuse(id, 403, "no_confirm", "没有店主确认，不能发出", "Owner confirmation missing; nothing sent");
    const text = String(body.text ?? "").trim();
    const draftText = r.draft?.text ?? "";
    const edited = text !== draftText.trim();
    const checks = checkReply(text, r, { edited });
    if (!checks.ok) return this.refuse(id, 422, checks.blockers[0].code, checks.blockers.map((b) => b.zh).join("；"), checks.blockers.map((b) => b.en).join("; "), { checks });
    if (checks.promises.length && !(body.ownerAck ?? []).includes("promise")) return this.refuse(id, 428, "promise_ack", `你写了补偿/认责的话（${checks.promises.join("、")}），请再确认一次`, `You wrote a compensation/liability promise (${checks.promises.join(", ")}). Confirm once more.`, { checks });
    const record = {
      id: "s_" + randomUUID().slice(0, 8),
      reviewId: id,
      platform: r.platform,
      label: r.cls?.label,
      reviewText: r.text,
      text,
      textHash: sha(text),
      edited,
      approvedBy: "店主",
      approvedAt: new Date().toISOString(),
      judge: r.origin === "judge",
      warnings: checks.warnings,
    };
    this.sendToPlatform(record, r);
    return { ok: true, status: 200, record };
  }

  approvePositiveBatch(body) {
    if (body?.confirm !== true) {
      this.log({ type: "refused", reviewId: "batch", code: "no_confirm", zh: "一键确认没带店主确认" });
      this.save();
      return { ok: false, status: 403, code: "no_confirm", zh: "没有店主确认，一条都不会发出", en: "No owner confirmation; nothing was sent" };
    }
    const items = Array.isArray(body.items) ? body.items.slice(0, MAX_BATCH) : [];
    if (!items.length) return { ok: false, status: 400, code: "empty", zh: "没有勾选任何回复", en: "No replies ticked" };
    const results = items.map((item) => {
      const id = String(item?.id ?? "");
      const r = this.find(id);
      const out = r && r.cls?.label !== "好评"
        ? this.refuse(id, 422, "batch_only_good", "一键确认只用于好评，中评和差评请一条条看", "Batch confirm is only for positive reviews; check neutral and negative ones one by one")
        : this.approve(id, { text: item?.text, confirm: true });
      return { id, ok: out.ok, status: out.status, code: out.code, zh: out.zh, en: out.en };
    });
    return { ok: true, status: 200, sent: results.filter((x) => x.ok).length, refused: results.filter((x) => !x.ok).length, results };
  }

  sendToPlatform(record, r) {
    if (!record || record.approvedBy !== "店主" || !record.approvedAt || record.textHash !== sha(record.text)) throw new Error("refused: not approved by owner");
    r.status = "sent";
    r.sentId = record.id;
    r.repliedAt = record.approvedAt;
    this.state.sent.unshift(record);
    this.log({ type: "sent", reviewId: r.id, sentId: record.id, edited: record.edited });
    this.save();
    this.emit({ type: "sent", id: r.id, record });
  }

  refuse(id, status, code, zh, en, extra = {}) {
    this.log({ type: "refused", reviewId: id, code, zh });
    this.save();
    return { ok: false, status, code, zh, en, ...extra };
  }
}
