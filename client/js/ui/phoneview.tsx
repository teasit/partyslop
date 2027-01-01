/**
 * The field on the phone, under the game pad: a game whose field is on the TV can show it on the
 * phone too, with the own player in the middle – so nobody needs a TV. Every player switches it on
 * the phone (📱/📺 in the pad's HUD); a lobby without a TV starts with it on.
 *
 *   const view = usePhoneView(api, 'blast');
 *   const stage = useRef<MyStage | null>(null);          // the ticks go to stage.current?.push(…)
 *   <div class={`my-pad${view.on ? ' pp-viewing' : ''}`}>
 *     <PhoneField view={view} stage={stage} make={(box) => new MyStage(box, …)} />
 *     … <PhoneViewButton view={view} say={say} /> …
 *   </div>
 *
 * The game brings its stage (a class that draws into `box` until `destroy()`); FollowCam
 * (/js/common/follow-cam.js) says what is in the middle. `.pp-viewing` lets the field shine
 * through the controls. No sounds here: they come from the TV or the lobby's speaker.
 * Between the rounds PhoneTop shows the standings that are otherwise only on the TV.
 */
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { RefObject } from 'preact';
import type { BaseApi, PlayerApi } from '../common/api.js';
import { isPc } from '../common/device.js';
import { t } from '../common/i18n.js';
import type { Standing } from '/shared/games/common.js';
import { Emoji, Face } from './components.js';

export interface PhoneView {
  /** false on a PC: it has the TV picture */
  can: boolean;
  on: boolean;
  set: (on: boolean) => void;
}

/**
 * Whether this phone shows the field, and the switch for it. Remembered on the phone per game
 * (`<game>.view`), with and without a TV apart: without one it is on until the player turns it
 * off, with one the other way round.
 */
export function usePhoneView(api: Pick<PlayerApi, 'room'>, game: string): PhoneView {
  const [can] = useState(() => !isPc());
  const [tv] = useState(() => !!api.room()?.tv);
  const key = tv ? `${game}.view.tv` : `${game}.view`;
  const [on, setOn] = useState(() => {
    let kept: string | null = null;
    try {
      kept = localStorage.getItem(key);
    } catch {
      /* private mode */
    }
    // (a tablet can have the TV picture next to the pad: no need for a second one)
    return kept ? kept === 'on' : !tv && !document.body.classList.contains('tv-split');
  });
  return {
    can,
    on: can && on,
    set: (v) => {
      setOn(v);
      try {
        localStorage.setItem(key, v ? 'on' : 'off');
      } catch {
        /* private mode */
      }
    },
  };
}

/** The switch in the pad's HUD. `say`: the pad's toast. */
export function PhoneViewButton({ view, say }: { view: PhoneView; say: (text: string) => void }) {
  if (!view.can) return null;
  return (
    <button
      class="btn tile pp-pad-btn pp-pad-gear pp-view-btn"
      aria-label={t('common.pad.view')}
      aria-pressed={view.on}
      onClick={() => {
        say(t(view.on ? 'common.pad.viewOff' : 'common.pad.viewOn'));
        view.set(!view.on);
      }}
    >
      <Emoji e={view.on ? '📱' : '📺'} size={22} />
    </button>
  );
}

interface FieldProps<S> {
  /** the stage while the field is shown, null while it is off */
  stage: RefObject<S | null>;
  /** makes the stage in the box (as big as the pad) */
  make: (box: HTMLDivElement) => S;
}

/** The picture under the pad (the pad's first child). */
export function PhoneField<S extends { destroy(): void }>({
  view,
  ...field
}: FieldProps<S> & { view: PhoneView }) {
  return view.on ? <Field {...field} /> : null;
}

function Field<S extends { destroy(): void }>({ stage, make }: FieldProps<S>) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const s = make(box.current!);
    stage.current = s;
    return () => {
      stage.current = null;
      s.destroy();
    };
  }, []);
  return <div class="pp-view" ref={box} aria-hidden="true" />;
}

/** The standings on a phone that plays without looking at the TV. `me`: the own row. */
export function PhoneTop({
  api,
  top,
  me,
}: {
  api: Pick<BaseApi, 'player'>;
  top: Standing[];
  me?: string;
}) {
  return (
    <div class="pp-top">
      {top.map((r) => (
        <div key={r.pid} class={r.pid === me ? 'pp-top-row me' : 'pp-top-row'}>
          <span>{`${r.rank}.`}</span>
          <Face p={api.player(r.pid)} size={22} />
          <span class="pp-top-name">{api.player(r.pid).name}</span>
          <span>{r.score}</span>
        </div>
      ))}
    </div>
  );
}
