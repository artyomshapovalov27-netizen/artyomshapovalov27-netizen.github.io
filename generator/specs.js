// Технические требования площадок и правила по законодательству РК.
// ВАЖНО: площадки меняют лимиты. Сверяйте значения со справкой (ссылки в source).
//
// max_len — жёсткий лимит (ошибка); recommended — рекомендуемая длина (предупреждение);
// min_count / max_count — сколько вариантов нужно / допускается; rules — правила валидатора.

export const PLATFORMS = {
  google_rsa: {
    title: "Google Ads — адаптивное поисковое объявление",
    short: "Google — поиск",
    source: "https://support.google.com/google-ads/answer/7684791",
    fields: {
      headlines: { label: "Заголовки", max_len: 30, min_count: 3, max_count: 15,
        rules: ["no_exclamation", "no_emoji", "no_repeated_punct", "no_caps_words", "no_phone", "unique_items"] },
      descriptions: { label: "Описания", max_len: 90, min_count: 2, max_count: 4,
        rules: ["max_one_exclamation", "no_emoji", "no_repeated_punct", "no_caps_words", "no_phone", "unique_items"] },
      path1: { label: "Путь 1", max_len: 15, optional: true, rules: ["no_spaces", "no_emoji"] },
      path2: { label: "Путь 2", max_len: 15, optional: true, rules: ["no_spaces", "no_emoji"] },
    },
  },
  google_pmax: {
    title: "Google Ads — Performance Max",
    short: "Google — Performance Max",
    source: "https://support.google.com/google-ads/answer/10724896",
    fields: {
      headlines: { label: "Заголовки", max_len: 30, min_count: 3, max_count: 15,
        rules: ["no_exclamation", "no_emoji", "no_repeated_punct", "no_caps_words", "no_phone", "unique_items"] },
      long_headlines: { label: "Длинные заголовки", max_len: 90, min_count: 1, max_count: 5,
        rules: ["max_one_exclamation", "no_emoji", "no_repeated_punct", "no_caps_words", "no_phone", "unique_items"] },
      descriptions: { label: "Описания", max_len: 90, min_count: 2, max_count: 5, one_item_max_len: 60,
        rules: ["max_one_exclamation", "no_emoji", "no_repeated_punct", "no_caps_words", "no_phone", "unique_items"] },
      business_name: { label: "Название компании", max_len: 25, rules: ["no_emoji"] },
    },
    images: [
      { name: "горизонтальный", ratio: [1.91, 1], min: [600, 314] },
      { name: "квадрат", ratio: [1, 1], min: [300, 300] },
      { name: "вертикальный", ratio: [4, 5], min: [480, 600] },
    ],
  },
  yandex_tgo: {
    title: "Яндекс Директ — текстово-графическое объявление / ЕПК",
    short: "Яндекс Директ",
    source: "https://yandex.ru/support/direct/ru/products-text-ads/requirements",
    // Считаем все символы, включая знаки препинания: строже, чем площадка, зато наверняка пройдёт.
    max_word_len: 22,
    fields: {
      title1: { label: "Заголовок 1", max_len: 56,
        rules: ["no_emoji", "no_repeated_punct", "no_caps_words", "word_len", "max_one_exclamation"] },
      title2: { label: "Заголовок 2", max_len: 30,
        rules: ["no_emoji", "no_repeated_punct", "no_caps_words", "word_len", "max_one_exclamation"] },
      text: { label: "Текст", max_len: 81,
        rules: ["no_emoji", "no_repeated_punct", "no_caps_words", "word_len", "max_one_exclamation"] },
      display_link: { label: "Отображаемая ссылка", max_len: 20, optional: true, rules: ["no_spaces", "no_emoji"] },
      sitelinks: { label: "Быстрые ссылки", max_len: 30, max_count: 8, group_max_len: 66,
        rules: ["no_emoji", "unique_items"] },
      sitelink_descriptions: { label: "Описания быстрых ссылок", max_len: 60, max_count: 8, rules: ["no_emoji"] },
      callouts: { label: "Уточнения", max_len: 25, max_count: 50, rules: ["no_emoji", "unique_items"] },
    },
    images: [
      { name: "квадрат", ratio: [1, 1], min: [450, 450] },
      { name: "4:3", ratio: [4, 3], min: [600, 450] },
      { name: "широкий 16:9", ratio: [16, 9], min: [1080, 607] },
    ],
  },
  meta_ads: {
    title: "Instagram / Facebook — реклама",
    short: "Instagram/Facebook — реклама",
    source: "https://www.facebook.com/business/ads-guide",
    fields: {
      primary_texts: { label: "Основной текст", max_len: 2200, recommended: 125, min_count: 1, max_count: 5,
        rules: ["hashtags_max"] },
      headlines: { label: "Заголовок", max_len: 255, recommended: 40, min_count: 1, max_count: 5, rules: ["unique_items"] },
      descriptions: { label: "Описание", max_len: 255, recommended: 30, max_count: 5, rules: [] },
    },
    cta_options: {
      LEARN_MORE: "Подробнее", SHOP_NOW: "В магазин", SIGN_UP: "Зарегистрироваться", CONTACT_US: "Связаться с нами",
      BOOK_NOW: "Забронировать", ORDER_NOW: "Заказать", GET_OFFER: "Получить предложение", SUBSCRIBE: "Подписаться",
      APPLY_NOW: "Подать заявку", CALL_NOW: "Позвонить", SEND_WHATSAPP_MESSAGE: "Написать в WhatsApp",
    },
    images: [
      { name: "квадрат", ratio: [1, 1], min: [600, 600] },
      { name: "4:5", ratio: [4, 5], min: [600, 750] },
      { name: "Stories/Reels 9:16", ratio: [9, 16], min: [600, 1067] },
    ],
  },
  meta_post: {
    title: "Instagram / Facebook — органический пост",
    short: "Instagram/Facebook — пост",
    source: "https://help.instagram.com/",
    fields: {
      caption: { label: "Текст поста", max_len: 2200, recommended: 300, rules: ["hashtags_max"] },
      hashtags: { label: "Хэштеги", max_len: 100, max_count: 30, rules: ["unique_items"] },
    },
  },
};

// Границы слова с учётом кириллицы и казахских букв (в JS \b работает только с латиницей)
const L = "\\p{L}\\p{N}_";
const W = (body) => new RegExp(`(?<![${L}])(?:${body})(?![${L}])`, "iu");
const S = (body) => new RegExp(`(?<![${L}])(?:${body})`, "iu"); // начало слова, окончание любое

// Стартовый список для предупреждений, не юридическая экспертиза. Проверьте с юристом.
export const KZ_RULES = [
  {
    id: "superlatives", severity: "warning",
    message: "Превосходная степень или «№1» без подтверждения — риск по Закону РК «О рекламе» и отказа в модерации.",
    patterns: [
      W("лучш(ий|ая|ее|ие|его|ую|их|им)"),
      S("сам(ый|ая|ое|ые)\\s+(лучш|дешев|дешёв|быстр|надежн|надёжн|выгодн|качествен)"),
      /№\s?1(?!\d)/u,
      W("номер\\s+один"),
      S("ең\\s+(үздік|жақсы|арзан|тез|сапалы)"),
      S("бірінші\\s+орын"),
    ],
  },
  {
    id: "guarantees", severity: "warning",
    message: "Абсолютные обещания («100% гарантия», «навсегда») требуют подтверждения.",
    patterns: [/100\s?%\s*(гарант|результат|эффект)/iu, S("гарантир\\p{L}*\\s+результат"), W("навсегда"), W("мәңгі")],
  },
  {
    id: "foreign_currency", severity: "warning",
    message: "Цены в рекламе для Казахстана указывайте в тенге (₸).",
    patterns: [/\$\s?\d/u, /\d\s?\$/u, /\d\s?(usd|eur|руб|₽|€)/iu, S("доллар")],
  },
  {
    id: "alcohol", severity: "error",
    message: "Реклама алкогольной продукции в РК запрещена.",
    patterns: [S("алкогол|водк|коньяк"), W("вин(о|а|ом)|пив(о|а|ом)|виски|арақ|сыра|шарап")],
  },
  {
    id: "tobacco", severity: "error",
    message: "Реклама табака и никотинсодержащей продукции в РК запрещена.",
    patterns: [S("сигарет|табак|вейп|кальян|никотин|темекі")],
  },
  {
    id: "medical_claims", severity: "warning",
    message: "Медицинские обещания (лечение, излечение) — особые требования к рекламе медуслуг и препаратов.",
    patterns: [S("вылеч|излеч|емдейді|сауықтыр"), W("лечит"), S("избав\\p{L}+\\s+от\\s+болезн")],
  },
  {
    id: "financial_claims", severity: "warning",
    message: "Финансовые услуги: обещания доходности и «без отказа» требуют раскрытия условий.",
    patterns: [S("без\\s+отказ"), S("гарантирован\\p{L}*\\s+доход"), S("доходност\\p{L}*\\s+\\d")],
  },
];

export const REQUIRED_LANGS = ["kk", "ru"]; // Закон РК «О рекламе»: казахский и русский
export const LANG_NAMES = { ru: "Русский", kk: "Қазақша" };
