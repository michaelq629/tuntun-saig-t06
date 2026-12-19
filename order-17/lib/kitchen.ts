import type { Order } from "./types.ts";

export const DEMO_ORDER_TTL_MS = 30 * 60_000;
export const KITCHEN_WINDOW_MS = 12 * 3600_000;
export const DONE_TAB_WINDOW_MS = 3 * 3600_000;
export const KITCHEN_FEED_MAX = 120;

export type KitchenAction =
  | { op: "start" }
  | { op: "serve" }
  | { op: "call" }
  | { op: "pickup" }
  | { op: "recall" }
  | { op: "line"; index: number; done: boolean }
  | { op: "rush"; rush: boolean };

export const isOpen = (o: Order) => o.status === "new" || o.status === "cooking";
export const isFinished = (o: Order) => (o.mode === "dine" ? o.status === "ready" : o.status === "done");

export function readAction(b: any): KitchenAction | null {
  switch (b?.op) {
    case "start": case "serve": case "call": case "pickup": case "recall": return { op: b.op };
    case "line": return Number.isInteger(b.index) && b.index >= 0 ? { op: "line", index: b.index, done: b.done !== false } : null;
    case "rush": return { op: "rush", rush: b.rush !== false };
    default: return null;
  }
}

export function applyAction(o: Order, a: KitchenAction, now: number): string | null {
  if (o.status === "cancelled") return "cancelled";
  const startCooking = () => { if (o.status === "new") o.status = "cooking"; o.cookingAt ??= now; };
  switch (a.op) {
    case "start":
      startCooking();
      break;
    case "line":
      if (a.index >= o.lines.length) return "no_line";
      if (!isOpen(o)) return "not_open";
      o.doneLines = o.lines.map((_, i) => (i === a.index ? a.done : !!o.doneLines?.[i]));
      startCooking();
      break;
    case "serve":
      if (!isOpen(o)) return "not_open";
      startCooking();
      o.status = "ready"; o.readyAt = now;
      o.doneLines = o.lines.map(() => true);
      if (o.mode === "take") { o.calledAt = now; o.calls = (o.calls ?? 0) + 1; }
      break;
    case "call":
      if (o.mode !== "take" || o.status !== "ready") return "not_ready";
      o.calledAt = now; o.calls = (o.calls ?? 0) + 1;
      break;
    case "pickup":
      if (o.mode !== "take" || o.status !== "ready") return "not_ready";
      o.status = "done"; o.doneAt = now;
      break;
    case "recall":
      if (o.status !== "ready" && o.status !== "done") return "not_ready";
      o.status = "cooking"; o.readyAt = null; o.calledAt = null; o.doneAt = null;
      break;
    case "rush":
      o.rush = a.rush;
      break;
  }
  o.kitchenAt ??= now;
  return null;
}

export function kitchenFeed(all: Order[], { now, includeTest }: { now: number; includeTest: boolean }) {
  return all.filter((o) => (includeTest || !o.test) && now - o.placedAt < KITCHEN_WINDOW_MS && o.status !== "cancelled"
    && (isOpen(o) || now - (o.doneAt ?? o.readyAt ?? o.placedAt) < DONE_TAB_WINDOW_MS)).slice(-KITCHEN_FEED_MAX);
}

export const expiredDemoIds = (all: Order[], now: number) => all.filter((o) => o.demo && now - o.placedAt > DEMO_ORDER_TTL_MS).map((o) => o.id);

export function ownerToday(all: Order[], { day, includeDemo }: { day: string; includeDemo: boolean }) {
  return all.filter((o) => o.day === day && !o.test && (includeDemo || !o.demo));
}
