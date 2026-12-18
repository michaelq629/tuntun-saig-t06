import type { Place } from "./kb.ts";
import type { Trip, TripDay, TripRequest, TripStop } from "./types.ts";

const R = 6371;

export function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export function travel(from: Place, to: Place, easy = false): NonNullable<TripStop["travel"]> {
  const d = km(from, to);
  if (d <= (easy ? 0.6 : 1.2)) return { mode: "walk", minutes: Math.max(3, Math.round((d / 4.5) * 60)), km: round1(d) };
  if (easy) return { mode: "taxi", minutes: Math.round(6 + d * 2.4), km: round1(d) };
  return { mode: "transit", minutes: Math.round(10 + d * 2.6), km: round1(d) };
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
const fmt = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

const WINDOW: Record<TripRequest["pace"], { start: number; end: number; maxStops: number }> = {
  relaxed: { start: toMin("09:30"), end: toMin("19:30"), maxStops: 3 },
  normal: { start: toMin("09:00"), end: toMin("20:30"), maxStops: 5 },
  packed: { start: toMin("08:30"), end: toMin("21:30"), maxStops: 6 },
};

const MEALS = [
  { at: toMin("11:45"), label: "lunch" },
  { at: toMin("17:45"), label: "dinner" },
];

function weekday(date: string | undefined, offset: number): number | null {
  if (!date) return null;
  const d = new Date(`${date}T12:00:00+08:00`);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() + offset * 86_400_000).getUTCDay();
}

function openAt(p: Place, minute: number, dow: number | null): boolean {
  if (dow !== null && p.closedDays?.includes(dow)) return false;
  if (!p.hours) return p.tags.includes("night") || p.kind === "food" || (minute >= toMin("08:00") && minute + Math.min(p.minutes, 60) <= toMin("17:30"));
  const open = toMin(p.hours.open);
  const close = toMin(p.hours.close) <= open ? toMin(p.hours.close) + 1440 : toMin(p.hours.close);
  return minute >= open && minute + Math.min(p.minutes, 60) + (p.kind === "museum" ? 30 : 0) <= close;
}

const BANK: Record<string, string> = { Wuchang: "Wuchang", Hongshan: "Wuchang", "Jiang'an": "Hankou", Jianghan: "Hankou", Qiaokou: "Hankou", Hanyang: "Hanyang" };

export const bankOf = (p: Place): string => BANK[p.district ?? ""] ?? p.district ?? "";

function sameSide(anchor: Place, p: Place): boolean {
  const a = bankOf(anchor);
  const b = bankOf(p);
  if (a === b) return true;
  return (a === "Hanyang" || b === "Hanyang") && km(anchor, p) <= 4.5;
}

const WEIGHT: Record<string, number> = { spu: 12 };

function interestScore(p: Place, interests: string[]): number {
  let s = p.score;
  for (const i of interests) if (p.tags.includes(i)) s += WEIGHT[i] ?? 3;
  if (interests.includes("photo") && (["sight", "park", "temple", "street"].includes(p.kind) || p.tags.includes("night"))) s += 3;
  return s;
}

const ALIAS: Record<string, string[]> = {
  whu: ["武大"],
  "east-lake": ["东湖", "east lake"],
  "hubei-museum": ["省博", "湖北博物馆", "hubei museum", "provincial museum"],
  "jianghan-road": ["江汉路"],
  "yangtze-bridge": ["长江大桥", "yangtze bridge"],
  "chuhe-hanjie": ["汉街"],
  zhiminli: ["智民里", "zhiminli"],
  "botanical-garden": ["植物园"],
  "wuhan-zoo": ["动物园"],
  "guishan-tower": ["龟山"],
};

export function wantedPlaces(places: Place[], q: string): string[] {
  const low = q.toLowerCase();
  const hits = places.filter((p) => (p.nameZh && p.nameZh.length >= 2 && q.includes(p.nameZh)) || (p.nameEn && p.nameEn.length >= 4 && low.includes(p.nameEn.toLowerCase())) || (ALIAS[p.id] ?? []).some((a) => low.includes(a)));
  const inside = (a: Place, b: Place) =>
    a !== b && ((Boolean(a.nameZh) && b.nameZh !== a.nameZh && b.nameZh.includes(a.nameZh) && q.includes(b.nameZh)) || (Boolean(a.nameEn) && b.nameEn.toLowerCase() !== a.nameEn.toLowerCase() && b.nameEn.toLowerCase().includes(a.nameEn.toLowerCase()) && low.includes(b.nameEn.toLowerCase())));
  return hits.filter((p) => !hits.some((o) => inside(p, o))).map((p) => p.id);
}

const DAY_MARK = /第\s*([一二三四五12345])\s*天|\bday\s*([1-5])\b|\b(first|second|third|fourth|fifth)\s+day\b|(头一天|次日)/gi;
const NTH: Record<string, number> = { 一: 0, "1": 0, first: 0, 头一天: 0, 二: 1, "2": 1, second: 1, 次日: 1, 三: 2, "3": 2, third: 2, 四: 3, "4": 3, fourth: 3, 五: 4, "5": 4, fifth: 4 };

export function wantedByDay(places: Place[], q: string): string[][] | undefined {
  const marks = [...q.matchAll(DAY_MARK)];
  const out: string[][] = [];
  marks.forEach((m, i) => {
    const n = NTH[(m[1] ?? m[2] ?? m[3] ?? m[4] ?? "").toLowerCase()];
    if (n === undefined) return;
    const ids = wantedPlaces(places, q.slice((m.index ?? 0) + m[0].length, marks[i + 1]?.index ?? q.length));
    while (out.length <= n) out.push([]);
    out[n] = [...new Set([...(out[n] ?? []), ...ids])];
  });
  return out.some((ids) => ids.length) ? out : undefined;
}

const DOW_EN = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
const DOW_ZH = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
export const weekdayEn = (d: number) => DOW_EN[d] ?? "";
export const weekdayZh = (d: number) => DOW_ZH[d] ?? "";

const early = (p: Place) => p.kind === "food" && (p.tags.includes("breakfast") || (p.tags.includes("local") && Boolean(p.hours) && p.hours?.open !== "00:00" && toMin(p.hours?.open ?? "23:59") <= toMin("07:30")));
const late = (p: Place) => p.kind === "food" && (p.tags.includes("night") || (Boolean(p.hours) && (p.hours?.close === "24:00" || toMin(p.hours?.close ?? "00:00") >= toMin("22:30") || toMin(p.hours?.close ?? "00:00") <= toMin(p.hours?.open ?? "00:00"))));
const snacky = (p: Place) => {
  const price = (p.note ?? "").match(/about (\d+) RM/);
  return price ? Number(price[1]) <= 35 : p.tags.includes("breakfast") || /street|snack|小吃/i.test(`${p.note ?? ""} ${p.noteZh ?? ""}`);
};
const longWalk = (p: Place) => p.kind === "park" || (p.kind === "street" && !p.tags.includes("food"));

export function planTrip(all: Place[], req: TripRequest): Trip {
  const want = new Set(req.want ?? []);
  const skip = new Set(req.skip ?? []);
  const custom = req.custom ?? [];
  const rain = custom.includes("rain or indoors");
  const easy = custom.includes("less walking");
  const rest = custom.includes("midday rest");
  const extra = new Set(req.meals ?? []);
  const byDay = req.byDay?.some((ids) => ids.length) ? req.byDay : undefined;
  const planned = new Set(byDay?.flat() ?? []);
  const loose = [...want].filter((id) => !planned.has(id));
  const interests = custom.includes("small children") ? [...req.interests, "kids"] : req.interests;
  const places = all
    .filter((p) => want.has(p.id) || !((skip.has("museum") && p.kind === "museum") || (skip.has("shopping") && p.tags.includes("shopping") && !p.tags.includes("food"))))
    .filter((p) => !rain || p.kind === "museum" || p.kind === "food" || (want.has(p.id) && !longWalk(p)))
    .filter((p) => !easy || want.has(p.id) || !longWalk(p));
  const days = Math.min(Math.max(1, Math.round(req.days), byDay?.length ?? 0), 5);
  const win = WINDOW[req.pace];
  const sights = places.filter((p) => p.kind !== "food");
  const food = places.filter((p) => p.kind === "food" || (p.kind === "street" && p.tags.includes("food")));
  const used = new Set<string>();
  const out: TripDay[] = [];
  const closed: NonNullable<Trip["closed"]> = [];
  let side: string | null = req.oneSide ? (req.area ?? null) : null;
  const go = (a: Place, b: Place) => travel(a, b, easy);

  for (let d = 0; d < days; d++) {
    const dow = weekday(req.date, d);
    const wanted = byDay ? new Set([...(byDay[d] ?? []), ...loose]) : want;
    const elsewhere = new Set(byDay ? byDay.flatMap((ids, i) => (i === d ? [] : ids)) : []);
    const bonus = (p: Place) => (wanted.has(p.id) ? 100 : 0);
    if (dow !== null)
      for (const id of wanted) {
        const p = all.find((x) => x.id === id);
        if (p && !used.has(id) && p.closedDays?.includes(dow) && !closed.some((c) => c.placeId === id)) closed.push({ placeId: id, nameEn: p.nameEn, nameZh: p.nameZh, day: d + 1, weekday: dow });
      }
    const usedBanks = new Set(out.map((day) => day.area));
    const allowed = (p: Place) => !elsewhere.has(p.id) && (!side || bankOf(p) === side || wanted.has(p.id));
    const free = sights.filter((p) => !used.has(p.id) && allowed(p));
    const hub = (p: Place) => free.filter((o) => o.id !== p.id && km(p, o) <= 5).length;
    const anchorScore = (p: Place) => interestScore(p, interests) + (usedBanks.has(bankOf(p)) ? 0 : 6) + 0.5 * Math.min(hub(p), 8);
    const pinned = side ?? (req.area && d === 0 ? req.area : null);
    const anchor = free
      .filter((p) => openAt(p, win.start + 60, dow) && (!pinned || bankOf(p) === pinned || wanted.has(p.id)))
      .sort((a, b) => anchorScore(b) + bonus(b) - anchorScore(a) - bonus(a))[0];
    if (!anchor) break;
    const strict = Boolean(byDay) || Boolean(side);
    const near = (from: Place, p: Place) => (strict ? bankOf(p) === bankOf(anchor) || wanted.has(p.id) : sameSide(from, p));

    const stops: TripStop[] = [];
    const today = new Set<string>();
    let clock = win.start;
    let here: Place | null = null;
    const meals = MEALS.map((m) => ({ ...m, done: false }));
    const isSight = (s: TripStop) => s.kind !== "food" && s.kind !== "rest";

    const visit = (p: Place, note: string, noteZh?: string, stay = p.minutes) => {
      const t = here ? go(here, p) : null;
      if (t) clock += t.minutes;
      if (p.hours && clock < toMin(p.hours.open)) clock = toMin(p.hours.open);
      const shut = dow === null && p.closedDays?.length ? p.closedDays : null;
      const en = shut && !/closed/i.test(note) ? `${note ? `${note} ` : ""}Closed ${shut.map(weekdayEn).join(" and ")}.` : note;
      const zh = shut && !/闭馆|休馆/.test(noteZh ?? "") ? `${noteZh ? `${noteZh} ` : ""}${shut.map(weekdayZh).join("、")}闭馆。` : noteZh;
      stops.push({ time: fmt(clock), placeId: p.id, nameEn: p.nameEn, nameZh: p.nameZh, kind: p.kind, note: en, ...(zh ? { noteZh: zh } : {}), travel: t });
      const close = p.hours ? (toMin(p.hours.close) <= toMin(p.hours.open) ? toMin(p.hours.close) + 1440 : toMin(p.hours.close)) : null;
      clock += close === null ? stay : Math.min(stay, Math.max(30, close - clock));
      used.add(p.id);
      today.add(p.id);
      here = p;
    };

    if (extra.has("breakfast")) {
      clock = Math.min(win.start, toMin("07:45"));
      const bf = food
        .filter((f) => !used.has(f.id) && allowed(f) && (early(f) || wanted.has(f.id)) && openAt(f, clock, dow))
        .map((f) => ({ f, cost: km(anchor, f) + (near(anchor, f) ? 0 : 20) - bonus(f) }))
        .sort((a, b) => a.cost - b.cost)[0]?.f;
      if (bf && (km(anchor, bf) <= 12 || wanted.has(bf.id))) visit(bf, bf.note ?? "breakfast", bf.noteZh, 45);
    }
    if (req.sights === 0) here ??= anchor;
    else visit(anchor, anchor.note ?? "", anchor.noteZh);

    const eat = (meal: { label: string; done: boolean }) => {
      meal.done = true;
      const from = here ?? anchor;
      const dayBanks = new Set(stops.map((x) => bankOf(places.find((p) => p.id === x.placeId) ?? anchor)));
      const fits = (f: Place) =>
        meal.label === "late" ? late(f) && openAt(f, clock, dow) : openAt(f, clock, dow) && (meal.label !== "dinner" || !f.tags.includes("breakfast"));
      const all = food.filter((f) => !today.has(f.id) && allowed(f) && fits(f) && (dayBanks.size < 2 || dayBanks.has(bankOf(f))) && (!strict || near(from, f)));
      const home = meal.label === "late" ? all.filter((f) => bankOf(f) === bankOf(from)) : [];
      const any = home.length ? home : all;
      const light = meal.label === "snack" ? any.filter((f) => snacky(f) && km(from, f) <= 3) : [];
      const open = light.length ? light : any;
      const fresh = open.filter((f) => !used.has(f.id));
      const sideOf = (list: Place[]) => list.filter((f) => sameSide(from, f));
      const within = (list: Place[], max: number) => list.filter((f) => km(from, f) <= max);
      const pool = [within(sideOf(fresh), 3), within(sideOf(fresh), 5), within(sideOf(fresh), 8), within(sideOf(open), 3), sideOf(open), within(open, 8)].find((x) => x.length) ?? [];
      const score = (f: Place) => interestScore(f, interests) - 1.5 * km(from, f) - (used.has(f.id) ? 6 : 0) + (f.tags.includes("local") ? 2 : 0) - (f.tags.includes("foreign") ? 4 : 0);
      const pick = pool.sort((a, b) => score(b) + bonus(b) - score(a) - bonus(a))[0];
      if (pick) visit(pick, pick.note ?? meal.label, pick.noteZh, meal.label === "snack" || meal.label === "late" ? 45 : pick.minutes);
    };

    const pause = () => {
      if (!stops.length) return;
      const start = Math.max(clock, toMin("12:45"));
      stops.push({ time: fmt(start), placeId: "rest", nameEn: "Back to your hotel for a rest", nameZh: "回酒店午休", kind: "rest", note: "About an hour and a half, then out again.", noteZh: "歇一个半小时左右再出门。", travel: null });
      clock = start + 120;
      here = null;
    };

    const nextSight = (tight: boolean) => {
      const from = here ?? anchor;
      const evening = meals[1]?.done === true;
      const seen = stops.filter(isSight).length;
      if (!tight && (evening || seen >= 2 || clock > toMin("15:00"))) return undefined;
      return free
        .filter((p) => !used.has(p.id) && km(from, p) <= (tight ? 8 : 6) && (tight ? (strict ? near(from, p) : sameSide(anchor, p)) : !strict || near(from, p)))
        .filter((p) => !byDay || wanted.has(p.id) || km(anchor, p) <= 4)
        .filter((p) => !evening || p.tags.includes("night"))
        .filter((p) => {
          const banks = new Set(stops.map((x) => bankOf(places.find((q) => q.id === x.placeId) ?? anchor)));
          return banks.size < 2 || bankOf(p) === bankOf(from);
        })
        .map((p) => ({ p, t: go(from, p) }))
        .filter(({ p, t }) => openAt(p, clock + t.minutes, dow) && clock + t.minutes + p.minutes <= win.end)
        .sort((a, b) => interestScore(b.p, interests) + bonus(b.p) - b.t.minutes / 15 - (interestScore(a.p, interests) + bonus(a.p) - a.t.minutes / 15))[0];
    };

    const [lunch, dinner] = meals;
    const snack = extra.has("snack") ? { label: "snack", done: false } : null;
    const lunchNow = () => {
      if (!lunch) return;
      eat(lunch);
      if (rest) pause();
    };
    const cap = Math.min(win.maxStops, req.sights ?? win.maxStops, byDay ? Math.max(4, free.filter((p) => wanted.has(p.id)).length + 2) : win.maxStops);
    while (clock < win.end) {
      if (lunch && !lunch.done && clock >= lunch.at - 30) {
        lunchNow();
        continue;
      }
      if (snack && !snack.done && lunch?.done && !dinner?.done && clock >= toMin("14:45") && clock <= toMin("16:45")) {
        eat(snack);
        continue;
      }
      if (dinner && !dinner.done && clock >= dinner.at - 30) {
        eat(dinner);
        continue;
      }
      const sightCount = stops.filter(isSight).length;
      const next = sightCount < cap ? (nextSight(true) ?? nextSight(false)) : undefined;
      if (!next) break;
      if (lunch && !lunch.done && clock >= toMin("10:30") && clock + next.t.minutes + next.p.minutes > toMin("13:15")) {
        lunchNow();
        continue;
      }
      visit(next.p, next.p.note ?? "", next.p.noteZh);
    }
    if (lunch && !lunch.done && clock <= toMin("14:00")) {
      clock = Math.max(clock, lunch.at);
      lunchNow();
    }
    if (snack && !snack.done && lunch?.done && clock < toMin("16:30")) {
      clock = Math.max(clock, toMin("15:00"));
      eat(snack);
    }
    if (dinner && !dinner.done) {
      clock = Math.max(clock, dinner.at);
      eat(dinner);
    }
    if (extra.has("late")) {
      clock = Math.max(clock, toMin("20:45"));
      eat({ label: "late", done: false });
    }

    const areas = [...new Set(stops.map((x) => bankOf(places.find((p) => p.id === x.placeId) ?? anchor)).filter(Boolean))];
    out.push({ day: d + 1, area: bankOf(anchor), areas, stops });
    if (req.oneSide && !side) side = bankOf(anchor);
  }

  const sources = new Map<string, { label: string; url: string }>();
  for (const day of out)
    for (const s of day.stops)
      for (const src of places.find((p) => p.id === s.placeId)?.sources ?? []) sources.set(src.url, src);

  const missed = closed.filter((c) => !used.has(c.placeId));
  const shut = req.date
    ? []
    : places.filter((p) => used.has(p.id) && p.closedDays?.length).map((p) => ({ placeId: p.id, nameEn: p.nameEn, nameZh: p.nameZh, weekdays: p.closedDays ?? [] }));
  const left = [...new Set([...(req.want ?? []), ...(req.byDay ?? []).flat()])]
    .filter((id) => !used.has(id) && !missed.some((c) => c.placeId === id))
    .map((id) => places.find((p) => p.id === id))
    .filter((p): p is Place => Boolean(p))
    .map((p) => ({ placeId: p.id, nameEn: p.nameEn, nameZh: p.nameZh }));
  return { days: out, request: { ...req, days }, sources: [...sources.values()], ...(missed.length ? { closed: missed } : {}), ...(shut.length ? { shut } : {}), ...(left.length ? { left } : {}) };
}

export function mealWords(req: TripRequest, zh: boolean): string {
  const m = new Set(req.meals ?? []);
  const w = (zh
    ? [m.has("breakfast") ? "过早" : "", "午饭", m.has("snack") ? "下午的小吃" : "", "晚饭", m.has("late") ? "夜宵" : ""]
    : [m.has("breakfast") ? "breakfast" : "", "lunch", m.has("snack") ? "an afternoon snack" : "", "dinner", m.has("late") ? "a late-night bite" : ""]
  ).filter(Boolean);
  return zh ? w.join(w.length > 2 ? "、" : "") : w.length > 2 ? `${w.slice(0, -1).join(", ")} and ${w.at(-1)}` : w.join(" and ");
}

export function needWords(custom: string[], zh: boolean): string[] {
  return [
    custom.includes("rain or indoors") ? (zh ? "只排室内的博物馆和吃饭的地方" : "indoor museums and meals only") : "",
    custom.includes("small children") ? (zh ? "节奏放慢，适合小孩的地方排在前面" : "a slower pace with kid-friendly stops first") : "",
    custom.includes("less walking") ? (zh ? "少走路，不排要走很久的公园和步行街，超过600米左右就打车" : "less walking: no long park or street walks, and a taxi for anything past about 600 m") : "",
    custom.includes("midday rest") ? (zh ? "午饭后留了回酒店休息的时间" : "a rest back at the hotel after lunch") : "",
  ].filter(Boolean);
}

export function closedWords(trip: Trip, zh: boolean): string {
  const out = (trip.closed ?? []).map((c) =>
    zh ? `${c.nameZh}${weekdayZh(c.weekday)}闭馆，所以第${c.day}天没排它，想去请换到别的日子。` : `${c.nameEn} is closed on ${weekdayEn(c.weekday)}, so day ${c.day} leaves it out; go another day.`,
  );
  const byDays = new Map<string, { en: string[]; zh: string[]; days: number[] }>();
  for (const s of trip.shut ?? []) {
    const key = s.weekdays.join(",");
    const g = byDays.get(key) ?? { en: [], zh: [], days: s.weekdays };
    g.en.push(s.nameEn);
    g.zh.push(s.nameZh);
    byDays.set(key, g);
  }
  for (const g of byDays.values()) {
    const dayZh = g.days.map(weekdayZh).join("、");
    const dayEn = g.days.map(weekdayEn).join(" and ");
    const names = g.en.length > 1 ? `${g.en.slice(0, -1).join(", ")} and ${g.en.at(-1)}` : (g.en[0] ?? "");
    out.push(zh ? `${g.zh.join("、")}${dayZh}闭馆，别排在${dayZh}去。` : `${names} ${g.en.length > 1 ? "are" : "is"} closed on ${dayEn}, so don't put ${g.en.length > 1 ? "them" : "it"} on one of those days.`);
  }
  const left = trip.left ?? [];
  if (left.length) {
    const en = left.map((p) => p.nameEn);
    out.push(zh ? `${left.map((p) => p.nameZh).join("、")}这次没排进去，想去可以多加一天或单独去。` : `${en.length > 1 ? `${en.slice(0, -1).join(", ")} and ${en.at(-1)}` : en[0]} did not fit into this plan; add a day or go separately.`);
  }
  return out.join(zh ? "" : " ");
}

const DAY_WORDS: Record<string, number> = { a: 1, 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, half: 1 };

const CUSTOM: [string, RegExp][] = [
  ["part of a day only", /half[- ]?day|半天|morning only|only (have )?(the )?morning|just the morning|上午|afternoon only|only (have )?(the )?afternoon|下午|tonight|evening only|nights? only|only at night|只有晚上|\d+\.\d+\s*(days?|天)/i],
  ["rain or indoors", /\brain|indoor|下雨|雨天|室内/i],
  ["accessibility", /wheelchair|stairs|accessib|轮椅|无障碍|台阶/i],
  ["small children", /toddler|stroller|\bbaby|infant|\bkids?\b|child|小孩|宝宝|儿童|婴儿|带娃/i],
  ["diet", /vegetarian|vegan|halal|kosher|gluten|allerg|no (meat|pork|beef)|素食|吃素|清真|过敏/i],
  ["budget", /budget|\bcheap|\d+\s*(yuan|rmb|元|块)|预算|省钱|穷游/i],
  ["arrival or departure times", /airport|\bland(ing)?\b|\barriv|leave (at|tomorrow|tonight|in the)|train at|flight at|到达|落地|离开|才到|晚上到|下午到|傍晚到|中午到|赶火车|赶飞机|\d{1,2}\s*(am|pm)\b|\d{1,2}\s*点|\d{1,2}:\d{2}/i],
];

const NOT = String.raw`(?:hate|hates|dislike|don'?t (?:really )?(?:like|want|care for|do)|do not (?:like|want)|not (?:into|a fan of|big on)|no|skip|avoid|without|bored (?:by|of)|tired of|enough)`;
const SKIP: [string, RegExp][] = [
  ["museum", new RegExp(String.raw`${NOT}\s+(?:\w+\s+){0,2}(?:museums?|galler(?:y|ies)|exhibitions?)|(?:不喜欢|不想|不要|别|不去|讨厌|跳过|不爱|不看)(?:去|逛|看)?(?:什么)?(?:博物馆|美术馆|展览|展馆)|博物馆(?:就)?(?:算了|不去|别去|免了)`, "i")],
  ["shopping", new RegExp(String.raw`${NOT}\s+(?:\w+\s+){0,2}(?:shopping|malls?|shops)|(?:不喜欢|不想|不要|别|讨厌|不爱)(?:去|逛)?(?:购物|逛街|商场)`, "i")],
];

const INTERESTS: [string, RegExp][] = [
  ["food", /food|eat|snack|noodle|restaurant|美食|吃|小吃|热干面|夜市/i],
  ["history", /history|histor|(?<!years?\s|yrs?\s|\d\s?)\bold\b|heritage|museum|历史|古|博物馆|老街|老城|老建筑|老房子|老汉口|老字号|老租界/i],
  ["culture", /culture|art|temple|文化|艺术|寺/i],
  ["nature", /nature|lake|park|river|walk|bike|自然|湖|公园|江|骑/i],
  ["night", /night|bar|evening|夜|酒吧/i],
  ["shopping", /shop|mall|buy|购物|逛街/i],
  ["spu", /\bspu\b|saig|\bai\b|zhiminli|智民里|数命/i],
  ["photo", /拍照|出片|摄影|好看的地方|photo|instagram|pictures?\b/i],
];

const FOODIE = /吃货|冲着吃|为了吃|只想吃|专门吃|就是吃|主要吃|美食之旅|美食路线|美食游|美食攻略|food (trip|tour|route|crawl)|foodie|eat(ing)? (my way|everything)|(just|only) (want to )?eat|all about (the )?food|mostly (about )?food/i;
const ONLY_EAT = /只想吃|就是吃|只吃|(just|only) (want to )?eat/i;
const BREAKFAST = /过早|早餐|早饭|早点|breakfast/i;
const LATE_EAT = /夜宵|宵夜|消夜|late[- ]night (food|snacks?|eats?|bites?|meals?)|midnight snack/i;
const REST = /午休|午睡|中午.{0,8}(回|歇|休息|睡)|回酒店.{0,6}(歇|休息|睡|躺)|歇会|\bnaps?\b|siesta|rest (at|around|in the middle of the day|midday|after lunch)|midday (rest|break)|back to (the |our |my )?hotel (for|to) (a )?(rest|nap|break)/i;
const EASY = /腿脚|走不动|少走|走太多|走不了太多|走不了多远|不能多走|不想多走|走路不方便|老人|长辈|老年|less walking|(can'?t|cannot|don'?t want to|not) walk (too |very )?(much|far|a lot)|bad (knees?|legs?|back)|elderly|grandparents?|\bseniors?\b|mobility|older (parents|people)/i;
const ONE_SIDE = /别过江|不过江|不想过江|少过江|不要过江|不跨江|不用过江|(avoid|without|no|don'?t want to|minimi[sz]e|not) (crossing|cross) (the )?(river|yangtze)|stay on (one|the same) side|same side of the river/i;
const PLAN_WORDS = /行程|排|安排|路线|规划|攻略|怎么玩|玩几天|去哪|推荐|建议|有啥|有什么好|几日游|日游|itinerar|\bplan|schedule|route|ideas?\b|suggest|recommend|tips?\b|how (should|do|can) (i|we)|what (should|can|to) (i|we)|where (should|to|can)/i;
const WEEKDAYS: [RegExp, number][] = [
  [/(?:周|星期|礼拜)(?:日|天)|\bsundays?\b/i, 0],
  [/(?:周|星期|礼拜)一|\bmondays?\b/i, 1],
  [/(?:周|星期|礼拜)二|\btuesdays?\b/i, 2],
  [/(?:周|星期|礼拜)三|\bwednesdays?\b/i, 3],
  [/(?:周|星期|礼拜)四|\bthursdays?\b/i, 4],
  [/(?:周|星期|礼拜)五|\bfridays?\b/i, 5],
  [/(?:周|星期|礼拜)六|周末|\bsaturdays?\b|\bweekend\b/i, 6],
];

export function dateFrom(q: string, now = new Date()): string | undefined {
  const first = WEEKDAYS.map(([re, dow]) => ({ at: q.search(re), dow })).filter((h) => h.at >= 0).sort((a, b) => a.at - b.at)[0];
  if (!first) return undefined;
  const local = new Date(now.getTime() + 8 * 3_600_000);
  return new Date(local.getTime() + ((first.dow - local.getUTCDay() + 7) % 7) * 86_400_000).toISOString().slice(0, 10);
}

const AREAS: [string, RegExp][] = [
  ["Hankou", /\b(in|around|near|stay(ing)? in|based in) hankou\b|在汉口|住汉口|汉口(一日|玩|逛)/i],
  ["Wuchang", /\b(in|around|near|stay(ing)? in|based in) wuchang\b|在武昌|住武昌|武昌(一日|玩|逛)/i],
  ["Hanyang", /\b(in|around|near|stay(ing)? in|based in) hanyang\b|在汉阳|住汉阳|汉阳(一日|玩|逛)/i],
];

export function parseTripRequest(raw: string, now = new Date()): TripRequest | null {
  const q = raw.replace(/\bplan(ning|s)?\s+(to|ahead|on)\b/gi, " ");
  const explicit =
    /itinerar|\bplan(s|ning)?\b|\bschedule\b|\b(\d+|one|two|three|four|five|a|half)[- ]?days?(\s+[a-z,&]+){0,3}?\s+(trip|tour|visit|route|itinerary|plan)\b|行程|规划|攻略|几日游|一日游|[一两二三四五六七\d]\s*日游|怎么玩|玩几天/i.test(q);
  const whatToDo = /what (should|can|to) (i|we) (do|see|visit)|how (should|to) (i|we )?spend|where (should|to) (i|we )?go/i.test(q);
  const hasDays = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|a|half)[- ]?days?\b|\b(a|one) week\b|[一两二三四五六七八九十\d]\s*天|一周|一个星期/i.test(q);
  const otherAsk =
    /hotel|hostel|\binn\b|stay at|e-?mail|message|\bcall\b|phone|luggage|\bbag\b|邮件|行李|\bbus(es)?\b|taxi|didi|\btrain\b|flight|airport|visa|layover|gym|crossfit|massage|spa\b|salon|price|cost|how much|ticket|panda|vaccin|\bpack\b|packing|\bwear\b|weather|clothes|酒店|住宿|火车站|高铁|签证|门票|多少钱|穿什么|带什么|天气/i.test(q);
  const tripWord = /\b(trip|itinerar\w*|sightseeing|tour|wuhan)\b|行程|一日游|日游|旅游|武汉/i.test(q);
  const dayWord = /\b(\d+|one|two|three|four|five|a|half)[- ]?days?\b|[一两二三四五六七\d]\s*[天日]/i.test(q);
  const ordinal = /第[一二三四五\d]天|\bday\s*\d\b|\b(first|second|third|last) day\b/i.test(q);
  const aboutEvent = (/saig|competition|contest|hackathon|比赛|大赛/i.test(q) && (!tripWord || ordinal)) || (/\bspu\b|community|社区|数命/i.test(q) && !tripWord && !dayWord);
  const elsewhere = /beijing|shanghai|chengdu|guilin|\bdali\b|lijiang|kunming|xi'?an\b|hangzhou|guangzhou|shenzhen|chongqing|yangshuo|zhangjiajie|enshi|yichang|wudang|changsha|nanjing|suzhou|xiamen|qingdao|harbin|tianjin|hong kong|macau|taipei|shennongjia|jiujiang|lushan|北京|上海|成都|桂林|大理|丽江|昆明|西安|杭州|广州|深圳|重庆|阳朔|张家界|恩施|宜昌|武当|长沙|南京|苏州|厦门|青岛|哈尔滨|天津|香港|澳门|台北|神农架|九江|庐山/i.test(q);
  if (q.length > 220 || elsewhere) return null;
  const errand = /e-?mail|message|luggage|\bbag\b|邮件|行李/i.test(q) && !tripWord;
  const zhAsk = hasDays && /路线|安排|排一?下|排个|帮我排|怎么逛|去哪玩|去哪儿玩|玩啥|有啥推荐/.test(q);
  const isTrip = !aboutEvent && !errand && (explicit || zhAsk ? !otherAsk || /itinerar|\bplan\b|规划|行程|日游|攻略|路线|帮我排|排个|安排/i.test(q) : whatToDo && hasDays && !otherAsk);
  if (!isTrip) return null;
  let days = 2;
  const num = q.match(/(\d+(?:\.\d+)?)\s*(?:-?\s*days?|天|日)/i);
  const word = q.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|half|a)\s*-?\s*days?\b|(一|两|二|三|四|五|六|七|八|九|十)\s*(?:天|日)/i);
  if (num?.[1]) days = Number(num[1]);
  else if (word) days = DAY_WORDS[(word[1] ?? word[2] ?? "").toLowerCase()] ?? 2;
  else if (/\b(a|one) week\b|一周|一个星期/i.test(q)) days = 7;
  else if (/\b(a|one|single)\s+[a-z-]+\s+day\b/i.test(q)) days = 1;
  const custom = [...CUSTOM.filter(([, re]) => re.test(q)).map(([k]) => k), ...(EASY.test(q) ? ["less walking"] : []), ...(REST.test(q) ? ["midday rest"] : [])];
  const skip = SKIP.filter(([, re]) => re.test(q)).map(([k]) => k);
  const aside = (q.match(/[^。！？!?\n]+[?？]/g) ?? []).some((s) => s.replace(/\s/g, "").length >= 4 && !PLAN_WORDS.test(s));
  const mixed = /introduc|介绍|tell me about|讲讲|说说/i.test(q) || /saig|比赛|大赛/i.test(q) || days > 5 || aside;
  const foodie = FOODIE.test(q);
  const meals = [...(foodie || BREAKFAST.test(q) ? ["breakfast" as const] : []), ...(foodie ? ["snack" as const] : []), ...(foodie || LATE_EAT.test(q) ? ["late" as const] : [])];
  const sights = ONLY_EAT.test(q) ? 0 : foodie ? 2 : undefined;
  const oneSide = ONE_SIDE.test(q);
  const date = dateFrom(q, now);
  const interests = INTERESTS.filter(([, re]) => re.test(q)).map(([k]) => k);
  const area = AREAS.find(([, re]) => re.test(q))?.[0];
  const pace: TripRequest["pace"] = /relax|slow|easy|chill|elderly|grandparent|seniors?\b|not too (much|busy|rushed|packed)|慢|轻松|休闲|老人|长辈|爸妈|父母|腿脚|少走|别太赶|别排太|不要太赶|不要太累|别太累|小孩|孩子|带娃/i.test(q) ? "relaxed" : /packed|busy|\bfast\b|as much|紧凑|多玩/i.test(q) ? "packed" : "normal";
  return { days: Math.max(1, Math.ceil(days)), asked: days, interests, pace, ...(area ? { area } : {}), ...(custom.length ? { custom } : {}), ...(skip.length ? { skip } : {}), ...(mixed ? { mixed } : {}), ...(meals.length ? { meals } : {}), ...(sights !== undefined ? { sights } : {}), ...(oneSide ? { oneSide } : {}), ...(date ? { date } : {}) };
}
