/**
 * Shared Preact components for game screens (see ./screen.tsx). They render the same markup and
 * CSS classes as the DOM helpers in ../common/ui.ts, so they look the same and can be mixed.
 */
import { usePageLayout } from './layout.js';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren, HTMLAttributes } from 'preact';
import {
  avatarEl,
  faceEl,
  gameIcon,
  looksOf,
  pixelEmoji,
  REACT_MS,
  sized,
  uiIconUrl,
  type AvatarOptions,
  type LiveEl,
  type Look,
} from '../common/pixel.js';
import { MoodBust, type Mood } from '../common/bust.js';
import type { Pose } from '/shared/items.js';
import { splitIcons, uiIconFor } from '/shared/ui-icons.js';
import { fmt, points, t } from '../common/i18n.js';
import { audio } from '../common/audio.js';
import { landscapeHint } from '../common/landscape.js';
import type { Script as HowToScript } from '../common/howto/script.js';
import { HowTo } from './howto.js';
import {
  textEntry,
  type TextEntry as TextEntryWidget,
  type TextEntryOptions,
} from '../common/textinput.js';
import {
  numberPad,
  type NumberPad as NumberPadWidget,
  type NumberPadOptions,
} from '../common/keypad.js';
import type { BaseApi } from '../common/api.js';
import type { Standing } from '/shared/games/common.js';
import { timeColor, useEverySecond, useTimeLeft } from './time.js';
import type { PublicProfile } from '/shared/protocol.js';

/**
 * An element made by the DOM helpers (pixel art faces, chip stacks, canvases …) inside a
 * component. The node is put in again only when it changes – make it with useMemo. It sits in a
 * `display: contents` span: fine for faces and icons, but a widget that measures its parent or is
 * styled with `parent > child` belongs straight into its container – see useMount.
 */
export function Dom({
  node,
  ...props
}: { node: Node | null | undefined } & HTMLAttributes<HTMLSpanElement>) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    ref.current!.replaceChildren(...(node ? [node] : []));
  }, [node]);
  return <span ref={ref} style={{ display: 'contents' }} {...props} />;
}

/**
 * Puts `node` straight into the element the returned ref is attached to – as its first child
 * (`last`: its last), before (after) what the JSX renders there. For widgets that measure their
 * parent or are styled as its children (a map, a board, a drawing pad):
 *
 *   const box = useMount<HTMLDivElement>(map.el);
 *   <div class="geo-map-wrap" ref={box}><div class="geo-zoom">…</div></div>
 */
export function useMount<E extends HTMLElement>(node: Node | null | undefined, last = false) {
  const ref = useRef<E>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !node) return;
    if (last) el.append(node);
    else el.prepend(node);
    return () => {
      if (node.parentNode === el) el.removeChild(node);
    };
  }, [node, last]);
  return ref;
}

/**
 * An imperative widget (number pad, text entry, drawing pad …) made once for the component's
 * life – show its element with useMount (or <Dom node={w.el} />); `destroy(w)` when the component
 * goes.
 */
export function useWidget<T>(make: () => T, destroy?: (w: T) => void): T {
  const w = useMemo(make, []);
  const end = useRef(destroy);
  end.current = destroy;
  useEffect(() => () => end.current?.(w), [w]);
  return w;
}

/**
 * A player's pixel face (re-drawn when the player's look changes). A new `pose` is its resting
 * face from then on – the face stays, so emote reactions (reactAvatars) play on.
 */
export function Face({
  p,
  size = 40,
  cls = '',
  pose = 'idle',
}: {
  p: Look;
  /** pixels of a 1920×1080 screen (tvUnit(): on a 4K TV twice as many), or a CSS length (`4vh`) */
  size?: number | string;
  cls?: string;
  pose?: Pose;
}) {
  const node = useMemo(() => faceEl(p, size, cls, pose), [p, size, cls]);
  useLayoutEffect(() => {
    (node as LiveEl).ppBase?.(pose);
  }, [node, pose]);
  return <Dom node={node} />;
}

/** A player's full pixel avatar, like avatarEl() (re-drawn when the look or an option changes). */
export function Avatar({ p, ...opts }: { p: Look } & AvatarOptions) {
  const key = JSON.stringify(opts);
  const node = useMemo(() => avatarEl(p, opts), [p, key]);
  return <Dom node={node} />;
}

/**
 * A player's avatar from the waist up, showing a mood (MoodBust, ../common/bust.ts): `turn`
 * thinks, `waiting` stands by, `lost` / `timeout` are sad / angry, or any pose. `flash` plays a
 * mood for a moment, every time `flashKey` changes (a turn number, a timestamp), then `mood` again:
 *
 *   <Bust p={p} mood={pid === turn ? 'turn' : 'waiting'} flash={last?.pid === pid ? last.mood : null} flashKey={last?.at} />
 */
export function Bust({
  p,
  mood = 'waiting',
  flash = null,
  flashKey,
  flashMs,
  scale = 4,
  cls = '',
}: {
  p: Look;
  mood?: Mood;
  flash?: Mood | null;
  flashKey?: unknown;
  flashMs?: number;
  scale?: number;
  cls?: string;
}) {
  const bust = useMemo(() => new MoodBust(p, { mood, scale, cls }), [p.id, scale, cls]);
  const look = looksOf(p);
  const seen = useRef(look);
  useLayoutEffect(() => {
    if (seen.current !== look) bust.setPlayer(p);
    seen.current = look;
  }, [bust, look]);
  useLayoutEffect(() => {
    bust.set(mood);
  }, [bust, mood]);
  useLayoutEffect(() => {
    if (flash) bust.flash(flash, flashMs);
  }, [bust, flash, flashKey]);
  useEffect(() => () => bust.destroy(), [bust]);
  return <Dom node={bust.el} />;
}

/**
 * A value that holds for a moment (default REACT_MS), then is null again – for a bust that shows
 * the player something just happened to (`show({ pid, mood: 'timeout' })`) before it goes back to
 * whoever's turn it is.
 */
export function useMoment<T>(ms = REACT_MS): [T | null, (v: T) => void] {
  const [value, setValue] = useState<T | null>(null);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = useCallback(
    (v: T) => {
      clearTimeout(timer.current);
      setValue(v);
      timer.current = window.setTimeout(() => setValue(null), ms);
    },
    [ms],
  );
  return [value, show];
}

/**
 * An emoji of the interface as its pixel-art icon, like emojiImg() – `raw`: always the emoji
 * itself, never a UI icon (content: emotes, memory cards), like rawEmojiImg().
 */
export function Emoji({
  e,
  size = 32,
  cls = '',
  raw = false,
}: {
  e: string;
  size?: number;
  cls?: string;
  raw?: boolean;
}) {
  const icon = raw ? null : uiIconFor(e);
  return (
    <img
      class={`px emoji${icon ? ' ui-icon' : ''}${cls ? ` ${cls}` : ''}`}
      src={icon ? uiIconUrl(icon) : pixelEmoji(e)}
      alt={e}
      {...sized(size)}
      draggable={false}
    />
  );
}

/** Text whose UI-icon emoji become inline icons, like iconText(). */
export function IconText({ text }: { text: string }) {
  return (
    <>
      {splitIcons(String(text)).map((p) =>
        typeof p === 'string' ? p : <Emoji e={p.emoji} size={16} cls="inline" />,
      )}
    </>
  );
}

/** A game's icon (`icon`: the emoji when it has no pixel icon). */
export function GameIcon({ id, size = 32, icon }: { id: string; size?: number; icon?: string }) {
  const node = useMemo(() => gameIcon(id, size, icon), [id, size, icon]);
  return <Dom node={node} />;
}

export { timeColor };

/**
 * Countdown bar that empties until `endsAt` (server time). `tick`: the last 5 seconds (or so many)
 * are heard on the TV, the last 3 louder. `onSecond(sec)` once
 * per remaining second (ticking sounds), `onEnd` at zero. Bar and seconds change without a
 * re-render (signals, see ./time.ts).
 */
export function TimerBar({
  endsAt,
  cls = 'tbar',
  label = false,
  tick = false,
  onSecond,
  onEnd,
}: {
  endsAt: number | null | undefined;
  cls?: string;
  label?: boolean;
  tick?: boolean | number;
  onSecond?: (sec: number) => void;
  onEnd?: () => void;
}) {
  const left = useTimeLeft(endsAt);
  const from = tick === true ? 5 : Number(tick);
  useEverySecond(left, (sec) => {
    if (sec > 0 && sec <= from) audio.tick(sec <= 3);
    onSecond?.(sec);
    if (sec === 0) onEnd?.();
  });
  return (
    <div class={cls}>
      <div class="tbar-track">
        <div class="tbar-fill" style={left.bar} />
      </div>
      {label && <div class="tbar-label">{left.seconds}</div>}
    </div>
  );
}

/** The bar under an intro that fills up until `endsAt`. */
export function IntroBar({ endsAt }: { endsAt: number }) {
  const left = useTimeLeft(endsAt);
  return (
    <div class="intro-bar">
      <div class="intro-bar-fill" style={left.fill} />
    </div>
  );
}

/** Rules that slide in one after the other. */
export function Rules({ title, rules }: { title: ComponentChildren; rules: ComponentChildren[] }) {
  return (
    <div class="panel rules">
      <h2>{title}</h2>
      <ol>
        {rules.map((r, i) => (
          <li class="slide-up" style={{ animationDelay: `${i * 0.6}s` }}>
            {r}
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * TV intro: logo, tagline, rules, info chip, progress bar – and its music. `howto`: how the phone
 * is held and moved, as an animation next to the rules (/js/common/howto).
 */
export function HostIntro({
  game,
  logo,
  rules,
  info,
  endsAt,
  music = 'thinking',
  afterRules,
  aside,
  howto,
  children,
}: {
  game: string;
  logo?: ComponentChildren;
  rules: ComponentChildren[];
  /** right under the rules (the pairings …) */
  afterRules?: ComponentChildren;
  /** next to the rules, on the right (a preview of the map …) */
  aside?: ComponentChildren;
  /** how to hold and move the phone, next to the rules (under `aside`) */
  howto?: HowToScript;
  info?: ComponentChildren;
  endsAt: number;
  /** null: no music of its own */
  music?: string | null;
  /** more at the end (a teams bar …) */
  children?: ComponentChildren;
}) {
  useEffect(() => {
    if (music) audio.playMusic(music);
  }, []);
  return (
    <div class="intro center-screen g-intro">
      <div class="g-logo">
        {logo ?? <GameIcon id={game} size={72} />}
        <h1>{t(`${game}.name`)}</h1>
      </div>
      <div class="muted tagline">{t(`${game}.tagline`)}</div>
      {aside || howto ? (
        <div class="g-intro-body">
          <Rules title={t('common.howTo')} rules={rules} />
          <div class="g-intro-aside">
            {aside}
            {howto && (
              <HowTo script={howto} class={aside ? 'g-intro-howto small' : 'g-intro-howto'} />
            )}
          </div>
        </div>
      ) : (
        <Rules title={t('common.howTo')} rules={rules} />
      )}
      {afterRules}
      {info && <div class="chip info">{info}</div>}
      <IntroBar endsAt={endsAt} />
      {children}
    </div>
  );
}

/** Simple centered phone message. */
export function PlayerMessage({
  text,
  icon,
  blink = true,
}: {
  text: ComponentChildren;
  icon?: string;
  blink?: boolean;
}) {
  return (
    <div class="p-center">
      {icon && <Emoji e={icon} size={72} />}
      <div class={blink ? 'big blink' : 'big'}>{text}</div>
    </div>
  );
}

/** Row of player faces that light up once they are done (answered, voted, …). */
export function DoneFaces({
  players,
  done,
}: {
  players: PublicProfile[];
  done: (pid: string) => boolean;
}) {
  return (
    <div class="g-faces">
      {players.map((p) => (
        <div class={done(p.id) ? 'g-face done' : 'g-face'} key={p.id}>
          <Face p={p} size={40} />
          <div class="n">{p.name}</div>
          {done(p.id) && <div class="tick">✔</div>}
        </div>
      ))}
    </div>
  );
}

/**
 * Phone intro: the game's icon, "get ready" and the rules. `landscape`: the
 * play screens of this game are landscape only – the intro tells the players beforehand.
 * `howto`: how the phone is held and moved, as an animation under the rules (/js/common/howto).
 */
export function PlayerIntro({
  game,
  icon,
  rules,
  title = t('common.getReady'),
  landscape = false,
  howto,
  before,
  children,
}: {
  game: string;
  /** another icon for the game's picture (a quiz variant's own, see GameIcon) */
  icon?: string;
  rules: ComponentChildren[];
  title?: ComponentChildren;
  landscape?: boolean;
  howto?: HowToScript;
  /** above the icon (a team chip …) */
  before?: ComponentChildren;
  /** more at the end */
  children?: ComponentChildren;
}) {
  const hint = useMemo(() => (landscape ? landscapeHint() : null), [landscape]);
  const box = useRef<HTMLDivElement>(null);
  // a PC shows only the TV picture (it has the rules) – unless there is something to press here
  usePageLayout('watch', () => !box.current!.querySelector('button, input, textarea, select'));
  return (
    <div class={howto ? 'p-center g-pintro with-howto' : 'p-center g-pintro'} ref={box}>
      {before}
      <GameIcon id={game} size={80} icon={icon} />
      <div class="qp-big">{title}</div>
      {howto ? (
        // upright: the animation first; sideways: next to the rules
        <div class="g-pintro-body">
          <HowTo script={howto} class="g-pintro-howto" />
          <PlayerRules rules={rules} />
        </div>
      ) : (
        <PlayerRules rules={rules} />
      )}
      <div class="muted">{t('common.watchScreen')}</div>
      {hint && <Dom node={hint} />}
      {children}
    </div>
  );
}

function PlayerRules({ rules }: { rules: ComponentChildren[] }) {
  return (
    <div class="panel">
      <ol class="qp-rules">
        {rules.map((r) => (
          <li>{r}</li>
        ))}
      </ol>
    </div>
  );
}

/** TV standings with bars that grow one after the other. */
export function Standings({
  api,
  standings,
  title = t('common.standings'),
  label = (s: number) => points(s),
}: {
  api: Pick<BaseApi, 'player'>;
  standings: (Standing & { delta?: number })[];
  title?: ComponentChildren;
  label?: (score: number) => string;
}) {
  const max = Math.max(1, ...standings.map((s) => s.score));
  const compact = standings.length > 8;
  return (
    <div class="g-standings-wrap">
      <h2 class="g-standings-title">{title}</h2>
      <div class={standings.length > 12 ? 'g-standings cols2' : 'g-standings'}>
        {standings.map((s, i) => (
          <StandRow
            key={s.pid}
            api={api}
            s={s}
            i={i}
            compact={compact}
            width={(Math.max(0, s.score) / max) * 100}
            label={label}
          />
        ))}
      </div>
    </div>
  );
}

function StandRow({
  api,
  s,
  i,
  compact,
  width,
  label,
}: {
  api: Pick<BaseApi, 'player'>;
  s: Standing & { delta?: number };
  i: number;
  compact: boolean;
  width: number;
  label: (score: number) => string;
}) {
  const p = api.player(s.pid);
  // the bar grows in after the row slid in
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    const h = setTimeout(() => setGrown(true), 200 + i * 80);
    return () => clearTimeout(h);
  }, []);
  return (
    <div
      class={compact ? 'g-stand-row slide-up compact' : 'g-stand-row slide-up'}
      style={{ animationDelay: `${i * 0.08}s` }}
    >
      <div class="place">{s.rank}.</div>
      <Face p={p} size={compact ? 28 : 40} />
      <div class="sname">{p.name}</div>
      <div class="bar">
        <div class="bar-fill" style={{ width: `${grown ? width : 0}%`, background: p.color }} />
      </div>
      <div class="sc">{label(s.score)}</div>
      <div class="delta">{s.delta ? `+${s.delta}` : ''}</div>
    </div>
  );
}

/** Team scoreboard for team games. */
export function TeamsBar({
  api,
  teams,
  active = null,
  faces = true,
}: {
  api: Pick<BaseApi, 'player'>;
  teams: { id: number; name: string; color: string; members: string[]; score: number }[];
  active?: number | null;
  faces?: boolean;
}) {
  return (
    <div class="g-teams">
      {teams.map((tm) => (
        <div
          key={tm.id}
          class={tm.id === active ? 'g-team active' : 'g-team'}
          style={{ '--team': tm.color }}
        >
          <div>
            <div class="tname">{tm.name}</div>
            {faces && (
              <div class="row">
                {tm.members.map((pid) => (
                  <Face key={pid} p={api.player(pid)} size={22} />
                ))}
              </div>
            )}
          </div>
          <div class="tscore">{tm.score}</div>
        </div>
      ))}
    </div>
  );
}

/**
 * A button that costs coins: its label with the price, then the coin icon, on one line
 * ("Karte kaufen 3 🪙" – the number and the coin need no words). The aria-label adds the word for
 * coins. `label` already holds the price (e.g. t('songs.player.buy', { n: price })).
 */
export function CoinButton({
  cls,
  label,
  price,
  disabled,
  onClick,
}: {
  /** classes, space-separated ("btn yellow") */
  cls: string;
  label: string;
  price: number;
  disabled?: boolean;
  onClick: () => void;
}) {
  const coins = price === 1 ? t('common.coin') : t('common.coins', { n: fmt(price) });
  return (
    <button
      class={`${cls} coin-btn`}
      disabled={disabled}
      onClick={onClick}
      aria-label={`${label} (${coins})`}
    >
      <span>{label}</span>
      <Emoji e="🪙" size={16} />
    </button>
  );
}

/** The round ✕, like closeBtn(). `label` says what it closes or takes away. */
export function CloseButton({
  label = t('common.close'),
  small,
  onClick,
}: {
  label?: string;
  small?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      class={`btn ghost icon${small ? ' small' : ''}`}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <span class="pixel-x" />
    </button>
  );
}

/** A button that asks "Sicher?" before doing something destructive, like confirmBtn(). */
export function ConfirmButton({
  cls,
  label,
  onConfirm,
}: {
  /** classes, space-separated ("btn red small") */
  cls: string;
  label: ComponentChildren;
  onConfirm: () => void;
}) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const h = setTimeout(() => setSure(false), 3000);
    return () => clearTimeout(h);
  }, [sure]);
  return (
    <button
      class={cls}
      data-sure={sure ? '1' : undefined}
      onClick={() => {
        if (sure) onConfirm();
        setSure(!sure);
      }}
    >
      {sure ? t('common.sure') : label}
    </button>
  );
}

/**
 * The phones' text entry (textEntry(): field, counter, send button, auto-send before `deadline`)
 * – made once per component; give it a `key` to start over (a new prompt). `onReady(w)` gets the
 * widget (setError, set, setDisabled …). `hidden` keeps it (and what is typed) but hides it.
 */
export function TextEntry({
  focus = false,
  hidden = false,
  deadline,
  onSubmit,
  onReady,
  ...opts
}: TextEntryOptions & {
  focus?: boolean;
  hidden?: boolean;
  onReady?: (w: TextEntryWidget) => void;
}) {
  const latest = useRef(onSubmit);
  latest.current = onSubmit;
  const w = useWidget(
    () => textEntry({ ...opts, deadline, onSubmit: (text) => latest.current?.(text) }),
    (e) => e.setDeadline(null),
  );
  useEffect(() => {
    w.setDeadline(deadline);
  }, [deadline]);
  useLayoutEffect(() => {
    w.el.classList.toggle('hidden', hidden);
  }, [hidden]);
  useEffect(() => {
    onReady?.(w);
    if (focus) w.focus();
  }, []);
  return <Dom node={w.el} />;
}

/**
 * The phones' number keypad (numberPad()) – made once per component (give it a `key` to start
 * over). `onReady(w)` gets the widget (value, set).
 */
export function NumberPad({
  onSubmit,
  onReady,
  ...opts
}: NumberPadOptions & { onReady?: (w: NumberPadWidget) => void }) {
  const latest = useRef(onSubmit);
  latest.current = onSubmit;
  const w = useWidget(() => numberPad({ ...opts, onSubmit: (v) => latest.current(v) }));
  useEffect(() => {
    onReady?.(w);
  }, []);
  return <Dom node={w.el} />;
}
