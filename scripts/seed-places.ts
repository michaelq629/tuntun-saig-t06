import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Place } from "../server/kb.ts";

type Seed = Omit<Place, "lat" | "lon" | "sources" | "id"> & { id: string; search: string; geo?: string };

const S: Seed[] = [
  { id: "yellow-crane-tower", search: "Yellow Crane Tower", nameEn: "Yellow Crane Tower", nameZh: "黄鹤楼", kind: "sight", district: "Wuchang", minutes: 90, score: 10, tags: ["history", "culture"], note: "Wuhan's landmark tower on Snake Hill, with views over the Yangtze from the top" },
  { id: "hubei-museum", search: "Hubei Provincial Museum", nameEn: "Hubei Provincial Museum", nameZh: "湖北省博物馆", kind: "museum", district: "Wuchang", minutes: 150, score: 9.5, tags: ["history", "culture"], note: "Home of the Marquis Yi of Zeng bronze bells and the Sword of Goujian" },
  { id: "east-lake", search: "East Lake (Wuhan)", nameEn: "East Lake Greenway", nameZh: "东湖绿道", kind: "park", district: "Wuchang", minutes: 120, score: 8.5, tags: ["nature"], note: "Huge city lake with a long walking and cycling greenway", geo: "东湖绿道 武汉" },
  { id: "moshan", search: "Moshan Wuhan", nameEn: "Moshan Hill", nameZh: "磨山", kind: "park", district: "Wuchang", minutes: 120, score: 6.5, tags: ["nature"], note: "Hill park on East Lake with gardens and lake views", geo: "磨山 武汉" },
  { id: "whu", search: "Wuhan University", nameEn: "Wuhan University", nameZh: "武汉大学", kind: "sight", district: "Wuchang", minutes: 90, score: 7.5, tags: ["culture", "nature", "history"], note: "Historic hillside campus famous for its old buildings and cherry trees; public visits can need advance booking" },
  { id: "tanhualin", search: "Tanhualin", nameEn: "Tanhualin", nameZh: "昙华林", kind: "street", district: "Wuchang", minutes: 75, score: 7.5, tags: ["culture", "history"], note: "Old Wuchang street of century-old buildings, cafés and small galleries", geo: "昙华林 武汉" },
  { id: "red-building", search: "Wuchang Uprising Memorial Hall", nameEn: "Wuchang Uprising Memorial (Red Building)", nameZh: "辛亥革命武昌起义纪念馆", kind: "museum", district: "Wuchang", minutes: 75, score: 7.5, tags: ["history"], note: "The red-brick building where the 1911 Wuchang Uprising set up its military government", geo: "辛亥革命武昌起义纪念馆" },
  { id: "yangtze-bridge", search: "Wuhan Yangtze River Bridge", nameEn: "Wuhan Yangtze River Bridge", nameZh: "武汉长江大桥", kind: "sight", district: "Wuchang", minutes: 45, score: 7.5, tags: ["history"], note: "The first bridge across the Yangtze, opened in 1957; walk it for river views" },
  { id: "hubu-alley", search: "Hubu Alley", nameEn: "Hubu Alley", nameZh: "户部巷", kind: "food", district: "Wuchang", minutes: 60, score: 8, tags: ["food", "history"], note: "Famous breakfast and snack street: hot dry noodles, doupi, soup dumplings", geo: "户部巷 武汉" },
  { id: "liangdao-street", search: "Liangdao Street", nameEn: "Liangdao Street", nameZh: "粮道街", kind: "food", district: "Wuchang", minutes: 60, score: 7, tags: ["food"], note: "Local food street that Wuhan people actually queue on", geo: "粮道街 武汉" },
  { id: "chuhe-hanjie", search: "Chu River and Han Street", nameEn: "Chu River and Han Street", nameZh: "楚河汉街", kind: "street", district: "Wuchang", minutes: 75, score: 6.5, tags: ["shopping", "night"], note: "Riverside shopping street in Republic-era style, busy at night", geo: "楚河汉街 武汉" },
  { id: "guiyuan-temple", search: "Guiyuan Temple", nameEn: "Guiyuan Temple", nameZh: "归元寺", kind: "temple", district: "Hanyang", minutes: 60, score: 7, tags: ["culture", "history"], note: "Buddhist temple known for its hall of 500 arhat statues" },
  { id: "guqin-terrace", search: "Guqin Terrace", nameEn: "Guqin Terrace", nameZh: "古琴台", kind: "sight", district: "Hanyang", minutes: 45, score: 5.5, tags: ["culture", "history"], note: "Garden tied to the legend of the musician Yu Boya and his friend Zhong Ziqi", geo: "古琴台 武汉" },
  { id: "jianghan-road", search: "Jianghan Road", nameEn: "Jianghan Road Pedestrian Street", nameZh: "江汉路步行街", kind: "street", district: "Jianghan", minutes: 75, score: 8, tags: ["shopping", "history", "night"], note: "Hankou's main pedestrian street, lined with early 1900s buildings", geo: "江汉路步行街 武汉" },
  { id: "jianghan-customs", search: "Jianghan Customs House", nameEn: "Jianghan Customs House Museum", nameZh: "江汉关博物馆", kind: "museum", district: "Jianghan", minutes: 45, score: 7, tags: ["history"], note: "1920s customs house with a clock tower, now a museum of Hankou's port history", geo: "江汉关博物馆 武汉" },
  { id: "hankou-riverside", search: "Hankou Riverside", nameEn: "Hankou Riverside Park", nameZh: "汉口江滩", kind: "park", district: "Jiang'an", minutes: 60, score: 8, tags: ["nature", "night"], note: "Long riverside park; the bridge and skyline light up at night", geo: "汉口江滩 武汉" },
  { id: "li-huangpi-road", search: "Li Huangpi Road", nameEn: "Li Huangpi Road", nameZh: "黎黄陂路", kind: "street", district: "Jiang'an", minutes: 60, score: 7.5, tags: ["history", "culture"], note: "Quiet street of former concession buildings and cafés", geo: "黎黄陂路 武汉" },
  { id: "zhiminli", search: "Zhiminli Wuhan", nameEn: "Zhiminli · Digital Life SPU Community", nameZh: "智民里 · 数命 SPU 社区", kind: "sight", district: "Jiang'an", minutes: 75, score: 8.5, tags: ["spu", "culture", "history"], note: "Six heritage buildings that house the Digital Life SPU community; main venue of SAIG on Dec 18–20, 2026", geo: "智民里 武汉 江岸" },
  { id: "jiqing-street", search: "Jiqing Street", nameEn: "Jiqing Street", nameZh: "吉庆街", kind: "food", district: "Jiang'an", minutes: 60, score: 6.5, tags: ["food", "night"], note: "Hankou night-food street", geo: "吉庆街 武汉" },
  { id: "wansongyuan", search: "Wansongyuan", nameEn: "Wansongyuan Food Street", nameZh: "万松园美食街", kind: "food", district: "Jianghan", minutes: 60, score: 7, tags: ["food", "night"], note: "Dense Hankou food area, good for crayfish and late dinners", geo: "万松园 武汉" },
  { id: "wuhan-museum", search: "Wuhan Museum", nameEn: "Wuhan Museum", nameZh: "武汉博物馆", kind: "museum", district: "Jianghan", minutes: 75, score: 6, tags: ["history"], note: "City history museum in Hankou" },
  { id: "hubei-art-museum", search: "Hubei Museum of Art", nameEn: "Hubei Museum of Art", nameZh: "湖北美术馆", kind: "museum", district: "Wuchang", minutes: 60, score: 5.5, tags: ["culture"], note: "Art museum next to the Hubei Provincial Museum", geo: "湖北美术馆" },
  { id: "optics-valley-street", search: "Optics Valley Pedestrian Street", nameEn: "Optics Valley Walking Street", nameZh: "光谷步行街", kind: "street", district: "Hongshan", minutes: 60, score: 5.5, tags: ["shopping", "night", "food"], note: "Young, busy shopping street in Wuhan's tech district", geo: "光谷步行街 武汉" },
];

const UA = { "user-agent": "tuntun-receptionist/0.1 (open-source hackathon project)" };

async function wikidata(term: string): Promise<{ lat: number; lon: number; id: string } | null> {
  const s = (await (await fetch(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(term)}&language=en&limit=3&format=json`, { headers: UA })).json()) as { search?: { id: string; description?: string }[] };
  for (const hit of s.search ?? []) {
    const e = (await (await fetch(`https://www.wikidata.org/wiki/Special:EntityData/${hit.id}.json`, { headers: UA })).json()) as {
      entities: Record<string, { claims?: { P625?: { mainsnak?: { datavalue?: { value?: { latitude: number; longitude: number } } } }[] } }>;
    };
    const v = e.entities[hit.id]?.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
    if (v && v.latitude > 30.2 && v.latitude < 30.9 && v.longitude > 113.9 && v.longitude < 114.7) return { lat: v.latitude, lon: v.longitude, id: hit.id };
  }
  return null;
}

async function nominatim(q: string): Promise<{ lat: number; lon: number; id: string } | null> {
  const r = (await (await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=1&viewbox=113.9,30.9,114.7,30.2&bounded=1`, { headers: UA })).json()) as { lat: string; lon: string; osm_type: string; osm_id: number }[];
  const h = r[0];
  return h ? { lat: Number(h.lat), lon: Number(h.lon), id: `${h.osm_type}/${h.osm_id}` } : null;
}

const out: Place[] = [];
for (const s of S) {
  let hit = s.geo ? null : await wikidata(s.search);
  let src = hit ? { label: "Wikidata", url: `https://www.wikidata.org/wiki/${hit.id}` } : null;
  if (!hit) {
    await new Promise((r) => setTimeout(r, 1100));
    hit = await nominatim(s.geo ?? `${s.nameZh} 武汉`);
    if (hit) src = { label: "OpenStreetMap", url: `https://www.openstreetmap.org/${hit.id}` };
  }
  if (!hit || !src) {
    console.log(`MISS ${s.id}`);
    continue;
  }
  const { search: _s, geo: _g, ...rest } = s;
  out.push({ ...rest, lat: Math.round(hit.lat * 1e5) / 1e5, lon: Math.round(hit.lon * 1e5) / 1e5, hours: null, sources: [src] });
  console.log(`ok   ${s.id} ${hit.lat.toFixed(4)},${hit.lon.toFixed(4)} ${src.label}`);
}
writeFileSync(fileURLToPath(new URL("../kb/places.json", import.meta.url)), JSON.stringify(out, null, 1));
console.log(`${out.length}/${S.length} places`);
