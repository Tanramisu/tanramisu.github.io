export const supportedLocales = Object.freeze([
  "en", "zh-CN", "zh-TW", "ja", "de", "fr", "es", "ko",
]);

const regions = {
  US: ["en-US", "USD"], GB: ["en-GB", "GBP"], CA: ["en-CA", "CAD"],
  AU: ["en-AU", "AUD"], NZ: ["en-NZ", "NZD"], SG: ["en-SG", "SGD"],
  CN: ["zh-Hans-CN", "CNY"], HK: ["zh-Hant-HK", "HKD"],
  MO: ["zh-Hant-MO", "MOP"], TW: ["zh-Hant-TW", "TWD"],
  JP: ["ja-JP", "JPY"], KR: ["ko-KR", "KRW"], IN: ["en-IN", "INR"],
  AT: ["de-AT"], BE: ["nl-BE"], BG: ["bg-BG"], CY: ["el-CY"],
  CZ: ["cs-CZ", "CZK"], DE: ["de-DE"], DK: ["da-DK", "DKK"],
  EE: ["et-EE"], ES: ["es-ES"], FI: ["fi-FI"], FR: ["fr-FR"],
  GR: ["el-GR"], HR: ["hr-HR"], HU: ["hu-HU", "HUF"], IE: ["en-IE"],
  IT: ["it-IT"], LT: ["lt-LT"], LU: ["fr-LU"], LV: ["lv-LV"], MT: ["mt-MT"],
  NL: ["nl-NL"], PL: ["pl-PL", "PLN"], PT: ["pt-PT"], RO: ["ro-RO", "RON"],
  SE: ["sv-SE", "SEK"], SI: ["sl-SI"], SK: ["sk-SK"],
  IS: ["is-IS", "ISK"], LI: ["de-LI", "CHF"], NO: ["nb-NO", "NOK"],
  CH: ["de-CH", "CHF"], BR: ["pt-BR", "BRL"], MX: ["es-MX", "MXN"],
  ID: ["id-ID", "IDR"], MY: ["ms-MY", "MYR"], TH: ["th-TH", "THB"],
  VN: ["vi-VN", "VND"], PH: ["en-PH", "PHP"],
};

const browserRegions = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
const noticeRegions = new Set(["AU", "NZ", "SG", "TW", "HK", "MO", "IN", "MX", "ID", "MY", "TH", "VN", "PH"]);

function parseLocale(tag) {
  if (typeof tag !== "string") return null;
  try {
    return new Intl.Locale(tag.trim());
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

function uiLocale(locale) {
  if (!locale) return null;
  if (locale.language === "zh") {
    return locale.maximize().script === "Hant" ? "zh-TW" : "zh-CN";
  }
  return supportedLocales.includes(locale.language) ? locale.language : null;
}

function countryCode(value) {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return /^[A-Z]{2}$/.test(code) && code !== "XX" && code !== "ZZ" &&
    browserRegions.of(code) ? code : null;
}

// Pass cfIPCountry only from a trusted Cloudflare edge or origin.
export function resolveLocale({
  cfIPCountry,
  language = globalThis.navigator?.language,
  preferredLocale,
  currency,
} = {}) {
  const browser = parseLocale(language);
  const preferred = parseLocale(preferredLocale);
  const edgeRegion = countryCode(cfIPCountry);
  const region = edgeRegion ?? countryCode(browser?.region) ?? "ZZ";
  const [regionalTag, regionalCurrency = "EUR"] = regions[region] ?? ["en-US", "USD"];
  const choice = [preferred, browser].find((locale) => uiLocale(locale));
  const hasRegion = region !== "ZZ";
  const formatLocale = choice
    ? (hasRegion ? new Intl.Locale(choice.baseName, { region }).toString() : choice.maximize().toString())
    : (browser && !edgeRegion ? browser.toString() : regionalTag);

  return {
    uiLocale: uiLocale(choice) ?? uiLocale(parseLocale(regionalTag)) ?? "en",
    formatLocale,
    region,
    displayCurrency: currency ?? regionalCurrency,
    cookieMode: cookieMode(edgeRegion),
  };
}

// Notice serves essential-cookie disclosures. Optional tracking uses its own consent controls.
export function cookieMode(region) {
  const code = countryCode(region);
  if (code === "US") return "opt-out";
  return noticeRegions.has(code) ? "notice" : "opt-in";
}

export function currencySymbol(currency, locale = "en-US") {
  return new Intl.NumberFormat(locale, { style: "currency", currency })
    .formatToParts(0).find((part) => part.type === "currency").value;
}

export function formatMoney(amount, currency, locale = "en-US") {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(amount);
}

export function formatDate(value, locale = "en-US", { timeZone = "UTC", dateStyle = "short" } = {}) {
  const dateOnly = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
  return new Intl.DateTimeFormat(locale, { dateStyle, timeZone: dateOnly ? "UTC" : timeZone })
    .format(new Date(value));
}

