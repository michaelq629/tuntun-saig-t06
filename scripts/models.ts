import { tokenSource } from "../server/llm.ts";

const src = tokenSource();
if (!src) throw new Error("no token source");
const res = await fetch("https://api.x.ai/v1/models", { headers: { authorization: `Bearer ${await src()}` } });
console.log(res.status);
const body = (await res.json()) as { data?: { id: string }[] };
console.log((body.data ?? []).map((m) => m.id).join("\n"));
