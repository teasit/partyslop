/**
 * Vollgas – the flight over the track before the countdown, on the TV and on every phone: how far it
 * is, and what stands over the picture. The camera: `KartScene.flyover`.
 */
import { h } from '/js/common/dom.js';
import { COUNTDOWN_MS } from '/shared/games/kart.js';

/** `n`: ms since the start signal (negative before it) */
export const flying = (n: number) => n < -COUNTDOWN_MS;

export class Flight {
  /** when this screen had its first picture: a slow one sees the whole track, too, only faster */
  private from: number | null = null;

  /** How far the flight is, 0 … 1 (null: it is over). */
  at(n: number): number | null {
    if (!flying(n)) return null;
    this.from ??= Math.min(n, -COUNTDOWN_MS - MIN_MS);
    return Math.max(0, Math.min(1, (n - this.from) / (-COUNTDOWN_MS - this.from)));
  }
}
/** … but never the whole track in less than this (ms) */
const MIN_MS = 3000;

/** The name of the track and its laps, and below them `skip`. */
export function flyTitle(
  d: { track: string; laps: number; race: number; races: number },
  { t }: { t(key: string, vars?: Record<string, string | number>): string },
  skip: HTMLElement,
): HTMLElement {
  return h(
    'div.kt-fly',
    h('div.kt-fly-name', t(`kart.track.${d.track}`)),
    h(
      'div.kt-fly-sub',
      `${t('kart.board.race', { n: d.race, total: d.races })} · ${t('kart.fly.laps', { n: d.laps })}`,
    ),
    skip,
  );
}
