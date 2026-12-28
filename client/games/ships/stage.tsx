/**
 * The sea on a page (TV, phone, PC): the 3D scene, over it the names of the captains with what is
 * left of their fleets, and the caption while a ship goes down. The page around it says what the
 * scene shows.
 */
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren, RefObject } from 'preact';
import { useEmote, useOnce } from '/js/ui/screen.js';
import { Emoji, Face } from '/js/ui/components.js';
import type { BaseApi } from '/js/common/api.js';
import type { SeaView, Ship, Volley } from '/shared/games/ships.js';
import type { Inset } from './camera.js';
import { SeaScene, type Beat } from './scene.js';

/** The seas of a battle that hasn't begun. */
export const calm = (pids: string[], fleet: number[]): SeaView[] =>
  pids.map((pid) => ({ pid, misses: [], hits: [], sunk: [], left: [...fleet] }));

/** What is left of a fleet: every ship as a row of cells, the lost ones dark. */
export function Pips({ sea }: { sea: SeaView }) {
  const all = [
    ...sea.left.map((len) => ({ len, gone: false })),
    ...sea.sunk.map((s) => ({ len: s.len, gone: true })),
  ].sort((a, b) => b.len - a.len || Number(a.gone) - Number(b.gone));
  return (
    <span class="sv-pips">
      {all.map((s, i) => (
        <span key={i} class={s.gone ? 'sv-pip gone' : 'sv-pip'}>
          {Array.from({ length: s.len }, (_, k) => (
            <i key={k} />
          ))}
        </span>
      ))}
    </span>
  );
}

export interface SeaStageProps {
  api: BaseApi;
  /** remembers the picture size of this device */
  name: string;
  size: number;
  seas: SeaView[];
  volley?: Volley | null;
  inset?: Inset;
  /** the scene, once it is made */
  scene: RefObject<SeaScene | null>;
  /** plays the sounds here */
  sound: boolean;
  /** under the name: points, "ready" */
  note?: (pid: string) => ComponentChildren;
  /** marks a name: whose turn it is */
  active?: string | null;
  onBeat?: (b: Beat) => void;
  children?: ComponentChildren;
}

export function SeaStage(p: SeaStageProps) {
  const { api, scene } = p;
  const { t, audio } = api;
  const box = useRef<HTMLDivElement>(null);
  const tags = useRef(new Map<string, HTMLElement>());
  const [seas, setSeas] = useState(p.seas);
  const [sunk, setSunk] = useState<{ by: string; sea: string; ship: Ship; last: boolean } | null>(
    null,
  );
  const props = useRef(p);
  props.current = p;

  const beat = (b: Beat) => {
    const { sound, onBeat } = props.current;
    onBeat?.(b);
    if (b.kind === 'down') setSunk({ by: b.by, sea: b.sea, ship: b.ship, last: b.last });
    if (b.kind === 'gone' || b.kind === 'up') setSunk(null);
    if (!sound) return;
    if (b.kind === 'fire') {
      audio.fx('cannon', { vol: 0.7 });
      audio.fx('bombWhistle', { vol: 0.35, wait: 0.35 });
    } else if (b.kind === 'hit') audio.fx('explosion');
    else if (b.kind === 'miss') audio.fx('splash');
    else if (b.kind === 'up') audio.fx('depthCharge');
    else if (b.kind === 'blast') audio.fx('grenade');
    else if (b.kind === 'down') {
      audio.fx('bigExplosion');
      audio.fx('debris', { wait: 0.7 });
      audio.fx('splash', { wait: 1.5, rate: 0.7 });
    }
  };

  useOnce(() => {
    if (p.sound)
      audio.loadFx(
        'cannon',
        'bombWhistle',
        'explosion',
        'splash',
        'depthCharge',
        'grenade',
        'bigExplosion',
        'debris',
      );
  });
  useLayoutEffect(() => {
    const s = (scene.current = new SeaScene({
      parent: box.current!,
      captains: p.seas.map(({ pid }) => {
        const who = api.player(pid);
        return { pid, color: who.color, look: who };
      }),
      seas: p.seas,
      size: p.size,
      now: api.serverNow,
      key: p.name,
    }));
    if (p.inset) s.inset = p.inset;
    s.onBeat = beat;
    s.onSeas = setSeas;
    s.onView = () => {
      for (const [pid, el] of tags.current) {
        const at = s.label(pid);
        el.style.visibility = at ? '' : 'hidden';
        if (!at) continue;
        el.style.left = `${at.x.toFixed(2)}%`;
        el.style.top = `${at.y.toFixed(2)}%`;
        el.style.setProperty('--w', `${at.w.toFixed(1)}cqw`);
      }
    };
    return () => {
      scene.current = null;
      s.destroy();
    };
  }, []);
  useLayoutEffect(() => {
    scene.current?.update(p.seas, p.volley ?? null);
  }, [p.seas, p.volley]);
  useEmote((pid, emote) => {
    // (a figure shows feelings; every other emote pops up where the page has room)
    if (!emote.emotion || !seas.some((s) => s.pid === pid)) return false;
    scene.current?.emote(pid, emote);
    return true;
  });

  return (
    <div class="sv-sea">
      <div class="sv-3d" ref={box} />
      {seas.map((s) => {
        const who = api.player(s.pid);
        const cls = ['sv-tag', s.left.length ? '' : 'out', p.active === s.pid ? 'on' : ''];
        return (
          <div
            key={s.pid}
            class={cls.filter(Boolean).join(' ')}
            style={{ '--c': who.color }}
            ref={(el) => {
              if (el) tags.current.set(s.pid, el);
              else tags.current.delete(s.pid);
            }}
          >
            <span class="sv-name">
              <b>{who.name}</b>
              {p.note && <span class="sv-note">{p.note(s.pid)}</span>}
            </span>
            <Pips sea={s} />
          </div>
        );
      })}
      {p.children}
      {sunk && (
        <div class="sv-sunk" key={`${sunk.sea}${sunk.ship.x}-${sunk.ship.y}`}>
          <div class="sv-sunk-big">
            {t('ships.board.sunk', { ship: t(`ships.ship.${sunk.ship.len}`) })}
          </div>
          <div class="sv-sunk-who">
            <Face p={api.player(sunk.by)} size={32} />
            {t('ships.board.sunkBy', {
              name: api.player(sunk.by).name,
              victim: api.player(sunk.sea).name,
            })}
          </div>
          {sunk.last && (
            <div class="sv-sunk-out">
              <Emoji e="🏳️" size={24} cls="inline" /> {t('ships.board.out')}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
