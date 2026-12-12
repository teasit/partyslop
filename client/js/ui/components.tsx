/**
 * Shared Preact components for game screens (see ./screen.tsx). They render the same markup and
 * CSS classes as the DOM helpers in ../common/ui.ts, so they look the same and can be mixed.
 */
import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import type { ComponentChildren, HTMLAttributes } from 'preact';
import { emojiImg, faceEl, gameIcon } from '../common/pixel.js';
import { t } from '../common/i18n.js';
import { serverNow } from '../common/ws.js';
import { useCountdown } from './screen.js';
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

/** The colour of a countdown: cyan, yellow below half, red in the last fifth. */
export const timeColor = (fraction: number) =>
  fraction < 0.2 ? 'var(--red)' : fraction < 0.5 ? 'var(--yellow)' : 'var(--cyan)';

/**
 * Countdown bar that empties until `endsAt` (server time), like timerBar(). `onSecond(sec)` once
 * per remaining second (ticking sounds), `onEnd` at zero. No re-render per frame.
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
  const fill = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const last = useRef<number | null>(null);
  useLayoutEffect(() => {
    last.current = null;
  }, [endsAt]);
  useCountdown(endsAt, serverNow, (left, f) => {
    const el = fill.current!;
    el.style.width = `${f * 100}%`;
    el.style.background = timeColor(f);
    const sec = Math.ceil(left / 1000);
    if (text.current) text.current.textContent = String(sec);
    if (sec !== last.current) {
      if (last.current !== null) onSecond?.(sec);
      last.current = sec;
      if (sec === 0 && endsAt) onEnd?.();
    }
  });
  return (
    <div class={cls}>
      <div class="tbar-track">
        <div class="tbar-fill" ref={fill} />
      </div>
      {label && <div class="tbar-label" ref={text} />}
    </div>
  );
}

/** The bar under an intro that fills up until `endsAt`. */
export function IntroBar({ endsAt }: { endsAt: number }) {
  const fill = useRef<HTMLDivElement>(null);
  useCountdown(endsAt, serverNow, (_left, f) => {
    fill.current!.style.width = `${100 - f * 100}%`;
  });
  return (
    <div class="intro-bar">
      <div class="intro-bar-fill" ref={fill} />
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
