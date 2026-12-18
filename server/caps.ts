export type CapConfig = {
  perPersonDay: number;
  perPersonMinute: number;
  perIpDay: number;
  perIpMinute: number;
  siteDay: number;
  voiceSecondsPerPersonDay: number;
  voiceSecondsSiteDay: number;
  voiceSecondsPerIpDay?: number;
  voicePerMinute?: number;
};

export type CapVerdict = { ok: true; left: number } | { ok: false; reason: "minute" | "day" | "site"; left: 0 };

const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);

export function capConfigFromEnv(env = process.env): CapConfig {
  return {
    perPersonDay: num(env.TUNTUN_CAP_PERSON_DAY, 20),
    perPersonMinute: num(env.TUNTUN_CAP_PERSON_MINUTE, 5),
    perIpDay: num(env.TUNTUN_CAP_IP_DAY, 60),
    perIpMinute: num(env.TUNTUN_CAP_IP_MINUTE, 10),
    siteDay: num(env.TUNTUN_CAP_SITE_DAY, 1500),
    voiceSecondsPerPersonDay: num(env.TUNTUN_CAP_VOICE_PERSON_SECONDS, 600),
    voiceSecondsSiteDay: num(env.TUNTUN_CAP_VOICE_SITE_SECONDS, 12000),
    voiceSecondsPerIpDay: num(env.TUNTUN_CAP_VOICE_IP_SECONDS, 1500),
    voicePerMinute: num(env.TUNTUN_CAP_VOICE_MINUTE, 12),
  };
}

const today = (now: number) => new Date(now + 8 * 3600_000).toISOString().slice(0, 10);

export class Caps {
  private day = "";
  private personDay = new Map<string, number>();
  private personRecent = new Map<string, number[]>();
  private site = 0;
  private voicePerson = new Map<string, number>();
  private voiceSite = 0;

  constructor(
    readonly config: CapConfig,
    private readonly clock: () => number = Date.now,
  ) {}

  private roll(now: number) {
    const d = today(now);
    if (d !== this.day) {
      this.day = d;
      this.personDay.clear();
      this.personRecent.clear();
      this.site = 0;
      this.voicePerson.clear();
      this.voiceSite = 0;
    }
  }

  private window(key: string, now: number): number[] {
    const recent = (this.personRecent.get(key) ?? []).filter((t) => now - t < 60_000);
    this.personRecent.set(key, recent);
    return recent;
  }

  check(person: string, ip = ""): CapVerdict {
    const now = this.clock();
    this.roll(now);
    if (this.site >= this.config.siteDay) return { ok: false, reason: "site", left: 0 };
    const used = this.personDay.get(person) ?? 0;
    if (used >= this.config.perPersonDay) return { ok: false, reason: "day", left: 0 };
    if (this.window(person, now).length >= this.config.perPersonMinute) return { ok: false, reason: "minute", left: 0 };
    if (ip) {
      const ipKey = `ip:${ip}`;
      if ((this.personDay.get(ipKey) ?? 0) >= this.config.perIpDay) return { ok: false, reason: "day", left: 0 };
      if (this.window(ipKey, now).length >= this.config.perIpMinute) return { ok: false, reason: "minute", left: 0 };
    }
    return { ok: true, left: this.config.perPersonDay - used };
  }

  consume(person: string, ip = ""): void {
    const now = this.clock();
    this.roll(now);
    this.site++;
    for (const key of ip ? [person, `ip:${ip}`] : [person]) {
      this.personDay.set(key, (this.personDay.get(key) ?? 0) + 1);
      const recent = this.personRecent.get(key) ?? [];
      recent.push(now);
      this.personRecent.set(key, recent);
    }
  }

  voiceLeft(person: string, ip = ""): number {
    this.roll(this.clock());
    const personLeft = this.config.voiceSecondsPerPersonDay - (this.voicePerson.get(person) ?? 0);
    const ipLeft = ip ? (this.config.voiceSecondsPerIpDay ?? 600) - (this.voicePerson.get(`ip:${ip}`) ?? 0) : Infinity;
    const siteLeft = this.config.voiceSecondsSiteDay - this.voiceSite;
    return Math.max(0, Math.min(personLeft, ipLeft, siteLeft));
  }

  voiceTurn(person: string, ip = ""): boolean {
    const now = this.clock();
    this.roll(now);
    const limit = this.config.voicePerMinute ?? 12;
    const keys = ip ? [`v:${person}`, `v:ip:${ip}`] : [`v:${person}`];
    if (keys.some((k, i) => this.window(k, now).length >= (i === 0 ? limit : limit * 3))) return false;
    for (const k of keys) this.window(k, now).push(now);
    return true;
  }

  consumeVoice(person: string, seconds: number, ip = ""): void {
    this.roll(this.clock());
    const s = Math.max(0, Math.round(seconds));
    for (const key of ip ? [person, `ip:${ip}`] : [person]) this.voicePerson.set(key, (this.voicePerson.get(key) ?? 0) + s);
    this.voiceSite += s;
  }
}
