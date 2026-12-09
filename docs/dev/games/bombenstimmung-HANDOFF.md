# WIP handoff – Bombenstimmung implementation (delete this file before merging)

Status 2026-12-09: research done, **no game code written yet**. Task: implement the plan in
`bombenstimmung.md` and push to PR #13 (branch `worktree-plan-bombenstimmung`).
Worktree: `.claude/worktrees/plan-bombenstimmung` (has an untracked `node_modules` symlink → `../../../node_modules`;
never `git add -A`).

## Files to create
- `shared/games/blast.ts` – constants, layouts, `buildArena(seed, layout)`, `cross()` blast helper, contract types
- `server/games/blast/arena.ts` – `Arena`: pure sim of one arena, `step(dt, now) → ArenaEvent[]`, seeded rng
- `server/games/blast/index.ts` – `Blast extends RoundGame`: rounds, split, ladder/shuffle/fixed, final, teams, scoring, views
- `server/games/blast/bot.ts` – `botPad(state, me)`: danger map + BFS; wire into `server/botbrain.ts` (GAMES + EVENTS maps)
- `server/games/blast/i18n/{de,en}.json` (name de "Bombenstimmung", en "Blast Party")
- `client/games/blast/{host,player,scene,sprites,fixtures}.ts`, `public/games/blast/blast.css`
- `test/blast.test.ts`; docs `docs/games/bombenstimmung.md`; update the dev doc from plan → design
## Registration
`server/games/index.ts`, `server/demo.ts` (demo settings), `server/moderator/persona.ts`,
`test/channels.test.ts` BETA list (+ 'blast'), `client/js/preview/main.ts` PREVIEW_GAMES.

## Decisions taken (deviations from the plan marked ⚠)
- Layouts: ⚠ `small` 19×13 (one arena ≤4 players), `wide` 31×19 (5–8), `square` 19×19 (two arenas). 16 px tiles.
- Pillars: border + (x even && y even). Crates 70 %. Spawn order TL, BR, TR, BL, top-mid, bottom-mid, left-mid, right-mid; clear 2 tiles per free direction.
- ⚠ Clients don't rebuild from the seed: views carry the full `tiles` string (char = 48+code: 0 floor, 1 pillar, 2 crate, 3+ item);
  ticks carry diffs `d: [idx, code][]` and a `full` string every 60 ticks (fixes stale views on reconnect).
- Items: bomb, range, speed, boots (kick), fuse (B = detonate oldest own bomb early), pierce, bubble, mystery.
  ⚠ magnet dropped (B is taken by fuse). Curses 10 s: reverse, short, leaky, turbo, slow.
- TICK_MS 33; host gets `{e:'tick', t: ArenaTick[]}` every tick; phones get own arena tick every 2nd tick (separate diff buffer).
  ArenaTick `{a, p: [x100,y100,dir,flags][], b: [id,x100,y100,range,msLeft/100][], f: [idx, shape(1 h,2 v,4 centre)][], d, full?}`.
  Flags: 1 alive, 2 moving, 4 bubble, 8 ghost, 16 curse, 32 gift left, 64 grace.
- Pad bits: b&1 = A (bomb / ghost gift), b&2 = B (fuse). Rising edge detected in onPlayer.
- Movement: 4-dir from dominant stick axis (deadzone .35, try secondary axis if dominant blocked), align to lane first,
  corner slide when |offset| ≥ .15 and the neighbour lane is free. Speed 3.5 + .5/level (max 6). Kick speed 8.
- Fuse 2.5 s, flame 0.5 s, chains; crate stays crate while burning, item (30 %) appears when the flame ends.
- Sudden death: last 60 s, spiral of pillars filling all inner tiles in 55 s (kills, removes bombs). Time up → survivors tie.
- Points: place 5/3/2/1, +1 per kill (not self/teammate), +1 for top 4 in arena A (two arenas), final round ×2.
  Teams: surviving team's members all place 1; team score = sum. Ladder: bottom 2 of A ↔ top 2 of B (1 if arena < 3); teams → interleaved split.
- Late joiners: onJoin → true, 'watch' view, join smaller arena next round. Offline 10 s in play → out ("asleep").
- Achievements: chain (≥4), demolition (25 crates/round), pacifist (win, 0 kills, ≥3 in arena), climber (up from B, win in A), bubble_win (secret). Stats: wins, kills, crates.
- TV: one PixiJS Application per arena (DOM HUD around it), interpolate one tick behind; player sprite = coloured body + `faceEl` head.
- Phone: joystick + 💣 + B button, kit HUD, vibration; ghost mode shows a 2D mini-map from ticks.
