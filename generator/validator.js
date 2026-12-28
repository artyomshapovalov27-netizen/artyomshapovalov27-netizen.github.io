// Детерминированная проверка текстов: нейросеть пишет, код проверяет.
import { KZ_RULES, PLATFORMS, REQUIRED_LANGS } from "./specs.js";

const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}\uFE0F\u200D]/u;
const REPEATED_PUNCT = /([!?.,:;])\1+/u;
const PHONE = /\+?\d[\d\s\-()]{8,}\d/u;
const CAPS_WORD = /(?<![\p{L}\p{N}])[A-ZА-ЯЁӘҒҚҢӨҰҮҺІ]{4,}(?![\p{L}\p{N}])/gu;
const HASHTAG = /#[\p{L}\p{N}_]+/gu;
const WORD = /[\p{L}\p{N}_-]+/gu;
const CAPS_WHITELIST = new Set(["ТОО", "ИП", "АО", "SEO", "CRM", "IT", "USB", "LED", "HD", "SUV", "VIP", "SALE", "ЖК", "ҚР", "РК"]);

/** Длина в символах: «ә» из двух кодовых точек считается одним символом. */
export const textLen = (s) => [...(s || "").normalize("NFC")].length;

function checkRules(push, value, rules, platform) {
  const has = (r) => rules.includes(r);
  if (has("no_exclamation") && value.includes("!")) push("error", "exclamation", "Восклицательный знак в заголовке запрещён");
  if (has("max_one_exclamation") && (value.match(/!/g) || []).length > 1)
    push("error", "exclamation", "Не больше одного восклицательного знака");
  if (has("no_emoji") && EMOJI.test(value)) push("error", "emoji", "Эмодзи не допускаются");
  if (has("no_repeated_punct") && REPEATED_PUNCT.test(value))
    push("error", "repeated_punct", "Повторяющиеся знаки препинания («!!», «...»)");
  if (has("no_caps_words")) {
    const bad = (value.match(CAPS_WORD) || []).filter((w) => !CAPS_WHITELIST.has(w));
    if (bad.length) push("error", "caps", `Слова целиком заглавными: ${bad.join(", ")}`);
  }
  if (has("no_phone") && PHONE.test(value))
    push("error", "phone", "Телефон в тексте объявления запрещён — используйте расширение «Звонок»");
  if (has("no_spaces") && value.trim().includes(" ")) push("error", "spaces", "Пробелы не допускаются");
  if (has("word_len")) {
    const max = platform.max_word_len || 22;
    const long = (value.match(WORD) || []).filter((w) => textLen(w) > max);
    if (long.length) push("error", "word_len", `Слово длиннее ${max} символов: ${long.join(", ")}`);
  }
  if (has("hashtags_max") && (value.match(HASHTAG) || []).length > 30) push("error", "hashtags", "Больше 30 хэштегов");
}

function checkKz(push, value) {
  for (const rule of KZ_RULES) {
    if (rule.patterns.some((p) => p.test(value))) push(rule.severity, `kz_${rule.id}`, rule.message);
  }
}

/** ad = { platform, lang, fields: {name: string | string[]}, cta? } */
export function validateAd(ad) {
  const platform = PLATFORMS[ad.platform];
  const issues = [];
  const add = (field, index, severity, code, message) =>
    issues.push({ platform: ad.platform, lang: ad.lang, field, index, severity, code, message });

  for (const [field, spec] of Object.entries(platform.fields)) {
    const raw = ad.fields[field];
    const rules = spec.rules || [];
    let values;
    if ("max_count" in spec) {
      const items = (Array.isArray(raw) ? raw : raw ? [raw] : []).filter((x) => x && x.trim());
      const min = spec.min_count || 0;
      if (items.length < min) add(field, null, "error", "min_count", `Нужно минимум ${min}, сейчас ${items.length}`);
      if (items.length > spec.max_count)
        add(field, null, "error", "max_count", `Допускается максимум ${spec.max_count}, сейчас ${items.length}`);
      if (rules.includes("unique_items")) {
        const seen = new Set();
        items.forEach((v, i) => {
          const key = v.trim().toLowerCase();
          if (seen.has(key)) add(field, i, "error", "duplicate", "Повторяющийся вариант");
          seen.add(key);
        });
      }
      if (spec.group_max_len) {
        const total = items.slice(0, 4).reduce((n, v) => n + textLen(v), 0);
        if (total > spec.group_max_len)
          add(field, null, "warning", "group_len",
            `Сумма длин первых 4 = ${total} > ${spec.group_max_len}: в объявлении покажутся не все`);
      }
      if (spec.one_item_max_len && items.length && !items.some((v) => textLen(v) <= spec.one_item_max_len))
        add(field, null, "error", "short_required", `Хотя бы один вариант должен быть не длиннее ${spec.one_item_max_len} символов`);
      values = items.map((v, i) => [i, v]);
    } else {
      const value = typeof raw === "string" ? raw : "";
      if (!value.trim()) {
        if (!spec.optional) add(field, null, "error", "empty", "Поле не заполнено");
        continue;
      }
      values = [[null, value]];
    }

    for (const [idx, value] of values) {
      const push = (sev, code, msg) => add(field, idx, sev, code, msg);
      const n = textLen(value);
      if (n > spec.max_len) push("error", "too_long", `${n} символов при лимите ${spec.max_len}`);
      else if (spec.recommended && n > spec.recommended)
        push("warning", "over_recommended", `${n} символов, рекомендуется до ${spec.recommended} — текст обрежется в показе`);
      checkRules(push, value, rules, platform);
      checkKz(push, value);
    }
  }
  if (platform.cta_options && ad.cta && !(ad.cta in platform.cta_options))
    add("cta", null, "error", "cta", `Неизвестная кнопка действия: ${ad.cta}`);
  return issues;
}

export function validateAll(ads) {
  const issues = ads.flatMap(validateAd);
  const byPlatform = {};
  for (const ad of ads) (byPlatform[ad.platform] ||= new Set()).add(ad.lang);
  for (const [platform, langs] of Object.entries(byPlatform)) {
    for (const lang of REQUIRED_LANGS) {
      if (!langs.has(lang))
        issues.push({ platform, lang, field: "*", index: null, severity: "warning", code: "kz_language",
          message: `Нет версии на языке «${lang}»: реклама в РК распространяется на казахском и русском` });
    }
  }
  return issues;
}
