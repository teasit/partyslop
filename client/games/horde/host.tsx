import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useSignal, type Signal } from '@preact/signals';
import { useCss, screenRouter } from '/js/common/ui.js';
import { emoteImg } from '/js/common/pixel.js';
import { screen, useEmote, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Face, HostIntro, IconText } from '/js/ui/components.js';
import { HordeStage, VIEW_H, VIEW_W, type Look } from './scene.js';
import { weaponIcon } from './sprites.js';
import {
  P_ALIVE,
  P_DOWN,
  WEAPON,
  WEAPONS,
  ZOMBIES,
  xpFor,
  MAX_LEVEL,
  type HordeHostEvent,
  type HordeHostView,
  type HordeTypes,
  type PlayerRow,
  type WeaponId,
} from '/shared/games/horde.js';
import type { HostApi } from '/js/common/api.js';

type Api = HostApi<HordeTypes>;
type View = HordeHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/horde/horde.css');

const EMOTE_MS = 2600;
/** how often the cards follow the ticks (ms) */
const CARDS_MS = 100;

/**
 * TV of Hordenalarm: the arena over the whole screen, the wave and the zombies left on top, one
 * card per player at the bottom (level, health, XP, weapon, points), banners for a new wave, a
 * boss, a cleared wave and the end.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, HordeHostEvent>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play) },
    { cls: 'horde', reactions: false },
  );
}

/** A weapon as its pixel picture (`k`: the scale). */
export function WeaponIcon({ w, k = 3 }: { w: WeaponId; k?: number }) {
  const src = useMemo(() => weaponIcon(w, k), [w, k]);
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const c = ref.current!.getContext('2d')!;
    c.clearRect(0, 0, src.width, src.height);
    c.drawImage(src, 0, 0);
  }, [src]);
  return <canvas class="hd-icon" width={src.width} height={src.height} ref={ref} />;
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const rules = [
    t('horde.intro.rule1'),
    t('horde.intro.rule2'),
    <div>
      {t('horde.intro.rule3')}
      <div class="hd-intro-weapons">
        {WEAPONS.map((w) => (
          <span class="hd-intro-weapon">
            <WeaponIcon w={w} k={2} />
            <span>{t(`horde.weapon.${w}`)}</span>
            <span class="muted">{t('horde.intro.level', { n: WEAPON[w].level })}</span>
          </span>
        ))}
      </div>
    </div>,
    t('horde.intro.rule4'),
  ];
  const info = [
    d.waves ? t('horde.intro.waves', { n: d.waves }) : t('horde.intro.endless'),
    t(`horde.map.${d.map}`),
    t(`horde.difficulty.${d.difficulty}`),
  ].join(' · ');
  return <HostIntro game="horde" endsAt={d.endsAt} music="tension" rules={rules} info={info} />;
}

// ------------------------------------------------------------------ the game

/** One card per player: face, name, level, health, XP, weapon, points. */
function Cards({
  api,
  x,
  pids,
  rows,
}: {
  api: Api;
  x: V<'play'>;
  pids: string[];
  rows: Signal<PlayerRow[] | null>;
}) {
  const { t } = api;
  const r = rows.value;
  return (
    <div class="hd-cards">
      {pids.map((pid) => {
        const p = api.player(pid);
        const hero = x.heroes.find((o) => o.pid === pid);
        const i = x.order.indexOf(pid);
        const row = r && i >= 0 ? r[i] : undefined;
        const ratio = row ? Math.max(0, Math.min(1, row[4] / Math.max(1, row[5]))) : 1;
        const down = !!row && !!(row[3] & P_DOWN);
        const dead = !!row && !(row[3] & (P_ALIVE | P_DOWN));
        const w = row ? (WEAPONS[row[6]] ?? 'pistol') : null;
        const need = hero ? (hero.level >= MAX_LEVEL ? 0 : xpFor(hero.level)) : 0;
        return (
          <div
            key={pid}
            class={`hd-card${down ? ' down' : ''}${dead ? ' dead' : ''}`}
            style={{ '--c': p.color }}
          >
            <Face p={p} size={34} />
            <div class="hd-card-body">
              <div class="hd-card-row">
                <span class="hd-name">{p.name}</span>
                <span class="hd-lvl">{hero ? t('horde.board.level', { n: hero.level }) : ''}</span>
              </div>
              <div class="hd-bar">
                <div
                  class={row && ratio <= 0.3 ? 'hd-bar-fill hp low' : 'hd-bar-fill hp'}
                  style={row ? { width: `${ratio * 100}%` } : undefined}
                />
                <span class="hd-hp-text">{row ? `${row[4]}/${row[5]}` : ''}</span>
              </div>
              <div class="hd-bar thin">
                <div
                  class="hd-bar-fill xp"
                  style={
                    hero
                      ? { width: `${need ? Math.min(100, (hero.xp / need) * 100) : 100}%` }
                      : undefined
                  }
                />
              </div>
              <div class="hd-card-row">
                <span class="hd-gun">
                  {w && (
                    <>
                      <WeaponIcon w={w} k={2} />
                      <span>{t(`horde.weapon.${w}`)}</span>
                    </>
                  )}
                </span>
                <span class="hd-pts">{hero ? String(hero.score) : ''}</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function BossBar({ api, boss }: { api: Api; boss: Signal<number | null> }) {
  return (
    <div class={boss.value == null ? 'hd-boss hidden' : 'hd-boss'}>
      <div class="hd-boss-name">{api.t('horde.board.boss')}</div>
      <div class="hd-boss-track">
        <div
          class="hd-boss-fill"
          style={boss.value == null ? undefined : { width: `${boss.value}%` }}
        />
      </div>
    </div>
  );
}

const SigText = ({ s, cls }: { s: Signal<string>; cls: string }) => (
  <div class={cls}>{s.value && <IconText text={s.value} />}</div>
);

/** A text that rises over the stage for a moment. */
interface Label {
  n: number;
  left: string;
  top: string;
  cls: string;
  text: string;
}

function Play({ data: x, api }: Props<'play'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('tension');
    audio.setIntensity(0.4);
  });
  const lookOf = (pid: string): Look => {
    const p = api.player(pid);
    const canvasOf = (facing: 'front' | 'back') =>
      api
        .avatarEl(p, { scale: 1, react: false, facing })
        .querySelector('canvas') as HTMLCanvasElement;
    return { pid, color: p.color || '#ff4f9a', front: canvasOf('front'), back: canvasOf('back') };
  };
  const box = useRef<HTMLDivElement>(null);
  const labelsEl = useRef<HTMLDivElement>(null);
  const stage = useRef<HordeStage | null>(null);
  const known = useRef(new Set(x.order));
  useLayoutEffect(() => {
    const s = new HordeStage(box.current!, {
      map: x.map,
      w: x.w,
      h: x.h,
      tiles: x.tiles,
      looks: x.order.map(lookOf),
    });
    stage.current = s;
    return () => s.destroy();
  }, []);
  // the cards: every player that ever played this game, in the order they came
  const cardPids = useRef<string[]>([]);
  for (const pid of x.order) if (!cardPids.current.includes(pid)) cardPids.current.push(pid);

  // banners: a new wave, a boss, a cleared wave, the end
  const [banner, setBanner] = useState<{
    title: string;
    sub: string;
    cls: string;
    on: boolean;
  } | null>(null);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(bannerTimer.current), []);
  const showBanner = (title: string, cls: string, ms: number, sub = '') => {
    setBanner({ title, sub, cls, on: true });
    clearTimeout(bannerTimer.current);
    if (ms) bannerTimer.current = setTimeout(() => setBanner((b) => b && { ...b, on: false }), ms);
  };

  const prevPhase = useRef(x.phase);
  useLayoutEffect(() => {
    for (const pid of x.order) if (!known.current.has(pid)) stage.current!.addHero(lookOf(pid));
    known.current = new Set(x.order);
    if (x.result)
      showBanner(
        x.result === 'won' ? t('horde.board.won') : t('horde.board.lost', { n: x.wave }),
        x.result,
        0,
      );
    else if (x.phase === 'break' && prevPhase.current !== 'break')
      showBanner(t('horde.board.clear', { n: x.wave }), 'clear', 2600);
    prevPhase.current = x.phase;
  }, [x]);

  // the clock of the countdown and the break (signals: no re-render every 100 ms)
  const count = useSignal<{ text: string; on: boolean }>({ text: '', on: false });
  const phase = useSignal('');
  const cur = useRef(x);
  cur.current = x;
  useLayoutEffect(() => {
    let lastN = -1;
    const step = () => {
      const c = cur.current;
      const left = c.phaseEndsAt - api.serverNow();
      if (c.phase === 'countdown' && left > 0) {
        const n = Math.ceil(left / 1000);
        if (n !== lastN) {
          count.value = { text: String(n), on: true };
          audio.tick(true);
          lastN = n;
        } else if (!count.value.on) count.value = { ...count.value, on: true };
      } else if (count.value.on) count.value = { ...count.value, on: false };
      phase.value =
        c.phase === 'break' && left > 0 ? t('horde.board.next', { s: Math.ceil(left / 1000) }) : '';
    };
    const loop = setInterval(step, 100);
    return () => clearInterval(loop);
  }, []);

  // the cards and the boss bar follow the ticks
  const rows = useSignal<PlayerRow[] | null>(null);
  const boss = useSignal<number | null>(null);
  const cardsAt = useRef(0);

  const [labels, setLabels] = useState<Label[]>([]);
  const labelN = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timers.current.delete(id);
      fn();
    }, ms);
    timers.current.add(id);
  };
  /** a text that rises over the stage at a point of the map */
  const label = (px: number, py: number, text: string, cls = '') => {
    const [rx, ry] = stage.current!.rel(px, py);
    const n = ++labelN.current;
    setLabels((ls) => [...ls, { n, left: `${rx * 100}%`, top: `${ry * 100}%`, cls, text }]);
    later(() => setLabels((ls) => ls.filter((l) => l.n !== n)), 1600);
  };

  // sounds: not more than one per kind and moment
  const last = useRef(new Map<string, number>()).current;
  const once = (key: string, ms: number, fn: () => void) => {
    const now = performance.now();
    if (now - (last.get(key) ?? 0) < ms) return;
    last.set(key, now);
    fn();
  };
  const shotSound = (w: WeaponId) =>
    once(`shot-${w}`, 70, () => {
      if (w === 'shotgun') audio.noise({ t: 0, dur: 0.18, vol: 0.14, hp: 300, lp: 2500 });
      else if (w === 'rifle') audio.noise({ t: 0, dur: 0.22, vol: 0.13, hp: 900, lp: 6000 });
      else if (w === 'launcher')
        audio.tone({ freq: 180, t: 0, dur: 0.15, wave: 'square', vol: 0.08, slide: 90 });
      else audio.noise({ t: 0, dur: 0.05, vol: w === 'smg' ? 0.05 : 0.08, hp: 1500, lp: 5000 });
    });

  useEmote((pid, emote) => {
    const el = document.createElement('div');
    el.className = 'hd-emote';
    el.append(emoteImg(emote, 48));
    labelsEl.current!.append(el);
    if (stage.current!.attach(pid, el, EMOTE_MS)) return true;
    el.remove();
    return false;
  });

  useGameEvent<HordeHostEvent>((e) => {
    const s = stage.current!;
    switch (e.e) {
      case 'tick': {
        s.push(e);
        const now = performance.now();
        if (now - cardsAt.current >= CARDS_MS) {
          cardsAt.current = now;
          rows.value = e.p;
        }
        const b = e.z.find((z) => ZOMBIES[z[3]] === 'boss');
        boss.value = b ? b[5] : null;
        break;
      }
      case 'shot':
        s.muzzle(e.pid, e.w);
        shotSound(e.w);
        break;
      case 'boom':
        s.boom(e.x, e.y, e.r);
        once('boom', 80, () => {
          audio.noise({ t: 0, dur: 0.45, vol: 0.22, hp: 60, lp: 1100 });
          audio.knock();
        });
        break;
      case 'kill':
        s.kill(e.x, e.y, e.kind);
        once('kill', 60, () => audio.noise({ t: 0, dur: 0.08, vol: 0.07, hp: 200, lp: 900 }));
        if (e.kind === 'boss') {
          label(e.x, e.y - 1, t('horde.board.bossDown'), 'big');
          audio.fanfare();
        } else if (e.kind === 'brute') label(e.x, e.y - 1, `+${e.pts}`, 'pts');
        break;
      case 'hit': {
        const at = s.heroAt(e.pid);
        if (at) s.hit(at[0], at[1]);
        once(`hit-${e.pid}`, 200, () =>
          audio.tone({ freq: 140, t: 0, dur: 0.08, wave: 'square', vol: 0.06 }),
        );
        break;
      }
      case 'level': {
        const at = s.heroAt(e.pid);
        if (at) {
          s.sparkle(at[0], at[1] - 0.5, 0xffd23f);
          label(at[0], at[1] - 1.6, t('horde.board.levelUp', { n: e.level }), 'level');
          const unlock = e.unlock;
          if (unlock)
            later(
              () =>
                label(
                  at[0],
                  at[1] - 1.2,
                  t('horde.board.unlock', { w: t(`horde.weapon.${unlock}`) }),
                  'unlock',
                ),
              500,
            );
        }
        audio.achievement();
        break;
      }
      case 'down': {
        const at = s.heroAt(e.pid);
        if (at)
          label(at[0], at[1] - 1.4, t('horde.board.down', { name: api.player(e.pid).name }), 'bad');
        audio.sad();
        break;
      }
      case 'revive': {
        const at = s.heroAt(e.pid);
        if (at) {
          s.sparkle(at[0], at[1] - 0.5, 0x6fdc4a);
          label(at[0], at[1] - 1.4, t('horde.board.revived'), 'good');
        }
        audio.join();
        break;
      }
      case 'pickup':
        s.sparkle(e.x, e.y, e.kind === 'med' ? 0xff4057 : 0x6fdc4a);
        label(e.x, e.y - 0.6, t(`horde.pickup.${e.kind}`), 'good');
        audio.coin();
        break;
      case 'summon':
        s.summon(e.x, e.y);
        audio.whoosh();
        break;
      case 'wave':
        if (e.boss) {
          showBanner(
            t('horde.board.bossWave', { n: e.n }),
            'boss',
            2600,
            t('horde.board.bossHint'),
          );
          audio.alarm();
          audio.setIntensity(1);
        } else {
          showBanner(t('horde.board.waveStart', { n: e.n }), 'wave', 1800);
          audio.ding();
          audio.setIntensity(Math.min(0.9, 0.4 + e.n * 0.05));
        }
        break;
      case 'clear':
        audio.fanfare();
        audio.setIntensity(0.3);
        break;
    }
  });

  const k = count.value;
  return (
    <div class="hd-play">
      <div class="hd-top">
        <div class="hd-wave">
          {x.wave
            ? t(x.waves ? 'horde.board.wave' : 'horde.board.waveEndless', {
                n: x.wave,
                total: x.waves,
              })
            : t('horde.board.ready')}
        </div>
        <div class={x.phase === 'fight' ? 'hd-left' : 'hd-left hidden'}>
          <IconText text={`🧟 ${x.left}`} />
        </div>
        <SigText s={phase} cls="hd-phase" />
      </div>
      <div class="hd-mid">
        <div class="hd-stage" style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}` }} ref={box}>
          <div class="hd-labels" ref={labelsEl}>
            {labels.map((l) => (
              <div
                key={l.n}
                class={l.cls ? `hd-label ${l.cls}` : 'hd-label'}
                style={{ left: l.left, top: l.top }}
              >
                <IconText text={l.text} />
              </div>
            ))}
          </div>
          <div
            class={
              banner ? `hd-banner ${banner.cls}${banner.on ? '' : ' hidden'}` : 'hd-banner hidden'
            }
          >
            {banner && (
              <>
                <div class="hd-banner-title">
                  <IconText text={banner.title} />
                </div>
                {banner.sub && (
                  <div class="hd-banner-sub">
                    <IconText text={banner.sub} />
                  </div>
                )}
              </>
            )}
          </div>
          <BossBar api={api} boss={boss} />
        </div>
      </div>
      <Cards api={api} x={x} pids={cardPids.current} rows={rows} />
      <div class={k.on ? 'hd-count' : 'hd-count hidden'}>{k.text}</div>
    </div>
  );
}
