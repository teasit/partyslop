/**
 * Game pads in Preact screens. The stick and the buttons of the controller framework
 * (../common/controller) stay custom elements: made once with useWidget, put in place with
 * useMount (./components.tsx).
 *
 *   const stick = useWidget(() => joystick({ label: t('x.player.stick') }));
 *   const boost = useWidget(() => padButton({ label: t('x.player.boost') }, api.emojiImg('⚡', 52)));
 *   usePadSession(pad);
 *   useController(() => ({ send: (s) => api.send({ a: 'pad', ...s }), stick, buttons: [...] }));
 *   return <div class="x-pad" ref={pad}><div ref={useMount(stick)} /> …</div>;
 *
 * The shell around it is shared too (Bombenstimmung, Schnappschuss Spektakel, Vollgas – CSS `.pp-pad*` in
 * shared-player.css, themed with --pp-accent / --pp-panel / --pp-pad-bg):
 *
 *   const [prefs, setPrefs] = usePadPrefs('x.pad');   // size S/M/L, left-handed, inverted axes
 *   <div class={padClass(prefs, 'x-pad')}>
 *     <div class="pp-pad-left">stick</div> <div class="pp-pad-right"><PadGear …/> buttons</div>
 *     <PadToast toast={toast} /> <PadSettings … options={{ size: true, hand: true, invert: true }} />
 *   </div>
 *
 * Inverted axes go to the controller (`ctl.setInvert`), so the game never sees them. A pad that is
 * not a Preact screen renders `PadGear` and `PadSettings` into two boxes of its own and keeps the
 * settings with `loadPadPrefs` / `savePadPrefs` (Vollgas).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { RefObject } from 'preact';
import { Controller, padSession, type ControllerOptions } from '../common/controller/index.js';
import { landscapeOnly } from '../common/landscape.js';
import { wheelScrollsX } from '../common/dom.js';
import { Emoji, IconText, useMount } from './components.js';
import { isPc } from '../common/device.js';
import type { PlayerApi } from '../common/api.js';

/**
 * While the pad is shown: the screen stays on and – with `landscape` – it is played in full screen,
 * held sideways only (see padSession, landscapeOnly; the game itself keeps that between its screens:
 * `screenRouter(…, { landscape: true })`). On a PC it is `.pad-desk`:
 * a column next to the TV picture (the field), played with the keys (`desk: false`: a pad that
 * draws its own view stays as it is). `desk: 'hud'`: no column – the TV picture fills the screen
 * and the pad lies over it, see-through (`.pad-hud`): only what the TV doesn't show (the game's
 * CSS keeps it in a corner). `desk: 'dock'`: the same, but the picture ends above a bar along the
 * bottom (`.pad-dock`, `--dock-h` high) where the game puts its buttons – for a game played with
 * many of them. `isPc()` (/js/common/device.js)
 * says whether to draw them.
 */
export function usePadSession(
  ref: RefObject<HTMLElement | null>,
  { landscape = true, desk = true }: { landscape?: boolean; desk?: boolean | 'hud' | 'dock' } = {},
) {
  // a PC (big screen, mouse and keyboard): the keys play, the TV picture next to the pad is the
  // field – the pad becomes a column beside it (or a HUD over it), without the touch stick and
  // buttons
  const [pc] = useState(() => !!desk && isPc());
  // after every render: a pad whose `class` changes (its player is out) loses what was added to it
  useLayoutEffect(() => {
    const el = ref.current!;
    el.classList.toggle('pad-desk', pc);
    el.classList.toggle('pad-hud', pc && (desk === 'hud' || desk === 'dock'));
    el.classList.toggle('pad-dock', pc && desk === 'dock');
  });
  useEffect(() => {
    const el = ref.current!;
    const release = padSession();
    const gateOff = landscape ? landscapeOnly(el) : null;
    return () => {
      release();
      gateOff?.();
    };
  }, []);
}

/**
 * The controller that sends the pad's state – running while the screen is shown (the ref: its
 * `state` for whoever needs it, set once the screen is mounted).
 */
export function useController(make: () => ControllerOptions): RefObject<Controller | null> {
  const ctl = useRef<Controller | null>(null);
  useEffect(() => {
    const c = new Controller(make());
    ctl.current = c;
    c.start();
    return () => c.stop();
  }, []);
  return ctl;
}

/** Calls `fn` while the screen is shown whenever `el` fires `type` (a pad button's 'press'). */
export function useListener(el: EventTarget, type: string, fn: (e: Event) => void) {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    const f = (e: Event) => latest.current(e);
    el.addEventListener(type, f);
    return () => el.removeEventListener(type, f);
  }, [el, type]);
}

function EmoteBtn({ cls, node, onClick }: { cls: string; node: HTMLElement; onClick: () => void }) {
  const [el] = useState(node);
  return <button class={cls} onClick={onClick} ref={useMount<HTMLButtonElement>(el)} />;
}

/**
 * The server's emotes on a pad (shown over the player on the TV). After one, all wait out
 * `cooldown` – the game's emoteCooldown. `prefix`: the game's classes (bl → .bl-emotes,
 * .bl-emote-btn); `scroll`: the mouse wheel scrolls the strip sideways. A PC shows none: its
 * emotes float above every screen (createEmoteFloat on the player page).
 */
export function EmoteStrip({
  api,
  prefix,
  size,
  cooldown,
  scroll = false,
}: {
  api: PlayerApi<any>;
  prefix: string;
  size: number;
  cooldown: number;
  scroll?: boolean;
}) {
  const [list] = useState(() => (isPc() ? [] : api.emotes()));
  const strip = useRef<HTMLDivElement>(null);
  const until = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useLayoutEffect(() => {
    if (scroll) wheelScrollsX(strip.current!);
    return () => clearTimeout(timer.current);
  }, []);
  // the cooldown: a class (not a prop) – taken off and put on again restarts its animation
  const cool = () => {
    const el = strip.current!;
    el.classList.remove('cool');
    void el.offsetWidth;
    el.classList.add('cool');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => el.classList.remove('cool'), cooldown);
  };
  return (
    <div class={list.length ? `${prefix}-emotes` : `${prefix}-emotes hidden`} ref={strip}>
      {list.map((e) => (
        <EmoteBtn
          cls={`${prefix}-emote-btn`}
          node={api.emoteImg(e, size)}
          onClick={() => {
            const now = Date.now();
            if (now < until.current) return;
            until.current = now + cooldown;
            api.emote(e.id);
            api.vibrate(8);
            cool();
          }}
        />
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ pad settings (⚙)

export type PadSize = 's' | 'm' | 'l';

/** What a player sets on their pad, kept on the phone per game (`localStorage`). */
export interface PadPrefs {
  size: PadSize;
  /** the stick on the right, the buttons on the left */
  lefty: boolean;
  /** left ↔ right (turning, also drag-to-look) */
  invertX: boolean;
  /** forward ↔ backward */
  invertY: boolean;
  /** how the camera is pointed up/down: tilting the phone (default) or dragging on the shutter */
  aim: 'tilt' | 'touch';
}

export const DEFAULT_PAD_PREFS: PadPrefs = {
  size: 'm',
  lefty: false,
  invertX: false,
  invertY: false,
  aim: 'tilt',
};

export function loadPadPrefs(key: string): PadPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(key) || '{}');
    return {
      size: ['s', 'm', 'l'].includes(p.size) ? p.size : 'm',
      lefty: !!p.lefty,
      invertX: !!p.invertX,
      invertY: !!p.invertY,
      aim: p.aim === 'touch' ? 'touch' : 'tilt',
    };
  } catch {
    return { ...DEFAULT_PAD_PREFS };
  }
}

export function savePadPrefs(key: string, p: PadPrefs) {
  try {
    localStorage.setItem(key, JSON.stringify(p));
  } catch {
    /* private mode */
  }
}

/** The pad settings of a game (`key`: its localStorage key) – saved on every change. */
export function usePadPrefs(key: string): [PadPrefs, (p: PadPrefs) => void] {
  const [prefs, setPrefs] = useState(() => loadPadPrefs(key));
  return [
    prefs,
    (p) => {
      savePadPrefs(key, p);
      setPrefs(p);
    },
  ];
}

/**
 * The classes of a pad root for its settings (shared-player.css): `pp-pad size-m` (+ `lefty`).
 * `--hud` scales the top bar, `--ctl` the controls.
 */
export function padClass(p: PadPrefs, extra = ''): string {
  return `pp-pad size-${p.size}${p.lefty ? ' lefty' : ''}${extra ? ` ${extra}` : ''}`;
}

/** Which rows the ⚙ panel offers. */
export interface PadOptions {
  size?: boolean;
  hand?: boolean;
  /** invert left/right and forward/backward (3D games) */
  invert?: boolean;
  /** what the two axes do in this game (default: left / right, forward / backward) */
  labels?: { invertX?: string; invertY?: string };
  /** the camera: tilt the phone or drag on the shutter (3D games with a tilt) */
  aim?: boolean;
}

/**
 * The ⚙ panel of a game pad: size S / M / L, the hand for the stick and (3D games) the inverted
 * axes and how the camera is aimed (tilting the phone, or dragging on the held shutter). Changes apply at once; "Done" closes it. Styled by shared-player.css (`--pp-accent`,
 * `--pp-panel` per game).
 */
export function PadSettings({
  api,
  prefs,
  set,
  open,
  close,
  options = { size: true, hand: true },
}: {
  api: PlayerApi<any>;
  prefs: PadPrefs;
  set: (p: PadPrefs) => void;
  open: boolean;
  close: () => void;
  options?: PadOptions;
}) {
  const { t } = api;
  const opt = (on: boolean, label: string, next: PadPrefs) => (
    <button
      class={on ? 'pp-opt on' : 'pp-opt'}
      aria-pressed={on}
      onClick={(e) => {
        e.stopPropagation();
        set(next);
      }}
    >
      {label}
    </button>
  );
  const flip = (k: 'invertX' | 'invertY', label: string) => (
    <>
      <div class="pp-set-label">{label}</div>
      <div class="pp-set-row">
        {opt(!prefs[k], t('common.pad.normal'), { ...prefs, [k]: false })}
        {opt(prefs[k], t('common.pad.inverted'), { ...prefs, [k]: true })}
      </div>
    </>
  );
  return (
    <div
      class={open ? 'pp-pad-settings' : 'pp-pad-settings hidden'}
      role="dialog"
      aria-label={t('common.pad.settings')}
    >
      <div class="pp-set-title">{t('common.pad.settings')}</div>
      {options.size && (
        <>
          <div class="pp-set-label">{t('common.pad.size')}</div>
          <div class="pp-set-row">
            {(['s', 'm', 'l'] as const).map((z) =>
              opt(prefs.size === z, z.toUpperCase(), { ...prefs, size: z }),
            )}
          </div>
        </>
      )}
      {options.hand && (
        <>
          <div class="pp-set-label">{t('common.pad.hand')}</div>
          <div class="pp-set-row">
            {opt(!prefs.lefty, t('common.pad.righty'), { ...prefs, lefty: false })}
            {opt(prefs.lefty, t('common.pad.lefty'), { ...prefs, lefty: true })}
          </div>
        </>
      )}
      {options.invert && flip('invertX', options.labels?.invertX ?? t('common.pad.invertX'))}
      {options.invert && flip('invertY', options.labels?.invertY ?? t('common.pad.invertY'))}
      {options.aim && (
        <>
          <div class="pp-set-label">{t('common.pad.aim')}</div>
          <div class="pp-set-row">
            {opt(prefs.aim === 'tilt', t('common.pad.aimTilt'), { ...prefs, aim: 'tilt' })}
            {opt(prefs.aim === 'touch', t('common.pad.aimTouch'), { ...prefs, aim: 'touch' })}
          </div>
        </>
      )}
      <button class="pp-opt pp-set-close" onClick={close}>
        {t('common.pad.done')}
      </button>
    </div>
  );
}

/** The ⚙ button that opens PadSettings (in the HUD; the HUD itself lets touches through). */
export function PadGear({ api, onClick }: { api: PlayerApi<any>; onClick: () => void }) {
  return (
    <button class="chip pp-pad-gear" aria-label={api.t('common.pad.settings')} onClick={onClick}>
      <Emoji e="⚙️" size={22} />
    </button>
  );
}

// ------------------------------------------------------------------ toast

export interface PadToastState {
  text: string;
  cls: string;
  on: boolean;
}

/**
 * A short message over the pad ("Boom! …", "+12"): `say(text, cls)` shows it for `ms`, the next
 * one replaces it. Render `<PadToast toast={toast} />`; classes `good`, `bad` (shared-player.css)
 * or the game's own.
 */
export function usePadToast(
  ms = 1800,
): [PadToastState | null, (text: string, cls?: string) => void] {
  const [toast, setToast] = useState<PadToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const say = (text: string, cls = '') => {
    setToast({ text, cls, on: true });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast((o) => o && { ...o, on: false }), ms);
  };
  return [toast, say];
}

export function PadToast({ toast }: { toast: PadToastState | null }) {
  return (
    <div class={toast ? `pp-pad-toast${toast.on ? ' show' : ''} ${toast.cls}` : 'pp-pad-toast'}>
      {toast && <IconText text={toast.text} />}
    </div>
  );
}

/** The keyboard hint at the bottom (only with a mouse: phones don't need it). */
/**
 * The start screen of a pad: a big button over everything (the pad behind is locked – see
 * `Controller.lock`) and a hint. Used to calibrate the tilt: the way the phone is held when Start
 * is tapped becomes level. The tap also counts as the gesture iOS wants for the motion sensors.
 */
export function PadStart({
  api,
  hint,
  onStart,
}: {
  api: PlayerApi<any>;
  hint?: string;
  onStart: () => void;
}) {
  if (!padStartShown()) return null;
  return (
    <div class="pp-pad-start" onPointerDown={(e) => e.stopPropagation()}>
      <button type="button" class="pp-pad-start-btn" onClick={onStart}>
        {api.t('common.pad.start')}
      </button>
      {hint && <div class="pp-pad-start-hint">{hint}</div>}
    </div>
  );
}

/**
 * The preview page (/preview.html) shows a phone fixture as it is in the middle of the round: no
 * start screen over it – unless the fixture's id says it is about it ("start").
 */
export function padStartShown(): boolean {
  if (!document.documentElement.dataset.sample) return true;
  return (new URLSearchParams(location.search).get('phone') || '').includes('start');
}

export function PadKeys({ text }: { text: string }) {
  const [fine] = useState(() => matchMedia('(pointer: fine)').matches);
  return fine ? <div class="pp-pad-keys">{text}</div> : null;
}
