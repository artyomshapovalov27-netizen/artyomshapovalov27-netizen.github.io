// Интерфейс генератора.
import { GeminiError, resetModel } from "./gemini.js";
import { run } from "./pipeline.js";
import { LANG_NAMES, PLATFORMS } from "./specs.js";
import { textLen, validateAll } from "./validator.js";

const KEY_STORAGE = "adgen_gemini_key";
const DEFAULT_PLATFORMS = ["google_rsa", "yandex_tgo", "meta_ads"];
const state = { ads: [], issues: [], warnings: [] };
const $ = (s) => document.querySelector(s);

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  for (const c of children.flat()) node.append(c instanceof Node ? c : document.createTextNode(c ?? ""));
  return node;
}

function toast(msg, isError = false) {
  const t = $("#toast");
  t.textContent = msg; t.className = isError ? "error" : ""; t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), isError ? 9000 : 1500);
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const t = el("textarea", {}, text);
    document.body.append(t); t.select(); document.execCommand("copy"); t.remove();
  }
  toast("Скопировано");
}

// ---------- Ключ ----------
const getKey = () => localStorage.getItem(KEY_STORAGE) || "";
function showKeyBox(show) { $("#keyBox").hidden = !show; if (show) $("#keyInput").focus(); }
$("#keyBtn").addEventListener("click", () => showKeyBox($("#keyBox").hidden));
$("#keySave").addEventListener("click", () => {
  const k = $("#keyInput").value.trim();
  if (!k) return toast("Вставьте ключ", true);
  localStorage.setItem(KEY_STORAGE, k);
  $("#keyInput").value = "";
  resetModel();
  showKeyBox(false);
  toast("Ключ сохранён в этом браузере");
});
$("#keyDelete").addEventListener("click", () => {
  localStorage.removeItem(KEY_STORAGE);
  toast("Ключ удалён из браузера");
});
if (!getKey()) showKeyBox(true);

// ---------- Форма ----------
const pc = $("#platformChecks");
for (const [id, p] of Object.entries(PLATFORMS)) {
  pc.append(el("label", {}, el("input", { type: "checkbox", name: "platforms", value: id,
    checked: DEFAULT_PLATFORMS.includes(id) ? "checked" : false }), " " + p.short));
}

$("[name=image]").addEventListener("change", (e) => {
  const f = e.target.files[0];
  const img = $("#preview");
  if (f) { img.src = URL.createObjectURL(f); img.hidden = false; } else img.hidden = true;
});

/** Уменьшаем картинку до 1568 px по длинной стороне и проверяем размеры под форматы площадок. */
async function readImage(file, platforms) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1568 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const base64 = canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
  const warnings = [];
  for (const pid of platforms) {
    for (const fmt of PLATFORMS[pid].images || []) {
      const target = fmt.ratio[0] / fmt.ratio[1];
      const [cw, ch] = bmp.width / bmp.height > target
        ? [Math.round(bmp.height * target), bmp.height] : [bmp.width, Math.round(bmp.width / target)];
      if (cw < fmt.min[0] || ch < fmt.min[1])
        warnings.push(`${PLATFORMS[pid].short}, формат ${fmt.name}: после кадрирования ${cw}×${ch}, нужно минимум ${fmt.min[0]}×${fmt.min[1]}`);
    }
  }
  return { image: { mime: "image/jpeg", base64 }, warnings };
}

$("#runForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const key = getKey();
  if (!key) { showKeyBox(true); return toast("Сначала сохраните ключ Gemini", true); }
  const form = new FormData(e.target);
  const platforms = form.getAll("platforms");
  const langs = form.getAll("langs");
  if (!platforms.length) return toast("Выберите хотя бы одну площадку", true);
  if (!langs.length) return toast("Выберите хотя бы один язык", true);
  let url = form.get("url").trim();
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;

  const btn = $("#runBtn");
  btn.disabled = true;
  const step = (t) => ($("#progress").textContent = t + " Обычно это занимает 30–90 секунд.");
  try {
    let image = null, imgWarnings = [];
    const file = form.get("image");
    if (file && file.size) ({ image, warnings: imgWarnings } = await readImage(file, platforms));
    const res = await run(key, {
      url, siteText: form.get("siteText").trim(), image, platforms, langs,
      goal: form.get("goal"), extra: form.get("extra").trim(),
    }, step);
    state.ads = res.ads; state.issues = res.issues; state.warnings = [...res.warnings, ...imgWarnings];
    render();
  } catch (err) {
    toast(err instanceof GeminiError || err instanceof Error ? err.message : String(err), true);
    if (/Ключ/.test(err.message)) showKeyBox(true);
  }
  $("#progress").textContent = "";
  btn.disabled = false;
});

// ---------- Результат ----------
function counter(value, spec) {
  const n = textLen(value);
  const c = el("span", { class: "count" }, `${n}/${spec.max_len}`);
  if (n > spec.max_len) c.classList.add("over");
  else if (spec.recommended && n > spec.recommended) c.classList.add("rec");
  return c;
}

function adAsText(ad) {
  const p = PLATFORMS[ad.platform];
  const lines = [];
  for (const [field, spec] of Object.entries(p.fields)) {
    const v = ad.fields[field];
    const items = (Array.isArray(v) ? v : [v]).filter(Boolean);
    if (!items.length) continue;
    lines.push(`${spec.label}:`, ...items.map((x) => (items.length > 1 ? `— ${x}` : x)), "");
  }
  if (ad.cta) lines.push(`Кнопка: ${p.cta_options?.[ad.cta] || ad.cta}`);
  return lines.join("\n").trim();
}

function renderAd(i) {
  const ad = state.ads[i];
  const p = PLATFORMS[ad.platform];
  const box = el("div", { class: "adlang", "data-ad": i },
    el("div", { class: "lang-head" }, el("h3", {}, LANG_NAMES[ad.lang] || ad.lang),
      el("button", { type: "button", class: "secondary small", onclick: () => copy(adAsText(ad)) }, "Копировать всё")));
  for (const [field, spec] of Object.entries(p.fields)) {
    const value = ad.fields[field];
    const isList = Array.isArray(value);
    const items = isList ? value : [value ?? ""];
    if (!items.some((x) => x)) { box.append(el("div", { "data-field": field }, el("div", { class: "issues" }))); continue; }
    const wrap = el("div", { class: "field", "data-field": field },
      el("div", { class: "fname" }, spec.label + (isList ? ` (${items.length})` : "")));
    items.forEach((v, idx) => {
      const input = spec.max_len > 255 ? el("textarea", { rows: 5 }) : el("input", { type: "text" });
      input.value = v || "";
      let cnt = counter(v, spec);
      input.addEventListener("input", () => {
        if (isList) ad.fields[field][idx] = input.value; else ad.fields[field] = input.value;
        const next = counter(input.value, spec);
        cnt.replaceWith(next); cnt = next;
        state.issues = validateAll(state.ads);
        renderIssues();
      });
      wrap.append(el("div", { class: "item" }, input, cnt,
        el("button", { type: "button", class: "icon", title: "Копировать", onclick: () => copy(input.value) }, "⧉")));
    });
    wrap.append(el("div", { class: "issues" }));
    box.append(wrap);
  }
  if (ad.cta) box.append(el("div", { class: "field" }, el("div", { class: "fname" }, "Кнопка"), p.cta_options?.[ad.cta] || ad.cta));
  return box;
}

function render() {
  const root = $("#ads");
  root.replaceChildren();
  const byPlatform = {};
  state.ads.forEach((ad, i) => (byPlatform[ad.platform] ||= []).push(i));
  for (const [pid, idxs] of Object.entries(byPlatform)) {
    root.append(el("div", { class: "box platform" }, el("h2", {}, PLATFORMS[pid].title),
      el("div", { class: "langs" }, idxs.map(renderAd))));
  }
  renderIssues();
  $("#results").hidden = false;
  $("#results").scrollIntoView({ behavior: "smooth" });
}

function renderIssues() {
  document.querySelectorAll(".issues").forEach((n) => n.replaceChildren());
  let errors = 0, warnings = 0;
  const general = [];
  for (const iss of state.issues) {
    iss.severity === "error" ? errors++ : warnings++;
    const i = state.ads.findIndex((a) => a.platform === iss.platform && a.lang === iss.lang);
    const target = document.querySelector(`[data-ad="${i}"] [data-field="${iss.field}"] .issues`);
    const text = (iss.index != null ? `№${iss.index + 1}: ` : "") + iss.message;
    if (target) target.append(el("div", { class: `issue ${iss.severity}` }, text));
    else general.push(el("div", { class: `issue ${iss.severity}` }, `${PLATFORMS[iss.platform]?.short || iss.platform}: ${iss.message}`));
  }
  $("#summary").replaceChildren(
    el("strong", { class: errors ? "bad" : "ok" },
      errors ? `Ошибок: ${errors}. Поправьте выделенные поля.` : "Все тексты проходят проверку площадок."),
    warnings ? ` Предупреждений: ${warnings}.` : "", ...general,
    ...state.warnings.map((w) => el("div", { class: "issue warning" }, w)));
}
