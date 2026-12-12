/**
 * Shared Preact components for game screens (see ./screen.tsx). They render the same markup and
 * CSS classes as the DOM helpers in ../common/ui.ts, so they look the same and can be mixed.
 */
import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import type { ComponentChildren, HTMLAttributes } from 'preact';
import { emojiImg, faceEl, gameIcon } from '../common/pixel.js';
import { t } from '../common/i18n.js';
import { timeColor, useEverySecond, useTimeLeft } from './time.js';
import type { PublicProfile } from '/shared/protocol.js';

/**
 * An element made by the DOM helpers (pixel art faces, chip stacks, canvases …) inside a
 * component. The node is put in again only when it changes – make it with useMemo.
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

/** A player's pixel face (re-drawn when the player's look changes). */
export function Face({
  p,
  size = 40,
  cls = '',
}: {
  p: PublicProfile;
  size?: number;
  cls?: string;
}) {
  const node = useMemo(() => faceEl(p, size, cls), [p, size, cls]);
  return <Dom node={node} />;
}

/** An emoji of the interface as its pixel-art icon. */
export function Emoji({ e, size = 32, cls = '' }: { e: string; size?: number; cls?: string }) {
  const node = useMemo(() => emojiImg(e, size, cls), [e, size, cls]);
  return <Dom node={node} />;
}

/** A game's icon. */
export function GameIcon({ id, size = 32 }: { id: string; size?: number }) {
  const node = useMemo(() => gameIcon(id, size), [id, size]);
  return <Dom node={node} />;
}

export { timeColor };

/**
 * Countdown bar that empties until `endsAt` (server time), like timerBar(). `onSecond(sec)` once
 * per remaining second (ticking sounds), `onEnd` at zero. Bar and seconds change without a
 * re-render (signals, see ./time.ts).
 */
export function TimerBar({
  endsAt,
  cls = 'tbar',
  label = false,
  onSecond,
  onEnd,
}: {
  endsAt: number | null | undefined;
  cls?: string;
  label?: boolean;
  onSecond?: (sec: number) => void;
  onEnd?: () => void;
}) {
  const left = useTimeLeft(endsAt);
  useEverySecond(left, (sec) => {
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

/** TV intro like hostIntro(): logo, tagline, rules, info chip, progress bar. */
export function HostIntro({
  game,
  logo,
  rules,
  info,
  endsAt,
}: {
  game: string;
  logo?: ComponentChildren;
  rules: ComponentChildren[];
  info?: ComponentChildren;
  endsAt: number;
}) {
  return (
    <div class="intro center-screen g-intro">
      <div class="g-logo">
        {logo ?? <GameIcon id={game} size={72} />}
        <h1>{t(`${game}.name`)}</h1>
      </div>
      <div class="muted tagline">{t(`${game}.tagline`)}</div>
      <Rules title={t('common.howTo')} rules={rules} />
      {info && <div class="chip info">{info}</div>}
      <IntroBar endsAt={endsAt} />
    </div>
  );
}

/** Simple centered phone message, like playerMessage(). */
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

/** Row of player faces that light up once they are done (answered, voted, …), like doneFaces(). */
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
