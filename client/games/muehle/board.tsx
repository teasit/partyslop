import { LINES, XY, QUIET_LIMIT } from '/shared/games/muehle.js';
import type { BaseApi } from '/js/common/api.js';
import type { MuehleBoard, Side } from '/shared/games/muehle.js';

/** padding of the board in percent */
const PAD = 7;
const pos = (v: number) => PAD + (v * (100 - 2 * PAD)) / 6;

/** The lines of the board. */
const Lines = () => (
  <svg class="mh-lines" viewBox="0 0 100 100">
    {LINES.map(([a, b]) => (
      <line x1={pos(XY[a][0])} y1={pos(XY[a][1])} x2={pos(XY[b][0])} y2={pos(XY[b][1])} />
    ))}
  </svg>
);

/**
 * A Mühle board: lines, the 24 points with their pieces, the last move, the mill just closed and
 * (on the phone) the points that can be tapped. Square; sized by the parent (--mh-size). The
 * points stay the same elements between updates – a point is new (its drop or fade plays) only
 * when a new move lands on it.
 */
export function Board({
  b,
  can = new Set(),
  selected = null,
  onTap = null,
}: {
  b: MuehleBoard;
  /** points that can be tapped (glow) */
  can?: Set<number>;
  /** the selected piece (phone, moving) */
  selected?: number | null;
  onTap?: ((p: number) => void) | null;
}) {
  const mill = new Set(b.mill);
  const move = `${b.pids}|${b.last.from}>${b.last.to}`;
  return (
    <div class={b.result ? 'mh-board over' : 'mh-board'}>
      <Lines />
      {b.cells.map((c, i) => {
        const cls = ['mh-pt'];
        if (c !== null) cls.push('stone', c === 0 ? 'white' : 'black');
        if (mill.has(i) && c !== null) cls.push('mill');
        const last = b.last.to === i && c !== null;
        if (last) cls.push('last');
        if (b.last.from === i) cls.push('from');
        const removed = b.last.removed === i;
        if (removed) cls.push('removed');
        if (can.has(i)) cls.push('can');
        if (selected === i) cls.push('selected');
        const key = `${i}${last ? `:${move}` : ''}${removed ? `:r${move}` : ''}`;
        return (
          <div
            key={key}
            class={cls.join(' ')}
            style={{ left: `${pos(XY[i][0])}%`, top: `${pos(XY[i][1])}%` }}
            onClick={onTap && can.has(i) ? () => onTap(i) : undefined}
          >
            <div class="mh-dot" />
          </div>
        );
      })}
    </div>
  );
}

/** Small stack of the pieces still to place. */
export function Hand({ n, side }: { n: number; side: Side }) {
  return (
    <div class="mh-hand">
      {Array.from({ length: n }, () => (
        <div class={`mh-mini ${side === 0 ? 'white' : 'black'}`} />
      ))}
    </div>
  );
}

/** "zieht", "springt", "nimmt einen Stein!" … for the player to move. */
export function phaseText(api: BaseApi, b: MuehleBoard): string {
  const s = b.turn;
  if (b.removing) return api.t('muehle.phase.remove');
  if (b.hand[s] > 0) return api.t('muehle.phase.place');
  const n = b.cells.filter((c) => c === s).length;
  return api.t(b.flying && n === 3 ? 'muehle.phase.fly' : 'muehle.phase.move');
}

export function resultText(api: BaseApi, b: MuehleBoard): { head: string; reason: string } | null {
  const r = b.result;
  if (!r) return null;
  const reason = api.t(`muehle.result.reason.${r.reason}`, { max: QUIET_LIMIT });
  if (r.winner === null) return { head: api.t('muehle.result.draw'), reason };
  return { head: api.t('muehle.result.win', { name: api.player(b.pids[r.winner]).name }), reason };
}

/** The number of stones a side has lost. */
export const lost = (b: MuehleBoard, s: Side) =>
  9 - b.hand[s] - b.cells.filter((c) => c === s).length;
