import { DatabaseSync } from "node:sqlite";
import type { Answer } from "./types.ts";

export type StatsSummary = {
  since: string | null;
  answers: number;
  people: number;
  byTier: Record<string, number>;
  byLang: Record<string, number>;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  zeroTokenShare: number;
  p50ms: number;
  thumbsUp: number;
  thumbsDown: number;
  reports: number;
};

export class Stats {
  private db: DatabaseSync;

  constructor(path = process.env.TUNTUN_DB ?? "tuntun.db") {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      create table if not exists answers (
        id text primary key, ts integer, person text, lang text, tier text, model text,
        tokens_in integer, tokens_out integer, tokens_cached integer, cost real, ms integer, q text
      );
      create table if not exists feedback (
        ts integer, answer_id text, vote integer, note text
      );
      create table if not exists voice (
        ts integer, person text, seconds integer
      );
    `);
  }

  record(a: Answer, person: string, q: string): void {
    this.db
      .prepare("insert or replace into answers values (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(a.id, Date.now(), person, a.lang, a.tier, a.model, a.usage.in, a.usage.out, a.usage.cached, a.costUsd ?? 0, a.ms, q.slice(0, 500));
  }

  feedback(answerId: string, vote: number, note: string | null): void {
    this.db.prepare("insert into feedback values (?,?,?,?)").run(Date.now(), answerId, vote, note);
  }

  voice(person: string, seconds: number): void {
    this.db.prepare("insert into voice values (?,?,?)").run(Date.now(), person, Math.round(seconds));
  }

  // Today's numbers for the front desk admin: questions asked, share answered without a person,
  // and the median reply time. "Directly answered" = any reply that is not a hand-off, guard, clarify or usage-cap reply.
  today(since: number): { questions: number; direct: number; p50ms: number } {
    const rows = this.db.prepare("select tier, ms from answers where ts >= ? order by ms").all(since) as { tier: string; ms: number }[];
    const direct = rows.filter((r) => !["handoff", "guard", "clarify", "capped"].includes(r.tier)).length;
    return { questions: rows.length, direct, p50ms: rows.length ? (rows[Math.floor(rows.length / 2)]?.ms ?? 0) : 0 };
  }

  summary(): StatsSummary {
    const one = <T>(sql: string) => this.db.prepare(sql).get() as T;
    const all = <T>(sql: string) => this.db.prepare(sql).all() as T[];
    const base = one<{ n: number; people: number; tin: number; tout: number; cost: number; since: number | null }>(
      "select count(*) n, count(distinct person) people, coalesce(sum(tokens_in),0) tin, coalesce(sum(tokens_out),0) tout, coalesce(sum(cost),0) cost, min(ts) since from answers",
    );
    const byTier = Object.fromEntries(all<{ tier: string; n: number }>("select tier, count(*) n from answers group by tier").map((r) => [r.tier, r.n]));
    const byLang = Object.fromEntries(all<{ lang: string; n: number }>("select lang, count(*) n from answers group by lang").map((r) => [r.lang, r.n]));
    const zero = one<{ n: number }>("select count(*) n from answers where tokens_in = 0 and tokens_out = 0").n;
    const ms = all<{ ms: number }>("select ms from answers order by ms").map((r) => r.ms);
    const fb = one<{ up: number; down: number; reports: number }>(
      "select coalesce(sum(vote > 0),0) up, coalesce(sum(vote < 0),0) down, coalesce(sum(note is not null),0) reports from feedback",
    );
    return {
      since: base.since ? new Date(base.since).toISOString() : null,
      answers: base.n,
      people: base.people,
      byTier,
      byLang,
      tokensIn: base.tin,
      tokensOut: base.tout,
      costUsd: Math.round(base.cost * 1e6) / 1e6,
      zeroTokenShare: base.n ? zero / base.n : 0,
      p50ms: ms.length ? (ms[Math.floor(ms.length / 2)] ?? 0) : 0,
      thumbsUp: fb.up,
      thumbsDown: fb.down,
      reports: fb.reports,
    };
  }
}
