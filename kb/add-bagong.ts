// Adds the Bagong House facts to the committed kb.json without a full rebuild
// (the raw Dianping/Amap/Xiaohongshu inputs are not in this repo, so `npm run kb` would drop them).
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { bagongFacts } from "./build.ts";
import type { KB } from "../server/kb.ts";

const path = fileURLToPath(new URL("kb.json", import.meta.url));
const kb = JSON.parse(readFileSync(path, "utf8")) as KB;
const added = bagongFacts();
kb.facts = [...kb.facts.filter((f) => f.topic !== "bagong"), ...added];
kb.version = createHash("sha1").update(JSON.stringify({ facts: kb.facts, places: kb.places, faq: kb.faq })).digest("hex").slice(0, 10);
kb.builtAt = new Date().toISOString();
writeFileSync(path, JSON.stringify(kb, null, 1));
console.log(`kb ${kb.version}: ${kb.facts.length} facts (${added.length} Bagong House), ${kb.places.length} places, ${kb.faq.length} faq`);
