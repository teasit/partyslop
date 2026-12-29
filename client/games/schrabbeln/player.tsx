import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import {
  ConfirmButton,
  Emoji,
  Face,
  PlayerIntro,
  PlayerMessage,
  TimerBar,
} from '/js/ui/components.js';
import {
  analyze,
  LANG_FLAG,
  letters,
  setSize,
  SIZE,
  type Placed,
  type Tile as RackTile,
} from '/shared/games/schrabbeln.js';
import { Board, ReviewWords, Tile, clock, langLabel, reviewGhosts, type Ghost } from './board.js';
import { flagEmoji } from '/shared/ui-icons.js';
import { WideFrame, WideTable, useWide } from '/js/ui/wide.js';
import { PictureColumns } from '/js/ui/columns.js';
import { useKeys } from '/js/ui/keys.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type { SchrabbelnPlayerView, SchrabbelnTypes } from '/shared/games/schrabbeln.js';

type Api = PlayerApi<SchrabbelnTypes>;
type Ev = GamePart<SchrabbelnTypes, 'playerEvent'>;
type View = SchrabbelnPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/schrabbeln/schrabbeln.css');

/** Phone of Schrabbeln: the board, your rack, laying words, doubting the others' words. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play) },
    { fallback: screen(Wait) },
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return <PlayerMessage text={api.t('common.wait')} />;
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const rules = [1, 2, 3, 4].map((n) => t(`schrabbeln.intro.rule${n}`));
  if (d.ai.check)
    rules.push(t(d.ai.overrule ? 'schrabbeln.intro.aiOverrule' : 'schrabbeln.intro.ai'));
  return (
    <PlayerIntro
      game="schrabbeln"
      rules={rules}
      before={
        <div class="chip">
          <Emoji e={flagEmoji(LANG_FLAG[d.letters])} size={24} />{' '}
          {t('schrabbeln.intro.letters', {
            lang: langLabel(api, d.letters),
            n: setSize(d.letters),
          })}
        </div>
      }
    />
  );
}

/** A tile put on the board on this phone (not sent yet). */
interface Laid {
  id: number;
  /** a blank's letter */
  l?: string;
}

/** Words the others are reviewing: doubt them, or vote on the doubted ones. */
function Verdict({ x, api }: { x: V<'play'>; api: Api }) {
  const { t, vibrate } = api;
  const r = x.review!;
  const vote = r.stage === 'vote';
  const doubted = r.words.flatMap((w, i) => (w.flags ? [i] : []));
  const [sel, setSel] = useState<Set<number>>(
    () => new Set(vote ? doubted.filter((i) => r.words[i].ai?.valid === false) : []),
  );
  const toggle = (i: number) => {
    vibrate(8);
    const s = new Set(sel);
    if (s.has(i)) s.delete(i);
    else s.add(i);
    setSel(s);
  };
  const list = vote ? doubted : r.words.map((_, i) => i);
  return (
    <div class="sb-verdictbox">
      <div class="sb-vhead">
        <Face p={api.player(r.pid)} size={24} />
        <b>{t(vote ? 'schrabbeln.player.voteTitle' : 'schrabbeln.player.doubtTitle')}</b>
        <span class="sb-review-score">+{r.score}</span>
      </div>
      <div class="muted small">
        {t(vote ? 'schrabbeln.player.voteHint' : 'schrabbeln.player.doubtHint')}
      </div>
      <div class="sb-vwords">
        {list.map((i) => {
          const w = r.words[i];
          const bad = sel.has(i);
          return (
            <button class={`sb-vword${bad ? ' bad' : ''}`} onClick={() => toggle(i)}>
              <span class="sb-word-w">{w.w}</span>
              {vote && w.ai && (
                <span class={`sb-ai ${w.ai.valid ? 'yes' : 'no'}`}>
                  {t(w.ai.valid ? 'schrabbeln.review.aiValid' : 'schrabbeln.review.aiInvalid')}
                  {w.ai.note ? ` – ${w.ai.note}` : ''}
                </span>
              )}
              {vote && (
                <span class="sb-vstate">
                  {bad
                    ? `✘ ${t('schrabbeln.player.invalid')}`
                    : `✔ ${t('schrabbeln.player.valid')}`}
                </span>
              )}
              {!vote && bad && <span class="sb-vstate">🤨</span>}
            </button>
          );
        })}
      </div>
      <TimerBar endsAt={r.endsAt} />
      {vote ? (
        <button class="btn yellow" onClick={() => api.send({ a: 'vote', invalid: [...sel] })}>
          {t('schrabbeln.player.voteGo')}
        </button>
      ) : sel.size ? (
        <button class="btn yellow" onClick={() => api.send({ a: 'doubt', words: [...sel] })}>
          {t('schrabbeln.player.doubtGo', { n: sel.size })}
        </button>
      ) : (
        <button class="btn green" onClick={() => api.send({ a: 'doubt', words: [] })}>
          {t('schrabbeln.player.allGood')}
        </button>
      )}
    </div>
  );
}

function Play({ data: x, api }: Props<'play'>) {
  const { t, vibrate } = api;
  const mine = x.turn === x.me && !x.final;
  const active = mine && !x.review;
  const [order, setOrder] = useState<number[]>(() => x.rack.map((r) => r.id));
  const [laid, setLaid] = useState<Map<number, Laid>>(new Map());
  const [sel, setSel] = useState<number | null>(null);
  const [swapping, setSwapping] = useState<Set<number> | null>(null);
  const [blankAt, setBlankAt] = useState<{ id: number; cell: number } | null>(null);
  const [zoom, setZoom] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad: boolean; on: V<'play'> } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  // keep the rack's order on this phone; new tiles go to the end
  const ids = x.rack.map((r) => r.id);
  useEffect(() => {
    setOrder((o) => [
      ...o.filter((id) => ids.includes(id)),
      ...ids.filter((id) => !o.includes(id)),
    ]);
    // tiles laid out here that left the rack or whose square got taken go back
    setLaid((m) => {
      const n = new Map([...m].filter(([cell, l]) => ids.includes(l.id) && !x.board[cell]));
      return n.size === m.size ? m : n;
    });
  }, [ids.join(), x.board]);

  // zooming in starts in the middle of the board
  useEffect(() => {
    const el = boxRef.current;
    if (!el || !zoom) return;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
  }, [zoom]);

  useEffect(() => {
    if (!mine) {
      setSel(null);
      setSwapping(null);
      setBlankAt(null);
    }
  }, [mine]);

  useGameEvent<Ev>((e) => {
    if (e.e === 'error') {
      vibrate([40, 30, 40]);
      const key = `schrabbeln.player.errors.${e.error}`;
      setMsg({ text: t(key) === key ? e.error : t(key), bad: true, on: x });
    } else if (e.e === 'rejected' && e.pid === x.me) {
      vibrate([200, 80, 200]);
      setMsg({
        text: t(e.by === 'ai' ? 'schrabbeln.player.rejectedAi' : 'schrabbeln.player.rejected', {
          words: e.words.join(', '),
        }),
        bad: true,
        on: x,
      });
    } else if (e.e === 'review' && e.pid !== x.me) vibrate(30);
  });

  // what the laid tiles would score
  const rackById = new Map(x.rack.map((r) => [r.id, r]));
  const placed: Placed[] = [...laid].flatMap(([cell, l]) => {
    const tile = rackById.get(l.id);
    if (!tile) return [];
    const p: Placed = {
      x: cell % SIZE,
      y: Math.floor(cell / SIZE),
      l: tile.l || l.l || '?',
      v: tile.v,
    };
    if (!tile.l) p.b = true;
    return [p];
  });
  const preview = useMemo(() => (placed.length ? analyze(x.board, placed) : null), [laid, x.board]);

  // the TV shows what you are laying
  useEffect(() => {
    if (!active) return;
    const h = setTimeout(
      () => api.send({ a: 'draft', tiles: placed.map((p) => ({ x: p.x, y: p.y, l: p.l })) }),
      120,
    );
    return () => clearTimeout(h);
  }, [laid, active]);

  // 📳 your turn
  useEffect(() => {
    api.attention(
      active && x.turnEndsAt
        ? { key: `turn:${x.log[0]?.n ?? 0}`, endsAt: x.turnEndsAt, turn: true }
        : x.review && x.review.voters.includes(x.me) && !x.voted && x.review.stage !== 'result'
          ? { key: `review:${x.review.stage}:${x.review.endsAt}`, endsAt: x.review.endsAt }
          : null,
    );
  }, [active, x.turnEndsAt, x.review?.stage, x.voted]);

  const wide = useWide();
  const used = new Set([...laid.values()].map((l) => l.id));
  const rack = order.map((id) => rackById.get(id)).filter((r): r is RackTile => !!r);

  const onCell = (cell: number) => {
    if (!active || swapping) return;
    if (x.board[cell]) return;
    const here = laid.get(cell);
    if (here) {
      // tap a laid tile: back to the rack (or swap with the selected one)
      const m = new Map(laid);
      m.delete(cell);
      if (sel !== null) {
        const tile = rackById.get(sel);
        if (tile && !tile.l) setBlankAt({ id: sel, cell });
        else m.set(cell, { id: sel });
        setSel(null);
      }
      vibrate(6);
      setLaid(m);
      return;
    }
    if (sel === null) return;
    const tile = rackById.get(sel);
    if (!tile) return;
    if (!tile.l) {
      setBlankAt({ id: sel, cell });
      return;
    }
    vibrate(10);
    setLaid(new Map(laid).set(cell, { id: sel }));
    // a PC goes on with the next letter of the rack (A/D or ←/→ pick another)
    setSel(wide ? nextFree(sel, 1, new Set([...used, sel])) : null);
  };

  /** The next tile of the rack not on the board, from `id` in direction `d` (null: none). */
  function nextFree(id: number | null, d: number, taken = used): number | null {
    const free = rack.filter((r) => !taken.has(r.id)).map((r) => r.id);
    if (!free.length) return null;
    const all = rack.map((r) => r.id);
    let i = id === null ? (d > 0 ? -1 : 0) : all.indexOf(id);
    for (let k = 0; k < all.length; k++) {
      i = (i + d + all.length) % all.length;
      if (free.includes(all[i])) return all[i];
    }
    return null;
  }

  /** Right click / Backspace: the last laid tile goes back to the rack (and is picked). */
  const takeBack = () => {
    const cells = [...laid.keys()];
    const cell = cells.at(-1);
    if (cell === undefined) return;
    const m = new Map(laid);
    const back = m.get(cell)!;
    m.delete(cell);
    vibrate(6);
    setLaid(m);
    setSel(back.id);
  };

  /** A rack tile dragged onto a free square (a laid tile there goes back). */
  const dropOn = (id: number, cell: number) => {
    const tile = rackById.get(id);
    if (!tile || x.board[cell]) return;
    const m = new Map([...laid].filter(([c, l]) => c !== cell && l.id !== id));
    setSel(null);
    if (!tile.l) {
      setLaid(m);
      setBlankAt({ id, cell });
      return;
    }
    vibrate(10);
    setLaid(m.set(cell, { id }));
  };

  const pickBlank = (l: string) => {
    if (!blankAt) return;
    setLaid(new Map(laid).set(blankAt.cell, { id: blankAt.id, l }));
    setBlankAt(null);
    setSel(null);
  };

  const tapRack = (id: number) => {
    vibrate(6);
    if (swapping) {
      const s = new Set(swapping);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      setSwapping(s);
      return;
    }
    setSel(sel === id ? null : id);
  };

  const send = () => {
    if (!preview?.ok) return;
    vibrate(20);
    setMsg(null);
    api.send({
      a: 'play',
      tiles: [...laid].map(([cell, l]) => ({
        id: l.id,
        x: cell % SIZE,
        y: Math.floor(cell / SIZE),
        ...(l.l ? { l: l.l } : {}),
      })),
    });
  };

  const shuffle = () => {
    vibrate(6);
    setOrder((o) => [...o].sort(() => Math.random() - 0.5));
  };

  const ghosts: Map<number, Ghost> = x.review
    ? reviewGhosts(x.review)
    : new Map(
        placed.map((p) => [
          p.y * SIZE + p.x,
          { l: p.l, v: p.v, b: p.b, cls: preview && !preview.ok ? 'mine bad' : 'mine' },
        ]),
      );
  const r = x.review;
  const voter = !!r && r.voters.includes(x.me) && (r.stage === 'doubt' || r.stage === 'vote');

  const status = () => {
    if (msg?.on === x) return <div class={`sb-status${msg.bad ? ' err' : ''}`}>{msg.text}</div>;
    if (x.final) return <div class="sb-status">{t('schrabbeln.player.over')}</div>;
    if (r) {
      if (voter && !x.voted) return null;
      if (voter) return <div class="sb-status blink">{t('schrabbeln.player.sent')}</div>;
      return (
        <div class="sb-status">
          {r.stage === 'ai'
            ? t('schrabbeln.player.aiChecking')
            : r.pid === x.me && r.stage !== 'result'
              ? t('schrabbeln.player.reviewing')
              : ''}
          {(r.stage === 'result' || r.stage === 'vote' || r.pid === x.me) && (
            <ReviewWords r={r} api={api} />
          )}
        </div>
      );
    }
    if (!mine)
      return (
        <div class="sb-status">
          {t('schrabbeln.player.wait', { name: api.player(x.turn).name })}
        </div>
      );
    if (swapping) return <div class="sb-status mine">{t('schrabbeln.player.swapPick')}</div>;
    if (preview && !preview.ok)
      return <div class="sb-status err">{t(`schrabbeln.player.errors.${preview.error}`)}</div>;
    if (preview?.ok)
      return (
        <div class="sb-status mine">
          <b>{t('schrabbeln.player.score', { n: preview.score })}</b>{' '}
          <span class="muted">{preview.words.map((w) => w.w).join(', ')}</span>
        </div>
      );
    return <div class="sb-status mine">{t('schrabbeln.player.hint')}</div>;
  };

  const keysOn = wide && active && !swapping && !blankAt;
  // the PC keys: A/D or ←/→ pick a letter, Enter lays the word, Backspace takes the last one
  // back, Esc lets go of the letter
  useKeys(
    {
      move: (dx) => dx && setSel(nextFree(sel, dx)),
      main: send,
      back: () => setSel(null),
      more: { backspace: takeBack },
    },
    keysOn,
  );

  // a PC: drag a rack tile onto the board (a click without moving picks it, as on the phone)
  const [drag, setDrag] = useState<{ id: number; x: number; y: number; on: boolean } | null>(null);
  const dragRef = useRef(drag);
  dragRef.current = drag;
  const dropRef = useRef(dropOn);
  dropRef.current = dropOn;
  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const on = d.on || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6;
      setDrag({ ...d, x: on ? e.clientX : d.x, y: on ? e.clientY : d.y, on });
    };
    const up = (e: PointerEvent) => {
      const d = dragRef.current;
      setDrag(null);
      if (!d?.on) return;
      const sq = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest<HTMLElement>('[data-cell]');
      if (sq) dropRef.current(d.id, Number(sq.dataset.cell));
      // the click that ends the drag picks nothing
      window.addEventListener('click', (c) => c.stopPropagation(), { capture: true, once: true });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [!!drag]);
  const dragging = drag?.on ? rackById.get(drag.id) : null;

  const boardBox = (
    <div
      class={`sbp-boardbox${zoom && !wide ? ' zoom' : ''}`}
      ref={boxRef}
      onContextMenu={
        wide
          ? (e) => {
              e.preventDefault();
              if (active && !swapping) takeBack();
            }
          : undefined
      }
    >
      <Board
        api={api}
        board={x.board}
        last={r ? [] : x.last}
        ghosts={ghosts}
        onCell={active ? onCell : undefined}
      />
    </div>
  );
  const rackEl = (
    <div
      class="sbp-rack"
      onPointerDown={
        wide && active && !swapping
          ? (e) => {
              if (e.button !== 0) return;
              const el = (e.target as HTMLElement).closest<HTMLElement>('[data-id]');
              if (el) setDrag({ id: Number(el.dataset.id), x: e.clientX, y: e.clientY, on: false });
            }
          : undefined
      }
    >
      {rack.map((tile) =>
        used.has(tile.id) ? (
          <div class="sb-tile slot" key={tile.id} />
        ) : (
          <Tile
            key={tile.id}
            id={tile.id}
            l={tile.l}
            v={tile.v}
            b={!tile.l}
            cls={`${sel === tile.id ? 'sel' : ''}${swapping?.has(tile.id) ? ' swap' : ''}${drag?.on && drag.id === tile.id ? ' lifted' : ''}`}
            onClick={() => tapRack(tile.id)}
          />
        ),
      )}
    </div>
  );
  const buttons =
    active &&
    (swapping ? (
      <div class="sbp-btns">
        <button class="btn ghost small" onClick={() => setSwapping(null)}>
          {t('schrabbeln.player.cancel')}
        </button>
        <button
          class="btn small yellow"
          disabled={!swapping.size}
          onClick={() => api.send({ a: 'swap', ids: [...swapping] })}
        >
          {t('schrabbeln.player.swapGo', { n: swapping.size })}
        </button>
      </div>
    ) : (
      <div class="sbp-btns">
        <button class="btn yellow sbp-play" disabled={!preview?.ok} onClick={send}>
          {t('schrabbeln.player.play')}
        </button>
        {laid.size ? (
          <button class="btn ghost small" onClick={() => setLaid(new Map())}>
            {t('schrabbeln.player.recall')}
          </button>
        ) : (
          <button class="btn ghost small" onClick={shuffle}>
            {t('schrabbeln.player.shuffle')}
          </button>
        )}
        {x.canSwap && (
          <button
            class="btn ghost small"
            onClick={() => {
              setLaid(new Map());
              setSel(null);
              setSwapping(new Set());
            }}
          >
            {t('schrabbeln.player.swap')}
          </button>
        )}
        <ConfirmButton
          cls="btn small red"
          label={t('schrabbeln.player.pass')}
          onConfirm={() => api.send({ a: 'pass' })}
        />
      </div>
    ));
  const verdict = voter && !x.voted;
  const blankPicker = blankAt && (
    <div class="sbp-blank" onClick={() => setBlankAt(null)}>
      <div class="panel" onClick={(e) => e.stopPropagation()}>
        <div>{t('schrabbeln.player.blank')}</div>
        <div class="sbp-letters">
          {letters(x.letters).map((l) => (
            <button class="sb-tile blank" onClick={() => pickBlank(l)}>
              <span class="sb-l">{l}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
  const turnLine = (
    <div class="sbp-top">
      <span class={mine ? 'sbp-turn mine' : 'sbp-turn'}>
        {mine ? t('schrabbeln.player.yourTurn') : api.player(x.turn).name}
      </span>
      <span class="sbp-clock">
        {x.turnEndsAt ? null : !x.final ? `⏸ ${clock(x.turnLeft)}` : ''}
      </span>
      <span class="sbp-me">{t('schrabbeln.player.score', { n: x.scores[x.me] ?? 0 })}</span>
      {!wide && (
        <button
          class={`btn ghost icon small sbp-zoom${zoom ? ' on' : ''}`}
          onClick={() => setZoom(!zoom)}
        >
          🔍
        </button>
      )}
    </div>
  );
  const timer = x.turnEndsAt && !x.final ? <TimerBar endsAt={x.turnEndsAt} /> : null;

  // a PC: the board big with my rack along its bottom; my turn, the word and the buttons right
  if (wide)
    return (
      <WideFrame
        cls="sbp"
        fill
        stage={
          <div class="sbp-stage">
            {boardBox}
            {!verdict && rackEl}
            {dragging && (
              <div class="sbp-drag" style={{ left: `${drag!.x}px`, top: `${drag!.y}px` }}>
                <Tile l={dragging.l} v={dragging.v} b={!dragging.l} />
              </div>
            )}
            {blankPicker}
          </div>
        }
        mine={
          <>
            {turnLine}
            {timer}
            {verdict ? <Verdict key={`${r!.stage}:${r!.endsAt}`} x={x} api={api} /> : status()}
            {!verdict && buttons}
            {active && <div class="muted sbp-keys">{t('schrabbeln.player.keys')}</div>}
          </>
        }
        table={
          <WideTable
            api={api}
            rows={Object.entries(x.scores)
              .sort((p, q) => q[1] - p[1])
              .map(([pid, n]) => ({ pid, score: n, active: pid === x.turn }))}
          />
        }
      />
    );
  // a phone: one column upright; held sideways the board left, the rest right (PictureColumns)
  return (
    <PictureColumns
      cls="g-col sbp"
      head={
        <>
          {turnLine}
          {timer}
        </>
      }
      picture={boardBox}
      controls={
        <>
          {verdict ? (
            <Verdict key={`${r!.stage}:${r!.endsAt}`} x={x} api={api} />
          ) : (
            <>
              {rackEl}
              {status()}
              {buttons}
            </>
          )}
          {blankPicker}
        </>
      }
    />
  );
}
