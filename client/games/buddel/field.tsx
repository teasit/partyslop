/** What the TV, the phone and the PC layout share: the field with its hills, the pixel art, the radio log. */
import { Face } from '/js/ui/components.js';
import type { BaseApi } from '/js/common/api.js';
import type { Field, TeamScore, Turn, Under } from '/shared/games/buddel.js';

type Api = Pick<BaseApi, 'player' | 't'>;

/** 'a' = the crew's colour, 'A' its shadow (set by --team), the rest is fixed. */
const INK: Record<string, string> = {
  a: 'var(--team, #ffd23f)',
  A: 'color-mix(in srgb, var(--team, #ffd23f) 62%, #0d0820)',
  k: '#140c1c',
  w: '#f4f0ff',
  m: '#a9a2b8',
  M: '#6f6880',
  d: '#857b99',
  p: '#ff8fb8',
  f: '#5b4a63',
  F: '#43364b',
  y: '#ffd23f',
};

/** Each crew has its own kind of treasure, so nobody has to tell the colours apart. */
const ART = {
  gem: [
    '..aaaaaa..',
    '.awaaaaaA.',
    'awaaaaaaaA',
    'AAAAAAAAAA',
    '.aaaaaaAA.',
    '..aaaaAA..',
    '...aaAA...',
    '....AA....',
  ],
  cup: [
    'a.aaaaaa.a',
    'a.awaaaA.a',
    'aaawaaaAaa',
    '..awaaaA..',
    '...aaaA...',
    '....aA....',
    '....aA....',
    '..aaaaAA..',
  ],
  stone: [
    '..........',
    '...mmmm...',
    '..mwmmmM..',
    '.mwmmmmMM.',
    '.mmmmmmMM.',
    'mmmMmmmmMM',
    'mmmmmmMMMM',
    '.MMMMMMMM.',
  ],
  badger: [
    'dd......dd',
    'dwwddddwwd',
    '.wddwwddw.',
    '.wddwwddw.',
    '.wdkwwkdw.',
    '.wddwwddw.',
    '..wwwwww..',
    '...wkkw...',
  ],
  mole: [
    '..yyyyyy..',
    '.yffffffy.',
    'yyffffffyy',
    'yykkffkkyy',
    '.ffffffff.',
    '.fffppfffy',
    '..ffwwffy.',
    'ppffffffpp',
  ],
};
export type ArtName = keyof typeof ART;

/**
 * The pictures as one path per ink: 24 hills with a rect per pixel were 1,700 elements. A pixel
 * reaches a little (0.02) over its edge, so no seams show – not into a neighbour of another ink.
 */
const PATHS = Object.fromEntries(
  Object.entries(ART).map(([name, rows]) => {
    const d: Record<string, string> = {};
    const reach = (ink: string, next = '.') => (next === '.' || next === ink ? 1.02 : 1);
    rows.forEach((row, y) =>
      [...row].forEach((ink, x) => {
        if (ink === '.') return;
        const w = reach(ink, row[x + 1]);
        const hh = reach(ink, rows[y + 1]?.[x]);
        d[ink] = `${d[ink] ?? ''}M${x} ${y}h${w}v${hh}h-${w}z`;
      }),
    );
    return [name, Object.entries(d)];
  }),
) as Record<ArtName, [ink: string, d: string][]>;

export function Art({ name, cls = '' }: { name: ArtName; cls?: string }) {
  const rows = ART[name];
  return (
    <svg
      class={`bd-art ${cls}`}
      viewBox={`0 0 ${rows[0].length} ${rows.length}`}
      shape-rendering="crispEdges"
      aria-hidden="true"
    >
      {PATHS[name].map(([ink, d]) => (
        <path key={ink} d={d} style={{ fill: INK[ink] }} />
      ))}
    </svg>
  );
}

export const teamOf = (teams: TeamScore[], id: number | null) => teams.find((x) => x.id === id);

/** The picture of what is under a hill, and the colour it comes in. */
export function look(teams: TeamScore[], under: Under): { art: ArtName; color?: string } {
  if (typeof under !== 'number') return { art: under };
  return { art: teams[0].id === under ? 'gem' : 'cup', color: teamOf(teams, under)?.color };
}

function underText(api: Api, teams: TeamScore[], under: Under): string {
  return typeof under === 'number'
    ? `${api.t('buddel.under.own')} ${teamOf(teams, under)?.name ?? ''}`
    : api.t(`buddel.under.${under}`);
}

/**
 * The 24 hills. `map`: the navigator sees what lies under every hill. `onTap`: a digger points at
 * a hill; `mark` is the one I point at, `cursor` where the arrow keys are.
 */
export function Hills({
  api,
  f,
  map = null,
  mark = null,
  cursor = null,
  onTap = null,
  faces = 22,
}: {
  api: Api;
  f: Field;
  map?: Under[] | null;
  mark?: number | null;
  cursor?: number | null;
  onTap?: ((i: number) => void) | null;
  /** size of the faces on the hills (px) */
  faces?: number;
}) {
  const last = f.turns[f.turns.length - 1]?.dug.at(-1)?.word;
  return (
    <div class={`bd-field ${f.phase}${map ? ' map' : ''}`}>
      {f.hills.map((h, i) => {
        const under = h.under ?? map?.[i] ?? null;
        const l = under === null ? null : look(f.teams, under);
        const here = Object.keys(f.marks).filter((pid) => f.marks[pid] === i);
        const cls = [
          'bd-hill',
          h.under !== null ? 'open' : '',
          l ? `u-${typeof under === 'number' ? 'treasure' : under}` : '',
          mark === i ? 'mine' : '',
          cursor === i ? 'cursor' : '',
          h.under !== null && h.word === last ? 'last' : '',
          [...h.word].length > 10 ? 'long' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const inner = (
          <>
            <span class="bd-no">{i + 1}</span>
            {l && <Art name={l.art} />}
            <span class="bd-word">{h.word}</span>
            {here.length > 0 && (
              <span class="bd-marks">
                {here.slice(0, 5).map((pid) => (
                  <Face key={pid} p={api.player(pid)} size={faces} />
                ))}
              </span>
            )}
          </>
        );
        const style = l?.color ? { '--team': l.color } : {};
        const label = under === null ? h.word : `${h.word}: ${underText(api, f.teams, under)}`;
        return onTap && h.under === null ? (
          <button key={i} class={cls} style={style} aria-label={label} onClick={() => onTap(i)}>
            {inner}
          </button>
        ) : (
          <div key={i} class={cls} style={style} aria-label={label}>
            {inner}
          </div>
        );
      })}
    </div>
  );
}

/** A crew's score with the treasures it still looks for and its navigator. */
export function Crew({ api, f, tm }: { api: Api; f: Field; tm: TeamScore }) {
  const on = f.phase !== 'over' && f.team === tm.id;
  const pts = f.result?.points[tm.id];
  return (
    <div class={`bd-crew${on ? ' on' : ''}`} style={{ '--team': tm.color }}>
      <Face p={api.player(f.navigators[tm.id])} size={30} />
      <span class="bd-crew-name">
        <b>{tm.name}</b>
        <small>
          <Art name={look(f.teams, tm.id).art} /> {api.t('buddel.left', { n: f.left[tm.id] })}
        </small>
      </span>
      <span class="bd-crew-score">
        {tm.score}
        {pts ? <small>{pts > 0 ? `+${pts}` : pts}</small> : null}
      </span>
    </div>
  );
}

/** The clue on the air: the word and its number. */
export function ClueSign({ f }: { f: Field }) {
  const turn = f.turns[f.turns.length - 1];
  if (!turn?.clue) return null;
  return (
    <div class="bd-clue" style={{ '--team': teamOf(f.teams, turn.team)?.color }}>
      <Art name="mole" />
      <span class="bd-clue-word">{turn.clue.word}</span>
      <span class="bd-clue-n">{turn.clue.n}</span>
    </div>
  );
}

/** Every clue of the round and what it dug up, the newest first. */
export function RadioLog({ api, f, max = 30 }: { api: Api; f: Field; max?: number }) {
  const turns: Turn[] = f.turns
    .filter((x, i) => x.clue || i < f.turns.length - 1)
    .slice(-max)
    .reverse();
  return (
    <div class="bd-log">
      {turns.map((x, i) => (
        <div key={turns.length - i} style={{ '--team': teamOf(f.teams, x.team)?.color }}>
          <b>{x.clue ? `${x.clue.word} ${x.clue.n}` : api.t('buddel.noClue')}</b>
          <span class="bd-log-dug">
            {x.dug.map((d) => {
              const l = look(f.teams, d.under);
              return (
                <span key={d.word} title={d.word} style={l.color ? { '--team': l.color } : {}}>
                  <Art name={l.art} />
                </span>
              );
            })}
          </span>
        </div>
      ))}
    </div>
  );
}

/** One line: what happens right now. */
export function statusText(api: Api, f: Field): string {
  const name = teamOf(f.teams, f.result?.team ?? f.team)?.name ?? '';
  if (f.result) return api.t(`buddel.over.${f.result.reason}`, { team: name });
  if (f.phase === 'clue')
    return api.t('buddel.status.clue', { name: api.player(f.navigators[f.team]).name });
  return api.t('buddel.status.dig', { team: name });
}
