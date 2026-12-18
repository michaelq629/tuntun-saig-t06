import type { Source } from "./kb.ts";

export type Tier = "faq" | "cache" | "planner" | "fast" | "smart" | "fallback" | "capped" | "guard" | "clarify" | "handoff";

export type Citation = { n: number; label: string; url: string };

export type TripStop = {
  time: string;
  placeId: string;
  nameEn: string;
  nameZh: string;
  kind: string;
  note: string;
  noteZh?: string;
  travel: { mode: "walk" | "transit" | "taxi"; minutes: number; km: number } | null;
};

export type TripDay = { day: number; area: string; areas: string[]; stops: TripStop[] };

export type Trip = {
  days: TripDay[];
  request: TripRequest;
  sources: Source[];
  closed?: { placeId: string; nameEn: string; nameZh: string; day: number; weekday: number }[];
  left?: { placeId: string; nameEn: string; nameZh: string }[];
  shut?: { placeId: string; nameEn: string; nameZh: string; weekdays: number[] }[];
};

export type TripRequest = {
  days: number;
  asked?: number;
  custom?: string[];
  mixed?: boolean;
  interests: string[];
  pace: "relaxed" | "normal" | "packed";
  date?: string;
  area?: string;
  want?: string[];
  skip?: string[];
  byDay?: string[][];
  meals?: ("breakfast" | "snack" | "late")[];
  sights?: number;
  oneSide?: boolean;
};

export type Usage = { in: number; out: number; cached: number };

export type Answer = {
  id: string;
  text: string;
  lang: string;
  tier: Tier;
  model: string | null;
  citations: Citation[];
  usage: Usage;
  costUsd: number | null;
  ms: number;
  trip?: Trip;
  kbVersion: string;
  facts?: string[];
  handoff?: boolean;
  booking?: boolean;
};

export type Turn = { role: "user" | "assistant"; content: string };
