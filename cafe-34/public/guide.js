import { ASSUMPTIONS } from "./content.js?v=20261219w";

const saved = (() => {
  try { return JSON.parse(localStorage.getItem("cafe34") ?? "{}"); } catch { return {}; }
})();
const q = new URLSearchParams(location.search).get("lang");
const lang = q === "en" || q === "zh" ? q : saved.lang === "en" ? "en" : "zh";
document.documentElement.lang = lang === "en" ? "en" : "zh-CN";
document.body.dataset.lang = lang;
const toggle = document.getElementById("lang-btn");
toggle.textContent = lang === "en" ? "中文" : "English";
toggle.addEventListener("click", () => {
  const next = lang === "en" ? "zh" : "en";
  try { localStorage.setItem("cafe34", JSON.stringify({ ...saved, lang: next })); } catch {}
  location.search = `?lang=${next}`;
});
document.title = document.querySelector(`[data-l="${lang}"] h1`)?.textContent ?? document.title;

const box = document.getElementById(lang === "en" ? "rules-en" : "rules");
if (box) {
  const fill = (s) => s.replace("{base}", "26").replace("{per}", "2").replace("{bonus}", "3").replace("{perDay}", lang === "en" ? "40.5 h" : "40.5 小时").replace("{week}", lang === "en" ? "283.5 h" : "283.5 小时");
  box.innerHTML = "";
  for (const a of ASSUMPTIONS[lang]) {
    const li = document.createElement("li");
    const b = document.createElement("strong");
    b.textContent = `${a.tag} · ${a.title}`;
    const p = document.createElement("p");
    p.textContent = fill(a.body);
    li.append(b, p);
    box.append(li);
  }
}
