// Запросы к Google Gemini прямо из браузера. Ключ пользователя хранится только в его браузере.
import { PLATFORMS } from "./specs.js";

const API = "https://generativelanguage.googleapis.com/v1beta";
const FALLBACK_MODEL = "gemini-2.5-flash";
let cachedModel = null;

export class GeminiError extends Error {}

async function request(key, path, body) {
  let r;
  try {
    r = await fetch(`${API}/${path}`, {
      method: body ? "POST" : "GET",
      headers: { "x-goog-api-key": key, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new GeminiError("Не удалось связаться с Gemini. Проверьте интернет.");
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = data?.error?.message || r.statusText;
    const reason = JSON.stringify(data?.error?.details || "");
    if (r.status === 429) throw new GeminiError("Исчерпан лимит бесплатного тарифа Gemini. Подождите минуту (или до завтра, если кончился дневной лимит).");
    if (reason.includes("API_KEY_INVALID") || /api key/i.test(msg)) throw new GeminiError("Ключ Gemini не подходит. Проверьте его в настройках.");
    if (/location is not supported/i.test(msg)) throw new GeminiError("Gemini API недоступен в вашем регионе.");
    throw new GeminiError(`Ошибка Gemini (${r.status}): ${msg}`);
  }
  return data;
}

const version = (name) => (name.match(/\d+/g) || []).slice(0, 2).map(Number);
const newer = (a, b) => { const [x, y] = [version(a), version(b)]; return x[0] - y[0] || (x[1] || 0) - (y[1] || 0); };

/** Самая новая модель Gemini Flash, доступная по ключу (они есть в бесплатном тарифе). */
export async function pickModel(key) {
  if (cachedModel) return cachedModel;
  try {
    const data = await request(key, "models?pageSize=200");
    const names = (data.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
      .map((m) => m.name.replace(/^models\//, ""))
      .filter((n) => /^gemini-\d+(\.\d+)?-flash$/.test(n));
    cachedModel = names.sort(newer).pop() || FALLBACK_MODEL;
  } catch (e) {
    if (e instanceof GeminiError && /Ключ|лимит|регион/.test(e.message)) throw e;
    cachedModel = FALLBACK_MODEL;
  }
  return cachedModel;
}

export function resetModel() { cachedModel = null; }

/** Один запрос. parts — массив {text} / {inlineData}. schema — JSON-схема ответа или null. */
export async function generate(key, { system, parts, schema = null, tools = null }) {
  const model = await pickModel(key);
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts }],
    generationConfig: { maxOutputTokens: 16000 },
  };
  if (schema) Object.assign(body.generationConfig, { responseMimeType: "application/json", responseSchema: schema });
  if (tools) body.tools = tools;
  const data = await request(key, `models/${model}:generateContent`, body);
  const cand = data.candidates?.[0];
  const text = (cand?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join("");
  if (!text) {
    const why = cand?.finishReason || data.promptFeedback?.blockReason || "пустой ответ";
    throw new GeminiError(`Нейросеть не дала ответа (${why}). Попробуйте ещё раз.`);
  }
  if (!schema) return { text, urlMeta: cand.urlContextMetadata?.urlMetadata || [] };
  try {
    return { json: JSON.parse(text) };
  } catch {
    throw new GeminiError("Ответ нейросети не удалось разобрать, попробуйте ещё раз.");
  }
}

// ---------- Схемы ответа для каждой площадки ----------
const str = (description) => ({ type: "string", description });
const arr = (description) => ({ type: "array", items: { type: "string" }, description });
const obj = (properties) => ({ type: "object", properties, required: Object.keys(properties), propertyOrdering: Object.keys(properties) });

export const SCHEMAS = {
  google_rsa: obj({
    headlines: arr("Ровно 15 заголовков, каждый до 30 символов"),
    descriptions: arr("Ровно 4 описания, каждое до 90 символов"),
    path1: str("Путь 1 в отображаемом URL, до 15 символов, без пробелов"),
    path2: str("Путь 2, до 15 символов, без пробелов"),
  }),
  google_pmax: obj({
    headlines: arr("10–15 заголовков, каждый до 30 символов"),
    long_headlines: arr("5 длинных заголовков до 90 символов"),
    descriptions: arr("5 описаний до 90 символов, первое — до 60"),
    business_name: str("Название компании до 25 символов"),
  }),
  yandex_tgo: obj({
    title1: str("Заголовок 1, до 56 символов"),
    title2: str("Заголовок 2, до 30 символов"),
    text: str("Текст объявления, до 81 символа"),
    display_link: str("Отображаемая ссылка, до 20 символов, без пробелов, слова через дефис"),
    sitelinks: { type: "array", description: "4 быстрые ссылки; сумма длин заголовков до 66",
      items: obj({ title: str("До 30 символов"), description: str("До 60 символов") }) },
    callouts: arr("4–6 уточнений, каждое до 25 символов"),
  }),
  meta_ads: obj({
    primary_texts: arr("3 варианта основного текста; главное — в первых 125 символах"),
    headlines: arr("3 заголовка до 40 символов"),
    descriptions: arr("2 описания до 30 символов"),
    cta: { type: "string", enum: Object.keys(PLATFORMS.meta_ads.cta_options), description: "Кнопка действия" },
  }),
  meta_post: obj({
    caption: str("Текст поста до 2200 символов, с абзацами и уместными эмодзи"),
    hashtags: arr("5–15 хэштегов с символом #"),
  }),
};

export function multiLangSchema(platform, langs) {
  return obj(Object.fromEntries(langs.map((l) => [l, SCHEMAS[platform]])));
}

/** Ответ модели → объявление в общем виде { platform, lang, fields, cta }. */
export function toAd(platform, lang, out) {
  const fields = { ...out };
  const cta = fields.cta || null;
  delete fields.cta;
  if (platform === "yandex_tgo") {
    const links = fields.sitelinks || [];
    fields.sitelinks = links.map((s) => s.title || "");
    fields.sitelink_descriptions = links.map((s) => s.description || "");
  }
  return { platform, lang, fields, cta };
}

/** Объявление → вид, в котором его понимает модель (для исправления). */
export function fromAd(ad) {
  const out = { ...ad.fields };
  if (ad.platform === "yandex_tgo") {
    const d = out.sitelink_descriptions || [];
    out.sitelinks = (out.sitelinks || []).map((t, i) => ({ title: t, description: d[i] || "" }));
    delete out.sitelink_descriptions;
  }
  if (ad.cta) out.cta = ad.cta;
  return out;
}
