import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useSignal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useCss, screenRouter } from '/js/common/ui.js';
import { AvatarSprite, emoteImg } from '/js/common/pixel.js';
import {
  screen,
  useEmote,
  useGameEvent,
  useOnce,
  type ScreenProps,
  useMusic,
} from '/js/ui/screen.js';
import { Emoji, Face, HostIntro, IconText, TimerBar } from '/js/ui/components.js';
import { BlastStage, type Look } from './scene.js';
import { itemCanvas, themeOf, PORTAL_COLORS } from './sprites.js';
import { portalPair } from '/shared/games/blast.js';
import type {
  ArenaInfo,
  BlastHostEvent,
  BlastHostView,
  BlastTypes,
  ItemKind,
  TeamInfo,
} from '/shared/games/blast.js';
import type { HostApi } from '/js/common/api.js';
import { fmtClock } from '/shared/clock.js';
import { HOWTO } from './howto.js';

type Api = HostApi<BlastTypes>;
type View = BlastHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/blast/blast.css');

/** how long an emote stays over a head */
const EMOTE_MS = 2600;

/**
 * TV of Bombenstimmung: one arena (wide) with the players beside it, or two arenas (A and B)
 * side by side with their players below; between the rounds the results and who moves up or down.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, BlastHostEvent>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play), break: screen(Break) },
    { cls: 'blast', reactions: false },
  );
}

/** An item as its pixel tile (`k`: the scale). */
export function ItemIcon({ kind, k = 2 }: { kind: ItemKind; k?: number }) {
  const src = useMemo(() => itemCanvas(kind, k), [kind, k]);
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const c = ref.current!.getContext('2d')!;
    c.clearRect(0, 0, src.width, src.height);
    c.drawImage(src, 0, 0);
  }, [src]);
  return <canvas class="bl-icon" width={src.width} height={src.height} ref={ref} />;
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  // the essentials; the items as a compact table under rule 4
  const rules: ComponentChildren[] = [
    t('blast.intro.rule1'),
    t('blast.intro.rule2'),
    t('blast.intro.rule3'),
  ];
  if (d.items.length)
    rules.push(
      <div>
        {t('blast.intro.rule4')}
        <div class="bl-intro-items">
          {d.items.map((k) => (
            <span class="bl-intro-item">
              <ItemIcon kind={k} />
              <span>{t(`blast.itemShort.${k}`)}</span>
            </span>
          ))}
        </div>
      </div>,
    );
  if (d.ghosts) rules.push(t('blast.intro.rule5'));
  // what's on the floor of the map(s)
  if (d.map === 'mix') rules.push(t('blast.intro.mix'));
  else if (d.map !== 'classic') rules.push(t(`blast.intro.${d.map}`));
  const mode = [t('blast.intro.mode', { rounds: d.rounds })];
  if (d.map === 'mix') mode.push(t('blast.intro.mapMix'));
  else if (d.map !== 'classic') mode.push(t('blast.intro.map', { name: t(`blast.map.${d.map}`) }));
  if (d.arenas > 1)
    mode.push(t(d.mix === 'ladder' && !d.teams ? 'blast.intro.two' : 'blast.intro.twoFixed'));
  if (d.final) mode.push(t('blast.intro.final'));
  return (
    <HostIntro
      game="blast"
      endsAt={d.endsAt}
      music="rave"
      rules={rules}
      info={mode.join(' · ')}
      howto={HOWTO}
    />
  );
}

// ------------------------------------------------------------------ the round

/** A text that rises over an arena for a moment. */
interface Label {
  n: number;
  a: number;
  left: string;
  top: string;
  cls: string;
  text: string;
}

function Play({ data: x, api }: Props<'play'>) {
  const { t, audio } = api;
  useMusic('rave', { intensity: 0.3 });
  const two = x.arenas.length > 1;
  const teamOf = (pid: string): TeamInfo | undefined =>
    x.teams.find((tm) => tm.members.includes(pid));

  // one stage per arena (the arenas of a round stay the same)
  const boxes = useRef<(HTMLDivElement | null)[]>([]);
  const labelEls = useRef<(HTMLDivElement | null)[]>([]);
  const stages = useRef<BlastStage[]>([]);
  const [first] = useState(x);
  useLayoutEffect(() => {
    stages.current = first.arenas.map(
      (a, i) =>
        new BlastStage(boxes.current[i]!, {
          w: a.w,
          h: a.h,
          tiles: a.tiles,
          feats: a.feats,
          theme: themeOf(a.map, two ? a.id : 0),
          serverNow: api.serverNow,
          looks: a.order.map((pid): Look => {
            const p = api.player(pid);
            return {
              pid,
              color: p.color || '#ff4f9a',
              avatar: new AvatarSprite(p),
            };
          }),
        }),
    );
    return () => stages.current.forEach((s) => s.destroy());
  }, []);
  useLayoutEffect(() => {
    x.arenas.forEach((a, i) => {
      const s = stages.current[i];
      s?.ready.then(() => s.setTiles(a.tiles));
    });
  }, [x]);

  // the countdown, the clock and sudden death (signals: no re-render every 100 ms)
  const count = useSignal<{ text: string; cls: string }>({ text: '', cls: 'bl-count hidden' });
  const clock = useSignal('');
  const sudden = useSignal(false);
  const cur = useRef(x);
  cur.current = x;
  useLayoutEffect(() => {
    let lastSec = -1;
    let suddenShown = false;
    const step = () => {
      const c = cur.current;
      const now = api.serverNow();
      const toGo = c.goAt - now;
      const k = count.value;
      if (toGo > 0) {
        const n = String(Math.ceil(toGo / 1000));
        if (k.text !== n || k.cls !== 'bl-count') {
          if (k.text !== n) audio.tick(true);
          count.value = { text: n, cls: 'bl-count' };
        }
      } else if (toGo > -700) {
        if (!k.cls.includes('go')) {
          count.value = { text: t('blast.board.go'), cls: 'bl-count go' };
          audio.ding();
        }
      } else if (!k.cls.includes('hidden')) count.value = { ...k, cls: `${k.cls} hidden` };
      const left = c.endsAt - now;
      clock.value = fmtClock(Math.min(left, c.endsAt - c.goAt));
      const s = Math.ceil(left / 1000);
      if (s !== lastSec && s <= 10 && s > 0 && toGo <= 0) audio.tick(s <= 3);
      lastSec = s;
      const inSudden = now >= c.suddenAt && toGo <= 0 && !c.arenas.every((a) => a.over);
      sudden.value = inSudden;
      if (inSudden && !suddenShown) {
        suddenShown = true;
        audio.alarm();
        audio.setIntensity(1);
      }
    };
    const loop = setInterval(step, 100);
    return () => clearInterval(loop);
  }, []);

  // texts that rise over the stage of arena `a` at tile (tx, ty)
  const [labels, setLabels] = useState<Label[]>([]);
  const labelN = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const label = (a: number, tx: number, ty: number, text: string, cls = '') => {
    const s = stages.current[a];
    if (!s) return;
    const [rx, ry] = s.rel(tx, ty);
    const n = ++labelN.current;
    setLabels((ls) => [...ls, { n, a, left: `${rx * 100}%`, top: `${ry * 100}%`, cls, text }]);
    const id = setTimeout(() => {
      timers.current.delete(id);
      setLabels((ls) => ls.filter((l) => l.n !== n));
    }, 1600);
    timers.current.add(id);
  };
  const [suddenArenas, setSuddenArenas] = useState<number[]>([]);

  // emotes pop up over the head of the player (or their ghost) instead of flying through the TV
  useEmote((pid, emote) => {
    for (const [i, s] of stages.current.entries()) {
      const box = labelEls.current[i];
      if (!box) continue;
      const el = document.createElement('div');
      el.className = 'bl-emote';
      el.append(emoteImg(emote, 48));
      box.append(el);
      if (s.attach(pid, el, EMOTE_MS)) return true;
      el.remove();
    }
    return false;
  });

  const boomAt = useRef(0);
  useGameEvent<BlastHostEvent>((e, now) => {
    if (e.e === 'tick') {
      for (const at of e.t) stages.current[at.a]?.push(at, now ?? api.serverNow());
      return;
    }
    const s = stages.current[e.a];
    if (!s) return;
    if (e.e === 'boom') {
      if (e.nuke) {
        s.nuke(e.x, e.y, e.range ?? 2);
        label(e.a, e.x, e.y, t('blast.board.nuke'), 'chain');
        audio.noise({ t: 0, dur: 1.4, vol: 0.32, hp: 30, lp: 500 });
        audio.noise({ t: 0, dur: 0.3, vol: 0.2, hp: 200, lp: 3000 });
        audio.knock();
        boomAt.current = performance.now();
        return;
      }
      s.boom(e.x, e.y);
      // a chain is one big bang, not ten
      const now = performance.now();
      if (now - boomAt.current > 70) {
        boomAt.current = now;
        audio.noise({ t: 0, dur: 0.45, vol: 0.22, hp: 60, lp: 1100 });
        audio.knock();
      }
    } else if (e.e === 'warp') {
      const a = cur.current.arenas[e.a];
      const pair = a ? portalPair(a.feats.charCodeAt(e.to[1] * a.w + e.to[0]) - 48) : 0;
      const col = parseInt((PORTAL_COLORS[Math.max(0, pair)] ?? '#5ff3ff').slice(1), 16);
      s.warp(e.from, e.to, col);
      audio.whoosh();
    } else if (e.e === 'out') {
      if (e.how === 'lava') {
        s.fall(e.pid);
        audio.noise({ t: 0, dur: 0.6, vol: 0.15, hp: 1500, lp: 6000 });
      } else s.poof(e.pid);
      const b = s.bombers.find((o) => o.look.pid === e.pid);
      if (b) label(e.a, b.cur[0], b.cur[1], '💀', 'out');
      audio.sad();
    } else if (e.e === 'pickup') {
      s.sparkle(e.x, e.y);
      label(
        e.a,
        e.x,
        e.y,
        e.curse ? t(`blast.curse.${e.curse}`) : t(`blast.item.${e.kind}`),
        e.curse ? 'curse' : '',
      );
      audio.coin();
    } else if (e.e === 'pop') {
      const b = s.bombers.find((o) => o.look.pid === e.pid);
      if (b) s.sparkle(b.cur[0], b.cur[1], 0xbfffff);
      audio.pop();
    } else if (e.e === 'gift') {
      s.sparkle(e.x, e.y, 0xd0a0ff);
      label(e.a, e.x, e.y, '🎁');
      audio.blip();
    } else if (e.e === 'chain') {
      const a = cur.current.arenas[e.a];
      if (a) label(e.a, a.w / 2, a.h / 2, t('blast.board.chain', { n: e.n }), 'chain');
      s.shake.add(1);
    } else if (e.e === 'sudden') {
      const a = e.a;
      setSuddenArenas((l) => (l.includes(a) ? l : [...l, a]));
    } else if (e.e === 'over') {
      audio.fanfare();
    }
  });

  const banner = (a: ArenaInfo) => {
    const other = x.arenas.find((o) => o.id !== a.id && !o.over);
    const tm = a.winners.length > 1 ? teamOf(a.winners[0]) : undefined;
    const title = !a.winners.length
      ? t('blast.board.nobody')
      : tm && a.winners.every((p) => teamOf(p)?.id === tm.id)
        ? t('blast.board.teamWins', { name: tm.name })
        : a.winners.length > 1
          ? t('blast.board.draw')
          : t('blast.board.wins', { name: api.player(a.winners[0]).name });
    return (
      <>
        <div class="bl-banner-faces">
          {a.winners.map((p) => (
            <Face p={api.player(p)} size={56} />
          ))}
        </div>
        <div class="bl-banner-title">{title}</div>
        {other && (
          <div class="bl-banner-wait">{t('blast.board.waiting', { name: other.name })}</div>
        )}
      </>
    );
  };
  const k = count.value;
  return (
    <div class={two ? 'bl-play two' : 'bl-play one'}>
      <div class="bl-top">
        <div class="bl-round">
          <IconText
            text={
              (x.final
                ? `🏆 ${t('blast.board.final')}`
                : t('blast.board.round', { n: x.round, total: x.rounds })) +
              (x.arenas[0] && x.arenas[0].map !== 'classic'
                ? ` · ${t(`blast.map.${x.arenas[0].map}`)}`
                : '')
            }
          />
        </div>
        <div class={sudden.value ? 'bl-clock hot' : 'bl-clock'}>
          <Emoji e="⏱" size={16} cls="inline" /> <span>{clock}</span>
        </div>
        <div class={sudden.value ? 'bl-sudden' : 'bl-sudden hidden'}>{t('blast.board.sudden')}</div>
      </div>
      <div class={two ? 'bl-arenas two' : 'bl-arenas one'}>
        {first.arenas.map((a0, i) => {
          const a = x.arenas[i] ?? a0;
          // the players: still in it first, then by place
          const rows = [...a.order].sort((p, q) => (a.places[p] ?? 0) - (a.places[q] ?? 0));
          return (
            <div class={`bl-arena theme${a0.id}${suddenArenas.includes(a0.id) ? ' sudden' : ''}`}>
              {two && <div class="bl-ahead">{t('blast.board.arena', { name: a.name })}</div>}
              <div
                class="bl-stage"
                style={{ aspectRatio: `${a0.w} / ${a0.h}` }}
                ref={(el) => {
                  boxes.current[i] = el;
                }}
              >
                <div
                  class="bl-labels"
                  ref={(el) => {
                    labelEls.current[i] = el;
                  }}
                >
                  {labels
                    .filter((l) => l.a === i)
                    .map((l) => (
                      <div
                        key={l.n}
                        class={l.cls ? `bl-label ${l.cls}` : 'bl-label'}
                        style={{ left: l.left, top: l.top }}
                      >
                        <IconText text={l.text} />
                      </div>
                    ))}
                </div>
                <div class={a.over ? 'bl-banner' : 'bl-banner hidden'}>{a.over && banner(a)}</div>
              </div>
              <div class="bl-roster">
                {rows.map((pid) => {
                  const p = api.player(pid);
                  const place = a.places[pid];
                  const tm = teamOf(pid);
                  const won = a.over && a.winners.includes(pid);
                  return (
                    <div
                      key={pid}
                      class={`bl-pl${place && !won ? ' out' : ''}${won ? ' won' : ''}`}
                      style={{ '--c': p.color, '--tc': tm?.color || 'transparent' }}
                    >
                      <Face p={p} size={26} />
                      <div class="bl-pname">{p.name}</div>
                      <div class="bl-pscore">{String(x.scores[pid] || 0)}</div>
                      {place && !won ? (
                        <div class="bl-pplace">{`${place}.`}</div>
                      ) : won ? (
                        <div class="bl-pplace">
                          <Emoji e="🏆" size={16} cls="inline" />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <div class="bl-watching">
        {x.watching.length > 0 && (
          <>
            <span class="muted">{`${t('blast.board.watching')}: `}</span>
            {x.watching.map((pid) => (
              <Face p={api.player(pid)} size={20} />
            ))}
          </>
        )}
      </div>
      <div class={k.cls}>{k.text}</div>
    </div>
  );
}

// ------------------------------------------------------------------ between the rounds

function Break({ data: d, api }: Props<'break'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.setIntensity(0.2);
    audio.chips(3);
  });
  const byArena = [0, 1]
    .slice(0, d.arenas)
    .map((a) => d.results.filter((r) => r.arena === a).sort((p, q) => p.place - q.place));
  const totals = Object.entries(d.totals).sort((a, b) => b[1] - a[1]);
  return (
    <div class="bl-break">
      <h2 class="bl-break-title">
        {d.round >= d.rounds && d.next === 'end'
          ? t('blast.break.end')
          : t('blast.break.title', { n: d.round })}
      </h2>
      <div class="bl-break-body">
        <div class="bl-break-arenas">
          {byArena.map((rows, i) => (
            <div class="panel bl-results">
              {d.arenas > 1 && (
                <div class="bl-results-title">
                  {t('blast.board.arena', { name: i ? 'B' : 'A' })}
                </div>
              )}
              {rows.map((r) => {
                const p = api.player(r.pid);
                const move = d.up.includes(r.pid) ? '⬆' : d.down.includes(r.pid) ? '⬇' : '';
                return (
                  <div class={r.place === 1 ? 'bl-res first' : 'bl-res'} style={{ '--c': p.color }}>
                    <span class="bl-res-place">{t('blast.break.place', { n: r.place })}</span>
                    <Face p={p} size={28} />
                    <span class="bl-res-name">{p.name}</span>
                    {r.kills ? (
                      <span class="bl-res-kills">
                        <IconText text={t('blast.break.kills', { n: r.kills })} />
                      </span>
                    ) : (
                      <span />
                    )}
                    <span class="bl-res-pts">{`+${r.pts}`}</span>
                    <span class={`bl-res-move${move === '⬆' ? ' up' : move ? ' down' : ''}`}>
                      {move}
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <div class="panel bl-totals">
          {d.teams.length
            ? d.teams.map((tm) => (
                <div class="bl-tot team" style={{ '--c': tm.color }}>
                  <span class="bl-tot-name">{tm.name}</span>
                  <span class="bl-tot-pts">{String(tm.score)}</span>
                </div>
              ))
            : totals.slice(0, 16).map(([pid, n], i) => (
                <div class="bl-tot">
                  <Face p={api.player(pid)} size={22} />
                  <span class="bl-tot-rank">{`${i + 1}.`}</span>
                  <span class="bl-tot-name">{api.player(pid).name}</span>
                  <span class="bl-tot-pts">{String(n)}</span>
                </div>
              ))}
        </div>
      </div>
      {d.next === 'final' ? (
        <div class="bl-next">
          <div>
            <IconText text={`🏆 ${t('blast.break.final')}`} />
          </div>
          <div class="bl-finalists">
            {d.finalists.map((pid) => (
              <Face p={api.player(pid)} size={34} />
            ))}
          </div>
        </div>
      ) : (
        <div class="bl-next">{d.next === 'end' ? t('blast.break.end') : t('blast.break.next')}</div>
      )}
      <TimerBar endsAt={d.endsAt} />
    </div>
  );
}
