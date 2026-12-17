# 🚀 Tretstart

> Pitch a product that really existed – and invest in everybody else's.

| Players | Teams | Audience | Pause |
| ------- | ----- | -------- | ----- |
| 2–10    | –     | –        | ✔     |

## How to play

Everybody gets a fictional product (e.g. _Thermoschwamm_, _Pixeluhr_) modelled on a real company
that pitched to investors, on TV, to venture capital or through crowdfunding. Each product comes
with a fixed, pre-rendered pixel-art slide deck and speaker notes. Nobody can edit the deck.

1. **Prep:** everybody pages through their own deck on the phone (_Vorbereitung_).
2. **Pitch:** one after another, each player presents. Their phone is the remote control (slides,
   notes, clock) and the TV shows the slide. When the time is up, the pitch ends.
3. **Invest:** after each pitch, everybody else decides in secret how much to put in, at most
   40 % of their cash per product. Whoever skips loses that chance for good. The presenter can't
   invest in their own product.
4. **Reveal:** at the end, product by product, the TV shows what really happened, with sources.
   Every stake pays out times the product's tier: ×0 (bankrupt), ×0.1, ×3, ×5, ×8 or ×10.
5. **Final account:** remaining cash + returns + founder bonus (10 % of the money a player's own
   pitch raised, paid only at the end, so nobody can reinvest it).

Everybody starts with 1,000,000 Taler. Every deal has at least one winner (×5 or more) and,
from three players on, at least one loser. Holding all your money can still win, but only if
everybody else backs the losers.

## Settings

| Setting                | Default | Range    |
| ---------------------- | ------- | -------- |
| Zeit pro Pitch         | 120 s   | 60–300 s |
| Zeit zum Investieren   | 30 s    | 15–90 s  |
| Vorbereitungszeit      | 45 s    | 30–300 s |
| Echte Vorbilder nennen | on      | on/off   |

With _Echte Vorbilder nennen_ off, the reveal hides the real company's name and the sources.

## Products and sources

The built-in products are in [`content/de/tretstart/`](../../content/de/tretstart/), one JSON
file each. Every number on a slide or in a reveal is a `fact` with a source: a Wikipedia
permalink or a named press article. Forecast slides are marked as sample calculations
(_Rechenbeispiel_). The slides only use what was known at the time of the pitch.

Legal guardrails: fictional product names; no logos, photos or original pitch text; no show or
TV-investor names in the game. The real company appears only in the reveal, in neutral factual
wording, and can be switched off.

The art is generated as editable pixel PNGs: `node scripts/tretstart-art.ts` (`--force` redraws)
draws [`scripts/tretstart-art/`](../../scripts/tretstart-art/) into
[`public/games/tretstart/art/`](../../public/games/tretstart/art/).

To add a product, follow the agent skill
[`.claude/skills/tretstart-product/SKILL.md`](../../.claude/skills/tretstart-product/SKILL.md). It
covers picking a company, pinning Wikipedia (`node scripts/tretstart-wiki.ts "<title>"`), the
tier rules, the JSON schema and the art. `node scripts/tretstart-check.ts <id>` validates a
product and draws a contact sheet of its art.
