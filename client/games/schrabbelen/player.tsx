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
} from '/shared/games/schrabbelen.js';
import { Board, ReviewWords, Tile, clock, langLabel, reviewGhosts, type Ghost } from './board.js';
import { flagEmoji } from '/shared/ui-icons.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type { SchrabbelenPlayerView, SchrabbelenTypes } from '/shared/games/schrabbelen.js';

type Api = PlayerApi<SchrabbelenTypes>;
type Ev = GamePart<SchrabbelenTypes, 'playerEvent'>;
type View = SchrabbelenPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/schrabbelen/schrabbelen.css');

/** Phone of Schrabbelen: the board, your rack, laying words, doubting the others' words. */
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
  const rules = [1, 2, 3, 4].map((n) => t(`schrabbelen.intro.rule${n}`));
  if (d.ai.check)
    rules.push(t(d.ai.overrule ? 'schrabbelen.intro.aiOverrule' : 'schrabbelen.intro.ai'));
  return (
    <PlayerIntro
      game="schrabbelen"
      rules={rules}
      before={
        <div class="chip">
          <Emoji e={flagEmoji(LANG_FLAG[d.letters])} size={24} />{' '}
          {t('schrabbelen.intro.letters', {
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
        <b>{t(vote ? 'schrabbelen.player.voteTitle' : 'schrabbelen.player.doubtTitle')}</b>
        <span class="sb-review-score">+{r.score}</span>
      </div>
      <div class="muted small">
        {t(vote ? 'schrabbelen.player.voteHint' : 'schrabbelen.player.doubtHint')}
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
                  {t(w.ai.valid ? 'schrabbelen.review.aiValid' : 'schrabbelen.review.aiInvalid')}
                  {w.ai.note ? ` – ${w.ai.note}` : ''}
                </span>
              )}
              {vote && (
                <span class="sb-vstate">
                  {bad
                    ? `✘ ${t('schrabbelen.player.invalid')}`
                    : `✔ ${t('schrabbelen.player.valid')}`}
                </span>
              )}
              {!vote && bad && <span class="sb-vstate">🤨</span>}
            </button>
          );
        })}
      </div>
      <TimerBar endsAt={r.endsAt} />
      {vote ? (
        <button class="btn" onClick={() => api.send({ a: 'vote', invalid: [...sel] })}>
          {t('schrabbelen.player.voteGo')}
        </button>
      ) : sel.size ? (
        <button class="btn red" onClick={() => api.send({ a: 'doubt', words: [...sel] })}>
          {t('schrabbelen.player.doubtGo', { n: sel.size })}
        </button>
      ) : (
        <button class="btn green" onClick={() => api.send({ a: 'doubt', words: [] })}>
          {t('schrabbelen.player.allGood')}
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
      const key = `schrabbelen.player.errors.${e.error}`;
      setMsg({ text: t(key) === key ? e.error : t(key), bad: true, on: x });
    } else if (e.e === 'rejected' && e.pid === x.me) {
      vibrate([200, 80, 200]);
      setMsg({
        text: t(e.by === 'ai' ? 'schrabbelen.player.rejectedAi' : 'schrabbelen.player.rejected', {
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
    setSel(null);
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
  const used = new Set([...laid.values()].map((l) => l.id));
  const rack = order.map((id) => rackById.get(id)).filter((r): r is RackTile => !!r);
  const r = x.review;
  const voter = !!r && r.voters.includes(x.me) && (r.stage === 'doubt' || r.stage === 'vote');

  const status = () => {
    if (msg?.on === x) return <div class={`sb-status${msg.bad ? ' err' : ''}`}>{msg.text}</div>;
    if (x.final) return <div class="sb-status">{t('schrabbelen.player.over')}</div>;
    if (r) {
      if (voter && !x.voted) return null;
      if (voter) return <div class="sb-status blink">{t('schrabbelen.player.sent')}</div>;
      return (
        <div class="sb-status">
          {r.stage === 'ai'
            ? t('schrabbelen.player.aiChecking')
            : r.pid === x.me && r.stage !== 'result'
              ? t('schrabbelen.player.reviewing')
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
          {t('schrabbelen.player.wait', { name: api.player(x.turn).name })}
        </div>
      );
    if (swapping) return <div class="sb-status mine">{t('schrabbelen.player.swapPick')}</div>;
    if (preview && !preview.ok)
      return <div class="sb-status err">{t(`schrabbelen.player.errors.${preview.error}`)}</div>;
    if (preview?.ok)
      return (
        <div class="sb-status mine">
          <b>{t('schrabbelen.player.score', { n: preview.score })}</b>{' '}
          <span class="muted">{preview.words.map((w) => w.w).join(', ')}</span>
        </div>
      );
    return <div class="sb-status mine">{t('schrabbelen.player.hint')}</div>;
  };

  return (
    <div class="g-col sbp">
      <div class="sbp-top">
        <span class={mine ? 'sbp-turn mine' : 'sbp-turn'}>
          {mine ? t('schrabbelen.player.yourTurn') : api.player(x.turn).name}
        </span>
        <span class="sbp-clock">
          {x.turnEndsAt ? null : !x.final ? `⏸ ${clock(x.turnLeft)}` : ''}
        </span>
        <span class="sbp-me">{t('schrabbelen.player.score', { n: x.scores[x.me] ?? 0 })}</span>
        <button class={`btn small sbp-zoom${zoom ? ' on' : ''}`} onClick={() => setZoom(!zoom)}>
          🔍
        </button>
      </div>
      {x.turnEndsAt && !x.final ? <TimerBar endsAt={x.turnEndsAt} /> : null}
      <div class={`sbp-boardbox${zoom ? ' zoom' : ''}`} ref={boxRef}>
        <Board
          api={api}
          board={x.board}
          last={r ? [] : x.last}
          ghosts={ghosts}
          onCell={active ? onCell : undefined}
        />
      </div>
      {voter && !x.voted ? (
        <Verdict key={`${r!.stage}:${r!.endsAt}`} x={x} api={api} />
      ) : (
        <>
          <div class="sbp-rack">
            {rack.map((tile) =>
              used.has(tile.id) ? (
                <div class="sb-tile slot" key={tile.id} />
              ) : (
                <Tile
                  key={tile.id}
                  l={tile.l}
                  v={tile.v}
                  b={!tile.l}
                  cls={`${sel === tile.id ? 'sel' : ''}${swapping?.has(tile.id) ? ' swap' : ''}`}
                  onClick={() => tapRack(tile.id)}
                />
              ),
            )}
          </div>
          {status()}
          {active &&
            (swapping ? (
              <div class="sbp-btns">
                <button class="btn small" onClick={() => setSwapping(null)}>
                  {t('schrabbelen.player.cancel')}
                </button>
                <button
                  class="btn small yellow"
                  disabled={!swapping.size}
                  onClick={() => api.send({ a: 'swap', ids: [...swapping] })}
                >
                  {t('schrabbelen.player.swapGo', { n: swapping.size })}
                </button>
              </div>
            ) : (
              <div class="sbp-btns">
                <button class="btn green sbp-play" disabled={!preview?.ok} onClick={send}>
                  {t('schrabbelen.player.play')}
                </button>
                {laid.size ? (
                  <button class="btn small" onClick={() => setLaid(new Map())}>
                    {t('schrabbelen.player.recall')}
                  </button>
                ) : (
                  <button class="btn small" onClick={shuffle}>
                    {t('schrabbelen.player.shuffle')}
                  </button>
                )}
                {x.canSwap && (
                  <button
                    class="btn small"
                    onClick={() => {
                      setLaid(new Map());
                      setSel(null);
                      setSwapping(new Set());
                    }}
                  >
                    {t('schrabbelen.player.swap')}
                  </button>
                )}
                <ConfirmButton
                  cls="btn small red"
                  label={t('schrabbelen.player.pass')}
                  onConfirm={() => api.send({ a: 'pass' })}
                />
              </div>
            ))}
        </>
      )}
      {blankAt && (
        <div class="sbp-blank" onClick={() => setBlankAt(null)}>
          <div class="panel" onClick={(e) => e.stopPropagation()}>
            <div>{t('schrabbelen.player.blank')}</div>
            <div class="sbp-letters">
              {letters(x.letters).map((l) => (
                <button class="sb-tile blank" onClick={() => pickBlank(l)}>
                  <span class="sb-l">{l}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
