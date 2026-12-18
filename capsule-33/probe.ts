// Latency probe: one short turn on each chat model. Usage: node capsule-33/probe.ts [image]
import { chat, image, FAST, MAIN, PROVIDER_NAME } from "./llm.ts";
console.log("provider:", PROVIDER_NAME);
for (const m of process.env.MODELS ? process.env.MODELS.split(",") : [FAST, MAIN]) {
  try {
    const r = await chat([{ role: "user", content: "用一句话问一个人：十年后你最想对自己说什么？" }], { models: [m], maxTokens: 120 });
    console.log(m, r.ms + "ms", "tries=" + r.tries, JSON.stringify(r.text.slice(0, 80)));
  } catch (e) { console.log(m, "FAIL", (e as Error).message); }
}
if (process.argv[2] === "image") {
  try {
    const r = await image("A small warm watercolor illustration: a paper letter sealed with a red Chinese seal, on a wooden desk by a window at dusk, no text");
    const { writeFileSync } = await import("node:fs");
    const out = process.env.OUT ?? "/tmp/probe-image";
    writeFileSync(out, r.bytes);
    console.log("image", r.model, r.ms + "ms", r.mime, r.bytes.length, "bytes ->", out);
  } catch (e) { console.log("image FAIL", (e as Error).message); }
}
