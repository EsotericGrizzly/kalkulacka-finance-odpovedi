# Kalkulačka klientských otázek

Finanční kalkulačka pro práci s klienty: deset typických otázek se slovní odpovědí, grafem a tiskem na jednu A4.

**Živá verze:** https://esotericgrizzly.github.io/kalkulacka-finance-odpovedi/

| Skupina | Otázky |
| --- | --- |
| Spoření | Kolik mám měsíčně odkládat? · Kolik budu mít? · Jak dlouho to potrvá? · Jaký výnos potřebuji? · Kolik musím jednorázově investovat? |
| Renta | Kolik si můžu měsíčně vybírat? · Kolik potřebuji na rentu? · Stihnu si naspořit na rentu? |
| Inflace | Peníze na spořicím účtu jsou v bezpečí? |
| Úvěr | Jaká bude splátka? |

Celá aplikace je jeden soubor `index.html`: nepotřebuje server ani knihovny a funguje i jako soubor otevřený z disku.
Zadané hodnoty se ukládají jen v prohlížeči na daném zařízení (`localStorage`). Nikam se neodesílají.

## Co umí

- **Odkaz s propočtem.** Tlačítko *Sdílet odkaz* vytvoří adresu se zadanými hodnotami, např. `…/#budu?mesicne=5000&doba=20&…`. Kdo odkaz otevře, uvidí stejný propočet. Jméno klienta ani poradce se do odkazu nedává.
- **QR kód na tisku.** Tisk / PDF má v hlavičce QR kód se stejným odkazem. Klient si propočet otevře v telefonu a může si s ním dál hrát.
- **Mobil.** Výběr otázky je sbalený na jednu kartu a rozbalí se klepnutím. Dole je připnutý výsledek, který skočí na detail.
- **Kontakt na poradce.** Blok „Chcete propočet probrat?“ na stránce a kontaktní řádek na tisku. Dokud kontakt není vyplněný, nezobrazuje se (viz níže).
- **Nový klient.** Smaže zadání a jméno klienta. Potvrzuje se druhým klepnutím, aby se to nestalo omylem. Jméno poradce zůstane.
- **Náhled odkazu a ikona.** Při sdílení přes WhatsApp, Messenger nebo e-mail se ukáže obrázek s popisem. Na mobilu jde stránku přidat na plochu jako aplikaci.
- **Číslo verze** v patičce a na tisku.

## Kontakt na poradce

V `index.html` na začátku skriptu (hledejte `const KONTAKT`) vyplňte údaje:

```js
const KONTAKT={
  jmeno:'Jan Novák',
  role:'finanční poradce',
  telefon:'+420 777 123 456',
  email:'jmeno@domena.cz',
  web:'',          // volitelné
  registrace:'',   // volitelné, např. údaje o registraci u ČNB
};
```

Blok se zobrazí, jakmile je vyplněný aspoň telefon nebo e-mail.
S e-mailem je v bloku tlačítko *Domluvit konzultaci*. To otevře e-mail s předvyplněným předmětem a odkazem na aktuální propočet.
Když je vyplněný jen telefon, tlačítko je *Zavolat*.

## Úpravy

- **Verze:** konstanta `VERZE` v `index.html`.
- **Jiná adresa webu** (např. vlastní doména): upravte konstantu `WEB` a v hlavičce `index.html` značky `canonical`, `og:url` a `og:image`. Náhled odkazu potřebuje plnou adresu obrázku.
- **Obrázky:**
  - `og-image.png`: náhled odkazu, 1200×630.
  - `apple-touch-icon.png`, `icon-192.png`, `icon-512.png` a `manifest.webmanifest`: ikona na plochu.

## Testy

Automatické testy otevřou stránku v prohlížeči (Playwright, Chromium) a kontrolují:

- výsledky všech otázek proti nezávislému výpočtu;
- opravené chyby (nulová doba, desetinné roky, renta se zůstatkem, popisky grafu na mobilu);
- sdílený odkaz a QR kód na tisku;
- rozložení na mobilu a tisk na A4.

```bash
npm install
```

```bash
npx playwright install chromium
```

```bash
npm test
```

Na GitHubu se testy spouštějí samy při každém pushi na `main` a u každého pull requestu (záložka **Actions**).

## Zveřejnění (GitHub Pages)

Stránka se publikuje z větve `main` (Settings → Pages → *Deploy from a branch*, `main`, `/ (root)`).
Nová verze se publikuje změnami na `main`. Venku je za 1–2 minuty.
