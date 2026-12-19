// Testy kalkulačky: otevřou index.html v prohlížeči (Playwright/Chromium) a kontrolují výsledky a chování.
// Spuštění: npm test   (poprvé: npm install && npx playwright install chromium)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const JSQR_PATH = require.resolve('jsqr');

const PAGE = pathToFileURL(fileURLToPath(new URL('../index.html', import.meta.url))).href;
const WEB = 'https://esotericgrizzly.github.io/kalkulacka-finance-odpovedi/';
const QUESTIONS = ['mesicne', 'budu', 'jakdlouho', 'vynos', 'jednoraz', 'renta', 'narentu', 'stihnu', 'sporak', 'hypo'];

let browser;
const pageErrors = [];
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

/** Nová stránka v čistém kontextu (prázdné localStorage); schránka a tisk jsou nahrazené testovacími verzemi. */
async function open(url = PAGE, viewport = { width: 1280, height: 900 }, options = {}) {
  const context = await browser.newContext({ viewport, ...options });
  const page = await context.newPage();
  page.on('pageerror', e => pageErrors.push(e.message));
  await page.addInitScript(() => {
    window.__copied = null;
    window.print = () => {};
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: t => { window.__copied = t; return Promise.resolve(); } },
    });
  });
  await page.goto(url);
  return { context, page };
}

const norm = s => String(s).replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
const kc = v => norm(new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 0 }).format(Math.round(v)) + ' Kč');
const pick = (page, id) => page.click(`.q[data-q="${id}"]`);
const leadValue = async page => norm(await page.textContent('.tile.lead .tv'));
const answerText = async page => norm(await page.innerText('#a-say'));
const tileLabels = page => page.$$eval('.tile .tl', els => els.map(e => e.textContent));
async function typeValue(page, key, value, blur = false) {
  await page.fill(`#f-${key}`, String(value));
  if (blur) await page.locator(`#f-${key}`).blur();
}

// Nezávislé vzorce (měsíční připisování, platba na konci měsíce – stejné předpoklady, jaké uvádí patička kalkulačky).
const r = a => a / 1200;
const fvAnnuity = (p, a, n) => p * ((1 + r(a)) ** n - 1) / r(a);
const payment = (P, a, n) => P * r(a) / (1 - (1 + r(a)) ** -n);
const pvAnnuity = (w, a, n) => w * (1 - (1 + r(a)) ** -n) / r(a);

test('výchozí výsledky všech otázek odpovídají nezávislému výpočtu', async () => {
  const months = Math.ceil(Math.log((1e6 * r(6) + 3000) / 3000) / Math.log(1 + r(6)));
  let lo = 0, hi = 100;
  for (let i = 0; i < 100; i++) { const mid = (lo + hi) / 2; if (fvAnnuity(3000, mid, 180) < 1e6) lo = mid; else hi = mid; }
  const target = pvAnnuity(15000, 3, 240);
  const expected = {
    mesicne: kc(1e6 / fvAnnuity(1, 6, 180)),
    budu: kc(fvAnnuity(3000, 6, 180)),
    jakdlouho: `${Math.floor(months / 12)} let a ${months % 12} měsíců`,
    vynos: norm(lo.toLocaleString('cs-CZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' %'),
    jednoraz: kc(1e6 / (1 + r(6)) ** 180),
    renta: kc(payment(3e6, 6, 240)),
    narentu: kc(pvAnnuity(15000, 6, 240)),
    stihnu: kc(target * r(6) / ((1 + r(6)) ** 360 - 1)),
    sporak: kc(5e5 * (1 + 2.5 * 0.85 / 1200) ** 120 / 1.025 ** 10),
    hypo: kc(payment(4e6, 4.89, 360)),
  };
  assert.equal(expected.hypo, '21 205 Kč');
  const { context, page } = await open();
  for (const id of QUESTIONS) {
    await pick(page, id);
    assert.equal(await leadValue(page), expected[id], `otázka ${id}`);
  }
  await context.close();
});

test('ručně zadaná nula u doby nerozbije výpočet', async () => {
  const { context, page } = await open();
  for (const [id, key] of [['mesicne', 'doba'], ['hypo', 'dobaUveru'], ['renta', 'dobaRenty'], ['sporak', 'dobaUcet']]) {
    await pick(page, id);
    await typeValue(page, key, 0, true);
    const shown = (await page.$$eval('.tile .tv', els => els.map(e => e.textContent)).then(a => a.join(' '))) + (await answerText(page));
    assert.doesNotMatch(shown, /∞|NaN|Infinity|undefined/, `otázka ${id}`);
    assert.equal(await page.inputValue(`#f-${key}`), '1', `pole ${key} ukáže nejmenší povolenou hodnotu`);
  }
  await context.close();
});

test('desetinné roky a věk se zaokrouhlí na celé', async () => {
  const { context, page } = await open();
  await pick(page, 'mesicne');
  await typeValue(page, 'doba', '2,5', true);
  assert.equal(await page.inputValue('#f-doba'), '3');
  const text = await answerText(page);
  assert.match(text, /za 3 roky/);
  assert.doesNotMatch(text, /2\.5|2,5 rok/);
  await pick(page, 'stihnu');
  await typeValue(page, 'vek', '35,5', true);
  assert.equal(await page.inputValue('#f-vek'), '36');
  assert.match(await answerText(page), /zbývá 29 let/);
  await context.close();
});

test('záporná nebo příliš malá částka se nastaví na minimum pole', async () => {
  const { context, page } = await open();
  await pick(page, 'mesicne');
  await typeValue(page, 'cil', -5, true);
  assert.equal(norm(await page.inputValue('#f-cil')), '50 000');
  await context.close();
});

test('renta se zůstatkem vyšším než naspořená částka nepíše „z toho výnos“', async () => {
  const { context, page } = await open();
  await pick(page, 'renta');
  await typeValue(page, 'zustatek', 5000000);
  const labels = await tileLabels(page);
  assert.ok(labels.includes('Výnos během čerpání'), labels.join(', '));
  assert.ok(!labels.includes('Z toho výnos'));
  assert.match(await answerText(page), /kapitál navíc naroste o 2 000 000 Kč na 5 000 000 Kč/);
  // běžný případ (zůstatek menší než kapitál) zůstává beze změny
  await typeValue(page, 'zustatek', 1000000);
  assert.ok((await tileLabels(page)).includes('Z toho výnos'));
  assert.match(await answerText(page), /z toho .* pokryje výnos během čerpání/);
  await context.close();
});

test('bez vkladu i výnosu kalkulačka napíše „cíle nedosáhnete“', async () => {
  const { context, page } = await open();
  await pick(page, 'jakdlouho');
  await typeValue(page, 'mesicne', 0);
  await typeValue(page, 'vynos', 0);
  assert.equal(await leadValue(page), 'cíle nedosáhnete');
  await context.close();
});

test('popisky osy grafu se na mobilu nepřekrývají', async () => {
  const { context, page } = await open(PAGE, { width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  for (const id of QUESTIONS) {
    await page.evaluate(q => { location.hash = q; }, id);
    await page.waitForFunction(q => document.querySelector('.q[aria-pressed="true"]')?.dataset.q === q, id);
    // Dotaz i měření v jednom kroku: graf se po změně velikosti překresluje (ResizeObserver), takže dřív získané prvky by mohly být už odpojené.
    const boxes = await page.evaluate(() => [...document.querySelectorAll('#chart text.xl')].map(e => { const b = e.getBoundingClientRect(); return [e.textContent, b.left, b.right]; }));
    assert.ok(boxes.length >= 2, `otázka ${id}: aspoň dva popisky`);
    for (let i = 1; i < boxes.length; i++) assert.ok(boxes[i][1] >= boxes[i - 1][2] + 2, `otázka ${id}: popisek ${i} se překrývá ${JSON.stringify(boxes)}`);
  }
  await context.close();
});

test('na mobilu je připnutý výsledek, dokud výsledek není vidět', async () => {
  const { context, page } = await open(PAGE + '#budu', { width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  const stickyOn = () => document.querySelector('#sticky').classList.contains('on');
  await page.waitForFunction(stickyOn, undefined, { timeout: 5000 });
  assert.equal(norm(await page.textContent('#st-v')), await leadValue(page));
  await page.tap('#sticky');
  await page.waitForFunction(() => !document.querySelector('#sticky').classList.contains('on'), undefined, { timeout: 5000 });
  await context.close();
});

test('na mobilu je vidět jen zvolená otázka a nabídka se dá otevřít', async () => {
  const { context, page } = await open(PAGE, { width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  const visibleCards = () => page.evaluate(() => [...document.querySelectorAll('.q')].filter(e => e.offsetParent !== null).length);
  assert.equal(await visibleCards(), 1);
  await page.tap('#qtoggle');
  assert.equal(await visibleCards(), QUESTIONS.length);
  await page.tap('.q[data-q="hypo"]');
  assert.equal(await visibleCards(), 1);
  assert.equal(await page.evaluate(() => location.hash), '#hypo');
  await context.close();
});

test('sdílený odkaz otevře stejný propočet', async () => {
  const { context, page } = await open();
  await pick(page, 'budu');
  await typeValue(page, 'mesicne', 5000);
  await typeValue(page, 'doba', 20);
  await page.click('#t-infl');
  await typeValue(page, 'infl', '3,5');
  await page.click('#share');
  const link = await page.evaluate(() => window.__copied);
  assert.ok(link.startsWith(WEB + '#budu?'), link);
  assert.match(link, /mesicne=5000/);
  assert.match(link, /inflace=1/);
  const before = { big: await leadValue(page), text: await answerText(page) };

  const other = await open(link.replace(WEB, PAGE));
  assert.equal(await leadValue(other.page), before.big);
  assert.equal(await answerText(other.page), before.text);
  assert.equal(await other.page.evaluate(() => location.hash), '#budu', 'po převzetí hodnot zůstane v adrese jen otázka');
  await other.context.close();
  await context.close();
});

test('neznámé a nesmyslné hodnoty v odkazu se ignorují nebo omezí', async () => {
  const { context, page } = await open(PAGE + '#hypo?constructor=5&__proto__=1&uver=abc&sazba=-3&dobaUveru=999');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('kp-state')));
  assert.equal(saved.uver, 4000000);
  assert.equal(saved.sazba, 0);
  assert.equal(saved.dobaUveru, 100);
  assert.equal(Object.prototype.hasOwnProperty.call(saved, 'constructor'), false);
  await context.close();
});

test('QR kód na tisku obsahuje odkaz na stejný propočet', async () => {
  const { context, page } = await open();
  await page.addScriptTag({ path: JSQR_PATH });
  for (const id of QUESTIONS) {
    await pick(page, id);
    await page.click('#share');
    const link = await page.evaluate(() => window.__copied);
    await page.click('#print');
    const decoded = await page.evaluate(async () => {
      const svg = document.querySelector('#printout .pqr svg');
      const xml = new XMLSerializer().serializeToString(svg).replace('<svg', '<svg width="400" height="400"');
      const img = new Image();
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 400;
      const g = canvas.getContext('2d');
      g.drawImage(img, 0, 0, 400, 400);
      const code = window.jsQR(g.getImageData(0, 0, 400, 400).data, 400, 400);
      return code && code.data;
    });
    assert.equal(decoded, link, `otázka ${id}`);
  }
  await context.close();
});

test('tisk se vejde na jednu stránku A4', async () => {
  const { context, page } = await open();
  for (const id of QUESTIONS) {
    await pick(page, id);
    await page.click('#print');
    const fit = await page.$eval('#printout .pp', el => el.dataset.fit);
    assert.match(fit, /^H\d+$/, `otázka ${id}: obsah se vešel bez zmenšení stránky (${fit})`);
  }
  await context.close();
});

test('Nový klient vrátí výchozí hodnoty a smaže jméno klienta, poradce zůstane', async () => {
  const { context, page } = await open();
  await page.fill('#client', 'Jan Testovací');
  await page.fill('#advisor', 'Poradce');
  await pick(page, 'budu');
  await typeValue(page, 'mesicne', 7000);
  await page.click('#reset');
  assert.equal(await page.textContent('#reset'), 'Opravdu smazat?', 'první klepnutí jen žádá potvrzení');
  assert.equal(await page.inputValue('#client'), 'Jan Testovací');
  await page.click('#reset');
  assert.equal(await page.inputValue('#client'), '');
  assert.equal(await page.inputValue('#advisor'), 'Poradce');
  assert.equal(norm(await page.inputValue('#f-mesicne')), '3 000');
  await context.close();
});

test('kontaktní blok je skrytý, dokud není vyplněný', async () => {
  const { context, page } = await open();
  assert.equal(await page.$eval('#contact', el => el.hidden), true);
  await context.close();
});

test('tlačítka mají kontrast textu aspoň 4,5 : 1', async () => {
  const { context, page } = await open();
  const ratios = await page.evaluate(() => {
    const lum = c => {
      const [R, G, B] = c.match(/\d+(\.\d+)?/g).slice(0, 3).map(x => +x / 255)
        .map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
      return 0.2126 * R + 0.7152 * G + 0.0722 * B;
    };
    return ['#print', '#share', '#reset'].map(sel => {
      const s = getComputedStyle(document.querySelector(sel));
      const a = lum(s.color), b = lum(s.backgroundColor);
      return [sel, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)];
    });
  });
  for (const [sel, ratio] of ratios) assert.ok(ratio >= 4.5, `${sel}: ${ratio.toFixed(2)}`);
  await context.close();
});

test('stránka během testů nevyhodila žádnou chybu', () => {
  assert.deepEqual(pageErrors, []);
});
