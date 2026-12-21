# Zivtenalarm – how it works

- **Everything about the map is in [`shared/games/zivten.ts`](../../../shared/games/zivten.ts)**:
  rooms, doors, furniture, stations, errands, walking (`walk`), seeing (`clearLine`, `castRay`).
  `test/zivten.test.ts` checks that every place can be reached and every route is free.
- **Hidden information:** the server simulates at 20 Hz and sends each phone only the characters
  and slippers it can see. The TV gets the fates "as known since the last meeting"; a fresh bust
  goes to the two people involved only.
- **The people of the quarter** need no messages: `npcAt(id, now)` is a function of the server's
  clock, so the server, the phones, the TV and the bots agree.
- **Selling:** `talk` when haggling starts (next to the customer), `sell` or `done` at the end. The
  customer may stroll on, the seller has to stay. The order office is checked at both ends.
- **Mini games** run on the phone; the server checks place, order and a minimum time.
- **Adults only:** `adult: true` in the `GameDef`; no `demo`, because the join page is public.
- **Preview:** `/preview.html?game=zivten&phone=games` opens every mini game.
