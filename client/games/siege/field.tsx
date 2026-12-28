/**
 * The battlefield as a component: the stage, and over it what one can tap – the building sites and
 * the starts of the paths. The TV shows it, too, only without anything to tap.
 */
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren, RefObject } from 'preact';
import { TickQueue } from '/js/common/ticks.js';
import type { BaseApi } from '/js/common/api.js';
import {
  H,
  MAPS,
  px,
  W,
  type FieldInfo,
  type SiegeEvent,
  type SiegePlayerEvent,
  type SiegeTick,
  type TowerId,
} from '/shared/games/siege.js';
import { SiegeStage } from './scene.js';

/** the name of a path */
export const LETTER = ['A', 'B', 'C'];

export interface Picked {
  site: number;
  /** the tower whose reach is shown (one that stands there, or that one could build) */
  tower?: TowerId;
  level?: number;
}

export interface FieldHandle {
  /** what happened (from the game's event handler) */
  event(e: SiegeEvent | SiegePlayerEvent, now?: number): void;
}

const at = ([x, y]: readonly [number, number]) => ({
  left: `${(x / W) * 100}%`,
  top: `${(y / H) * 100}%`,
});

/** where the letter of a path stands: at its start, but inside the picture */
function startOf(f: FieldInfo, route: number): [number, number] {
  const [x, y] = px(MAPS[f.map].routes[route][0]);
  return [Math.max(20, Math.min(W - 20, x)), Math.max(48, Math.min(H - 16, y))];
}

export function Field({
  api,
  field,
  handle,
  picked = null,
  onSite,
  route,
  onRoute,
  children,
}: {
  api: Pick<BaseApi, 't' | 'serverNow'>;
  field: FieldInfo;
  handle: RefObject<FieldHandle | null>;
  picked?: Picked | null;
  onSite?: (site: number) => void;
  /** the chosen path */
  route?: number;
  onRoute?: (route: number) => void;
  children?: ComponentChildren;
}) {
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<SiegeStage | null>(null);
  const [ticks] = useState(() => new TickQueue<SiegeTick>(api.serverNow));
  useLayoutEffect(() => {
    const s = new SiegeStage(box.current!, field);
    stage.current = s;
    s.before = () => ticks.due().forEach((t) => s.push(t));
    handle.current = {
      event(e, now) {
        if (e.e === 'tick') ticks.push(e, now);
        else if (e.e === 'hit') s.hit(e.hearts);
      },
    };
    return () => {
      handle.current = null;
      s.destroy();
    };
  }, []);
  useLayoutEffect(() => stage.current!.setField(field), [field]);
  const fallen = field.held !== null && field.hearts <= 0;
  useLayoutEffect(() => {
    if (fallen) stage.current!.fall();
  }, [fallen]);
  useLayoutEffect(
    () => stage.current!.select(picked?.site ?? null, picked?.tower, picked?.level),
    [picked?.site, picked?.tower, picked?.level],
  );
  const map = MAPS[field.map];
  return (
    <div class="siege-field">
      <div class="siege-stage" ref={box} />
      {onSite &&
        map.sites.map((site, i) => (
          <button
            key={i}
            class={field.towers.some((t) => t.site === i) ? 'siege-site' : 'siege-site free'}
            style={at(px(site))}
            aria-label={api.t('siege.player.site', { n: i + 1 })}
            aria-pressed={picked?.site === i}
            onClick={() => onSite(i)}
          />
        ))}
      {map.routes.map((_, i) => {
        const open = i < field.open;
        const cls = `siege-start r${i}${open ? '' : ' shut'}${route === i ? ' on' : ''}`;
        return onRoute ? (
          <button
            key={i}
            class={cls}
            style={at(startOf(field, i))}
            disabled={!open}
            onClick={() => onRoute(i)}
          >
            {LETTER[i]}
          </button>
        ) : (
          <span key={i} class={cls} style={at(startOf(field, i))}>
            {LETTER[i]}
          </span>
        );
      })}
      {children}
    </div>
  );
}
