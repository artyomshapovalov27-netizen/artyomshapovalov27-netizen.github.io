// Сайт → описание бизнеса → тексты → проверка → точечное исправление ошибок.
import { fromAd, generate, multiLangSchema, SCHEMAS, toAd } from "./gemini.js";
import { PLATFORMS } from "./specs.js";
import { validateAd, validateAll } from "./validator.js";

const LANG_FOR_PROMPT = { ru: "русском", kk: "казахском (кириллица)" };
const MAX_FIX_ROUNDS = 2;

const SYSTEM = `Ты — senior-копирайтер по performance-рекламе для рынка Казахстана. Пишешь объявления для Google Ads, Яндекс Директа, Instagram и Facebook.

Правила:
- Используй только факты из описания бизнеса. Не придумывай цены, скидки, сроки, гарантии и цифры, которых там нет.
- Цены — только в тенге (₸).
- Не используй превосходную степень и «№1» («лучший», «самый дешёвый», «ең үздік») — это нарушает Закон РК «О рекламе».
- Строго соблюдай лимиты символов: считай символы, включая пробелы и знаки препинания. Лучше короче лимита, чем длиннее.
- В поисковых объявлениях: без эмодзи, без слов целиком заглавными буквами, без «!!», без телефонов. В заголовках Google — без «!».
- Пиши под цель кампании, с конкретной выгодой и призывом к действию. Варианты должны отличаться по смыслу, а не только порядком слов.
- Казахская версия — естественный литературный казахский язык (кириллица), а не дословный перевод русской. Названия брендов не переводи.
- Учитывай город и регион, если они указаны.`;

const ANALYZE_SYSTEM = `Ты — маркетолог-аналитик. Изучи сайт по ссылке (открой страницу), рекламный креатив, если он приложен, и пожелания рекламодателя. Составь описание бизнеса для рекламы в Казахстане.

Формат ответа — обычный текст:
САЙТ: ПРОЧИТАН или САЙТ: НЕДОСТУПЕН (если страницу открыть не удалось)
Компания:
Что продаётся:
Целевая аудитория:
Преимущества:
Главное УТП:
Цены и акции (только то, что написано на сайте, с цитатой):
География:
Тон бренда:
Ключевые запросы:
Креатив (что изображено, текст на изображении дословно):
Чувствительная категория (нет / медицина / финансы / алкоголь / табак / азартные игры / другое):

Не придумывай факты. Если чего-то нет на сайте, так и напиши.`;

function specForPrompt(platform) {
  const p = PLATFORMS[platform];
  const lines = [p.title];
  for (const [name, f] of Object.entries(p.fields)) {
    const parts = [`до ${f.max_len} символов`];
    if (f.recommended) parts.push(`рекомендуется до ${f.recommended}`);
    if ("max_count" in f) parts.push(`вариантов: ${f.min_count || 0}–${f.max_count}`);
    if (f.group_max_len) parts.push(`сумма длин первых 4 до ${f.group_max_len}`);
    lines.push(`- ${name} (${f.label}): ${parts.join(", ")}`);
  }
  return lines.join("\n");
}

const imageParts = (image) => (image ? [{ inlineData: { mimeType: image.mime, data: image.base64 } }] : []);

/** Шаг 1. Описание бизнеса. Gemini сам открывает сайт (инструмент url_context). */
export async function analyze(key, { url, siteText, image, extra }) {
  const text = [
    `Ссылка на сайт: ${url}`,
    siteText ? `Текст сайта, вставленный вручную:\n${siteText}` : "",
    extra ? `Пожелания рекламодателя: ${extra}` : "",
    image ? "Изображение выше — рекламный креатив." : "Креатив не загружен.",
  ].filter(Boolean).join("\n\n");
  const res = await generate(key, {
    system: ANALYZE_SYSTEM,
    parts: [...imageParts(image), { text }],
    tools: url ? [{ urlContext: {} }] : null,
  });
  const fetched = res.urlMeta.some((m) => /SUCCESS/.test(m.urlRetrievalStatus || ""));
  const saysUnavailable = /САЙТ:\s*НЕДОСТУПЕН/i.test(res.text);
  // Сайт считаем прочитанным, только если Gemini подтвердил загрузку страницы (или текст вставлен вручную)
  return { brief: res.text, siteRead: !!siteText || (fetched && !saysUnavailable) };
}

async function generatePlatform(key, platform, langs, ctx) {
  const text = [
    `<описание_бизнеса>\n${ctx.brief}\n</описание_бизнеса>`,
    `Посадочная страница: ${ctx.url}\nЦель кампании: ${ctx.goal}` + (ctx.extra ? `\nПожелания: ${ctx.extra}` : ""),
    ctx.image ? "Изображение выше — креатив, тексты должны с ним сочетаться." : "",
    `Требования площадки:\n${specForPrompt(platform)}`,
    `Напиши тексты на языках: ${langs.map((l) => LANG_FOR_PROMPT[l]).join(", ")}. Ключ ответа — код языка (${langs.join(", ")}).`,
  ].filter(Boolean).join("\n\n");
  const { json } = await generate(key, {
    system: SYSTEM, parts: [...imageParts(ctx.image), { text }], schema: multiLangSchema(platform, langs),
  });
  return langs.map((l) => toAd(platform, l, json[l] || {}));
}

async function fixAd(key, ad, errors, ctx) {
  const problems = errors.map((i) => `- ${i.field}${i.index != null ? `[${i.index}]` : ""}: ${i.message}`).join("\n");
  const text = [
    `<описание_бизнеса>\n${ctx.brief}\n</описание_бизнеса>`,
    `Требования площадки:\n${specForPrompt(ad.platform)}`,
    `Текущие тексты на ${LANG_FOR_PROMPT[ad.lang]} языке:\n${JSON.stringify(fromAd(ad), null, 2)}`,
    `Валидатор нашёл ошибки:\n${problems}`,
    "Исправь только поля с ошибками, остальные верни без изменений. Если текст длиннее лимита — сократи по смыслу, а не обрезай.",
  ].join("\n\n");
  const { json } = await generate(key, { system: SYSTEM, parts: [{ text }], schema: SCHEMAS[ad.platform] });
  return toAd(ad.platform, ad.lang, json);
}

/** Берём из исправленной версии только поля с ошибками: удачные тексты модель не трогает. */
export function merge(oldAd, newAd, badFields) {
  const bad = new Set(badFields);
  if (bad.has("sitelinks") || bad.has("sitelink_descriptions")) { bad.add("sitelinks"); bad.add("sitelink_descriptions"); }
  const fields = { ...oldAd.fields };
  for (const f of bad) if (f in newAd.fields) fields[f] = newAd.fields[f];
  return { ...oldAd, fields, cta: bad.has("cta") ? newAd.cta : oldAd.cta };
}

/** Полный запуск. onStep(текст) — для индикатора прогресса. */
export async function run(key, { url, siteText, image, platforms, langs, goal, extra }, onStep = () => {}) {
  const warnings = [];
  onStep("Изучаю сайт и креатив…");
  const { brief, siteRead } = await analyze(key, { url, siteText, image, extra });
  if (!siteRead && !siteText) {
    if (!image && !extra) throw new Error("Не удалось прочитать сайт. Вставьте текст сайта вручную в поле «Текст сайта».");
    warnings.push("Сайт прочитать не удалось: тексты написаны по креативу и пожеланиям. Для точности вставьте текст сайта вручную.");
  }
  const cat = brief.match(/Чувствительная категория[^:\n]*:\s*([^\n]+)/i)?.[1]?.trim();
  if (cat && !/^нет(?!\p{L})/iu.test(cat)) warnings.push(`Чувствительная категория товара: ${cat}. Проверьте ограничения Закона РК «О рекламе» и правила площадок.`);

  const ctx = { brief, url, goal, extra, image };
  onStep("Пишу тексты…");
  let ads = (await Promise.all(platforms.map((p) => generatePlatform(key, p, langs, ctx)))).flat();

  let rounds = 0;
  for (let r = 1; r <= MAX_FIX_ROUNDS; r++) {
    const toFix = ads.map((ad, i) => [i, ad, validateAd(ad).filter((x) => x.severity === "error")]).filter(([, , e]) => e.length);
    if (!toFix.length) break;
    rounds = r;
    onStep(`Исправляю ошибки (раунд ${r})…`);
    const fixed = await Promise.allSettled(toFix.map(([, ad, errs]) => fixAd(key, ad, errs, ctx)));
    fixed.forEach((res, k) => {
      const [i, oldAd, errs] = toFix[k];
      if (res.status === "fulfilled") ads[i] = merge(oldAd, res.value, errs.map((e) => e.field));
    });
  }
  return { ads, issues: validateAll(ads), warnings, fixRounds: rounds, brief };
}
