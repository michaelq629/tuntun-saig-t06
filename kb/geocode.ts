import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = (p: string) => join(dirname(fileURLToPath(import.meta.url)), "..", p);
const CACHE = root("data/phone/geocode.json");
const WUHAN = { minLat: 30.3, maxLat: 30.9, minLon: 113.9, maxLon: 114.7 };

type Hit = { lat: number; lon: number; query: string } | null;

export function streetOf(address: string): string | null {
  const a = address.replace(/^武汉(市)?/, "");
  const district = a.match(/^([一-鿿]{1,4}区)/)?.[1] ?? "";
  const rest = a.replace(district, "").replace(/^[一-鿿]{2,4}街道/, "");
  const street = rest.match(/([一-鿿]{1,8}?(?:大道|路|街|巷))/)?.[1];
  return street && !street.endsWith("大道") ? `武汉市${district}${street}` : null;
}

export function loadGeocodes(): Record<string, Hit> {
  return existsSync(CACHE) ? (JSON.parse(readFileSync(CACHE, "utf8")) as Record<string, Hit>) : {};
}

async function lookup(query: string): Promise<Hit> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=cn&q=${encodeURIComponent(query)}`;
  const r = await fetch(url, { headers: { "user-agent": "tuntun-wuhan-guide/1.0 (hackathon demo)" }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) return null;
  const [hit] = (await r.json()) as { lat: string; lon: string }[];
  if (!hit) return null;
  const lat = Number(hit.lat);
  const lon = Number(hit.lon);
  if (lat < WUHAN.minLat || lat > WUHAN.maxLat || lon < WUHAN.minLon || lon > WUHAN.maxLon) return null;
  return { lat, lon, query };
}

async function main() {
  const cache = loadGeocodes();
  const files = ["data/phone/dianping_shops.jsonl", "data/phone/dianping_sights.jsonl"].map(root).filter(existsSync);
  const addresses = files.flatMap((f) => readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => (JSON.parse(l) as { address?: string }).address ?? "")).filter(Boolean);
  let asked = 0;
  for (const address of addresses) {
    if (address in cache) continue;
    const q = streetOf(address);
    cache[address] = q ? await lookup(q).catch(() => null) : null;
    asked++;
    await new Promise((r) => setTimeout(r, 1100));
  }
  writeFileSync(CACHE, JSON.stringify(cache, null, 1));
  console.log(`geocode: ${asked} new lookups, ${Object.values(cache).filter(Boolean).length}/${Object.keys(cache).length} found`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
