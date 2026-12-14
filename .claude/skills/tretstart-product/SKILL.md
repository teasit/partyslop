---
name: tretstart-product
description: Add or fix a product for the Tretstart pitch-and-invest game (content/<lang>/tretstart/<id>.json + generated pixel art). Use when asked to research a crowdfunding, Shark-Tank / Höhle-der-Löwen or venture-backed product and turn it into a fictional deck with sourced facts, an outcome tier and slide art, or when `node scripts/tretstart-check.ts` / `test/tretstart.test.ts` reports a broken product.
---

# Tretstart product

One product = one real company, abstracted into a fictional product with a 6–12 slide deck that
only knows what was known on pitch day, plus a reveal of what really happened. Player docs:
[docs/games/tretstart.md](../../../docs/games/tretstart.md). Reference product:
[`content/de/tretstart/saftwerk.json`](../../../content/de/tretstart/saftwerk.json).

## Workflow (≈ 15 min per product)

1. **Pick** a company (rules below). `ls content/de/tretstart/` and grep `"basis"` so you
   don't take one that exists.
2. **Pin the source:** `node scripts/tretstart-wiki.ts "<Wikipedia title>"` prints the permalink
   entry for `sources` and saves the article text (prose + wikitext with references) to
   `<os tmp>/tretstart-wiki/<title>.txt`. Read *that file*, not your memory. German companies:
   `--lang de`; for the Höhle der Löwen episode list use `"Die Höhle der Löwen" --lang de`.
   No usable article → press article from a reputable outlet (fetch it, quote it) or drop the
   company.
3. **Collect facts** from the text: every number or date on a slide or in the reveal becomes a
   `fact` (`value`, `claim`, `source` = key in `sources` or `"calc"`, `via` = the outlet the
   article cites, or `"Artikeltext"` / `"Infobox"`). Sample calculations are `source: "calc"` with
   the formula in `via`.
4. **Decide the tier** (rules below) and write a one-line reason for yourself.
5. **Write `content/de/tretstart/<id>.json`** (schema below). `<id>` = the fictional name in ASCII,
   lower case, no spaces (`Wollläufer` → `wolllaeufer`).
6. **Draw art** in `scripts/tretstart-art/<id>.ts` (art section), then
   `node scripts/tretstart-art.ts <id> --force` (only that product; without `--force` it only
   writes missing PNGs).
7. **Check:** `node scripts/tretstart-check.ts <id>` → must print `✓`, and writes a contact sheet
   `<os tmp>/tretstart-<id>.png`: look at it (Read the PNG) and fix sprites that don't read.
8. Format: `npm run format -- content/de/tretstart/<id>.json scripts/tretstart-art/<id>.ts`.
   Finally `node --test test/tretstart.test.ts`, then `node scripts/lang-status.ts` (the README's
   language table counts the products; `test/lang-status.test.ts` fails until it is updated).

## Choosing companies

- Pitched to investors: TV shows (Shark Tank, Dragons' Den, Höhle der Löwen…) → `"origin": "tv"`;
  crowdfunding → `"crowd"`; venture capital → `"vc"`; IPO buyers → `"ipo"`.
- Small to mid-sized: under ~$1B yearly sales at the time of the pitch. No household giants.
- The outcome must be documented (acquisition, revenue years later, insolvency, shutdown).
- Avoid: companies whose story is mainly a crime by a person (indictments, abuse), anything
  that only works as mockery of a real person, products for adults only. Fraud *by the company*
  (regulator action, refunds) is fine when stated neutrally from the source.

## Tiers (`tier.multiplier` ∈ 0, 0.1, 1, 2, 3, 5, 8, 10)

What an early investor on pitch day would roughly have got back:

| × | label | typical evidence |
|---|---|---|
| 0 | Pleite | insolvency, shutdown, sold for less than its debts |
| 0.1 | Fast alles weg | still exists but value fell ~90 % (IPO buyers, fire sale) |
| 1 | Plus minus null | survived, flat, acquihire at about the invested amount |
| 2 | Verdoppelt | modest growth, small sale |
| 3 | Solide | steady business, several-fold revenue growth |
| 5 | Starker Erfolg | ~10× revenue growth, good exit |
| 8 | Riesenerfolg | ≥ $100M revenue or a big exit from a small start |
| 10 | Jackpot | category leader, ≥ ~$500M exit/valuation from a tiny start |

The catalogue needs every tier; middle tiers (1–3) are the rarest, so prefer them when unsure.
`node scripts/tretstart-check.ts` prints the current distribution.

## Legal guardrails (non-negotiable)

- Fictional, German product name; not a pun on the real brand, not "Kickstart"-like branding.
- No real logos, product photos, slogans or pitch text; write your own words.
- No show names and no names of TV investors anywhere in slides or reveal text: "eine
  Gründershow", "alle Investoren der Show", "ein Finanzinvestor". Company names of acquirers are
  OK in the reveal when they matter ("ein großer Lebensmittelkonzern" is better).
- The real company only appears in `reveal.basis` ("Ooni (Großbritannien)"); the test checks the
  slides never contain it. The `realNames` setting hides basis and sources.
- Neutral, factual reveal wording, each claim backed by a fact.

## JSON schema

```jsonc
{
  "name": "Pixeluhr", "tagline": "Die Uhr, die mit deinem Handy spricht.",
  "pitchDate": "2012-04",            // or "2012"
  "origin": "crowd",                  // tv | vc | crowd | ipo
  "tier": { "multiplier": 0, "label": "Pleite" },
  "sources": { "wiki": { "title": "Wikipedia: „Pebble (watch)“ (Version vom …)", "url": "https://…&oldid=…" } },
  "facts": [ { "value": "$10,27 Mio.", "claim": "Crowdfunding-Ergebnis", "source": "wiki", "via": "Artikeltext" } ],
  "slides": [ /* 6–12, see layouts */ ],
  "reveal": {
    "basis": "Pebble (USA)",
    "headline": "One sentence, the twist.",
    "timeline": [ { "date": "Mai 2012", "text": "…" } ],   // 3–5 entries
    "summary": "One sentence with the end state.",
    "art": "watch"                                            // a sprite of this product or common/…
  }
}
```

Slides (every slide has `title` and `notes`: 1–3 short speaker hints, written as tips to the
presenter). German, short, no number without a fact. Typical deck of 8: `title` → problem
(`art-left`) → solution (`art-right`) → `steps` → `bullets` (edge / audience) → `model` (business
model or traction) → `timeline` (next steps) → `chart` (Rechenbeispiel).

| layout | fields |
|---|---|
| `title` | `text`, `kicker`, `art: [sprite]` |
| `art-left` / `art-right` | `bullets` (≤ 4) and/or `text`, `art: [1–2 sprites]` |
| `steps` | `steps: [{ art, text }]` × 3 |
| `model` | `cards: [{ value, label }]` × 2, `text` |
| `bullets` | `bullets` × 3–4 |
| `timeline` | `items: [{ date, text }]` × 3 |
| `chart` | `bars: [{ label, value, text }]` × 2–3, `footnote` ("Annahme: … Rechenbeispiel, keine Prognose.") |

Pitch-day honesty: slides may only use facts dated before `pitchDate` (+ sample calculations).
Outcomes go to the reveal. Tag lines and kickers can sell hard: it's a pitch.

## Art

Sprites are code, drawn into editable native-resolution PNGs with the palette of
`scripts/game-icons.ts`: `k` outline, `w` white, `m/M` lilac grey, `d/D` dark violet, `p/P` pink,
`y/Y` yellow, `c/C` cyan, `g/G` green, `r/R` red, `o/O` orange, `b/B` blue, `u/U` purple,
`n/N` brown, `s/S` skin, `l` light cyan; upper case = shade. `^ * ~` = no outline (sparkles).

```ts
// scripts/tretstart-art/<id>.ts
import type { Sprites } from '../tretstart-art.ts';
import { person, coin, bars, pizza } from './_parts.ts'; // optional shared parts

const sprites: Sprites = {
  /** the product itself (title slide) – about 30–52 × 30–46 px */
  watch: (kit) => {
    const k = kit(30, 46);
    k.layer((l) => {            // each layer gets its own outline → draw back to front
      l.rect(4, 11, 22, 24, 'D');
      l.disk(15, 22, 6, 'b', 'B'); // filled circle, shade on the lower right
    });
    k.paste(9, 16, ['kkk.', 'k..k']); // ASCII details, '.' = transparent
    return k.g;
  },
};
export default sprites;
```

- 2–4 own sprites per product: the product (title + reveal), one for the problem or a step, one
  more for steps. Reuse `common/<name>` for the rest: `money, chart, team, crowd, truck, box,
  store, heart, tv, pizza, wilted`. New common sprites go to `scripts/tretstart-art/common.ts`.
- Only `scripts/tretstart-art/<id>.ts` for a product; don't edit other products' files.
- Big simple shapes, 2 shades per colour, one clear silhouette: they are shown at ~10× on a TV.
- Never hand-edit PNGs in `public/games/tretstart/art/`; change the code and run
  `node scripts/tretstart-art.ts <id> --force`. Renamed or removed a sprite? Delete its PNG.
