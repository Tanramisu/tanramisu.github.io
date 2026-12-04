import lexicon from './lexicon.js';
import { resolveLocale, supportedLocales } from './locale.js';

const technical = {
  en: ['Technical', 'Privacy'], 'zh-CN': ['技术', '隐私'], 'zh-TW': ['技術', '隱私'],
  ja: ['技術', 'プライバシー'], de: ['Technik', 'Datenschutz'], fr: ['Technique', 'Confidentialité'],
  es: ['Tecnología', 'Privacidad'], ko: ['기술', '개인정보'],
};
const languages = ['English', '简体中文', '繁體中文', '日本語', 'Deutsch', 'Français', 'Español', '한국어'];
const productOrigins = ['https://tanramisu.com', 'https://data.tanramisu.com', 'https://clean.tanramisu.com'];
const site = document.body.dataset.site;
const language = document.querySelector('#language');
const browser = navigator.languages?.[0] ?? navigator.language;
const params = new URLSearchParams(location.search);
const valid = (val) => supportedLocales.includes(val) ? val : undefined;

function stored() {
  try { return valid(localStorage.getItem('tanramisu-language')); } catch { return undefined; }
}
function remember(value) {
  try { localStorage.setItem('tanramisu-language', value); } catch {}
}
const initial = valid(params.get('lang'));
if (initial) remember(initial);
let edge;
let preferred = initial ?? stored();

for (const [index, value] of supportedLocales.entries()) {
  if ([...language.options].some((option) => option.value === value)) continue;
  const option = new Option(languages[index], value);
  language.add(option);
}

export function message(path, fallback = '') {
  return path.split('.').reduce((value, key) => value?.[key], lexicon[document.documentElement.lang]) ?? fallback;
}

function translate() {
  const region = edge?.country ?? edge?.region ?? edge?.countryCode;
  const edgeLanguage = valid(edge?.uiLocale ?? edge?.language ?? edge?.locale);
  const locale = resolveLocale({ cfIPCountry: region, language: browser, preferredLocale: preferred ?? edgeLanguage, currency: edge?.currency });
  const lang = locale.uiLocale;
  document.documentElement.lang = lang;
  document.documentElement.dataset.formatLocale = locale.formatLocale;
  language.value = lang;
  const nav = lexicon[lang].nav;
  const labels = [...technical[lang], nav.pricing, `${nav.signIn} / ${nav.account}`, nav.language];
  document.querySelectorAll('[data-nav]').forEach((item) => {
    const label = labels[Number(item.dataset.nav)];
    if (item === language) item.setAttribute('aria-label', label);
    else item.textContent = label;
  });
  document.querySelectorAll('[data-i18n]').forEach((item) => {
    item.textContent = item.getAttribute('data-' + lang.toLowerCase()) ??
      (lang === 'zh-TW' ? item.getAttribute('data-zh-cn') : null) ?? item.dataset.en;
  });
  document.querySelectorAll('[data-msg]').forEach((item) => {
    item.textContent = message(item.dataset.msg, item.textContent);
  });
  document.dispatchEvent(new Event('languagechange'));
}
translate();
language.addEventListener('change', () => {
  preferred = language.value;
  remember(preferred);
  translate();
});

document.addEventListener('click', (event) => {
  const anchor = event.target.closest('a[href]');
  if (!anchor || anchor.hasAttribute('download')) return;
  const url = new URL(anchor.href);
  if (productOrigins.includes(url.origin) && url.origin !== location.origin) {
    url.searchParams.set('lang', language.value);
    anchor.href = url.href;
  }
});

const origin = site === 'hub' && location.hostname === 'tanramisu.com' ? productOrigins[1] : location.origin;
export const geoRequest = site === 'clean' || !navigator.onLine
  ? Promise.resolve(null)
  : fetch(new URL('/api/geo', origin), { credentials: 'omit', signal: AbortSignal.timeout(3500) })
    .then((response) => response.ok ? response.json() : null).catch(() => null);
geoRequest.then((geo) => {
  if (!geo) return;
  edge = geo;
  translate();
});
