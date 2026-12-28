import { h } from '/js/common/dom.js';
import type { KeyEvent, StreetSpot } from '/shared/games/geo.js';

/** What we use of the Google Maps JavaScript API. */
interface Panorama {
  setPano(id: string): void;
  getPov(): { heading: number; pitch: number };
  setPov(pov: { heading: number; pitch: number }): void;
  setZoom(zoom: number): void;
}
interface StreetLib {
  StreetViewPanorama: new (el: HTMLElement, options: Record<string, unknown>) => Panorama;
  StreetViewService: new () => {
    getPanorama(request: {
      location: { lat: number; lng: number };
      radius: number;
      preference: 'nearest';
      sources: string[];
    }): Promise<{ data: { location?: { pano: string } | null } }>;
  };
}
type MapsWindow = Window & {
  google?: { maps?: { importLibrary?(name: 'streetView'): Promise<unknown> } };
  gm_authFailure?: () => void;
  ppMapsReady?: () => void;
};

export type StreetResult = 'ok' | 'none' | 'error';

/** metres around the place; Google advises at most 1 km for the nearest panorama */
const RADIUS = 1000;
const TIMEOUT_MS = 10_000;
/** degrees per second the TV turns */
const SPIN = 6;

let lib: Promise<StreetLib> | null = null;
/** Google refused the key: no use trying again before the page is loaded anew */
let refused = false;
const onRefused = new Set<() => void>();

function loadLib(apiKey: string): Promise<StreetLib> {
  const w = window as MapsWindow;
  lib ??= new Promise<void>((resolve, reject) => {
    if (w.google?.maps?.importLibrary) return resolve();
    w.gm_authFailure = () => {
      refused = true;
      for (const fn of onRefused) fn();
    };
    w.ppMapsReady = resolve;
    const s = document.createElement('script');
    const q = new URLSearchParams({
      key: apiKey,
      v: 'weekly',
      loading: 'async',
      callback: 'ppMapsReady',
    });
    s.src = `https://maps.googleapis.com/maps/api/js?${q}`;
    s.onerror = () => {
      s.remove();
      lib = null; // offline: the next question tries again
      reject(new Error('Google Maps did not load'));
    };
    document.head.append(s);
  }).then(() => w.google!.maps!.importLibrary!('streetView') as Promise<StreetLib>);
  return lib;
}

/** this page, for the server's count */
const PAGE = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) =>
  b.toString(16).padStart(2, '0'),
).join('');
/** the key, once the server gave it */
let key: string | null = null;
let waiting: ((key: string | null) => void)[] = [];

/** An event of the game: is it the server's answer to this page? */
export function onKey(e: KeyEvent) {
  if (e.page !== PAGE) return;
  key = e.apiKey;
  for (const fn of waiting) fn(key);
  waiting = [];
}

/**
 * Google Street View of this page. There is one for all questions: Google bills every panorama
 * object that is made, not the places it shows. The Google logo and links in it must stay visible.
 */
class StreetView {
  el = h('div.geo-street-view');
  private pano: Panorama | null = null;
  private spinning = 0;
  /** the newest show(): an older one that is still loading changes nothing any more */
  private turn = 0;

  /** Goes to the panorama nearest to the spot. `ask`: request the key (KeyRequest) for this page. */
  async show(spot: StreetSpot, ask: (page: string) => void): Promise<StreetResult> {
    if (refused) return 'error';
    const turn = ++this.turn;
    this.el.classList.remove('on');
    let timer: ReturnType<typeof setTimeout> | undefined;
    let fail: (() => void) | undefined;
    const failed = new Promise<'error'>((resolve) => {
      fail = () => resolve('error');
      timer = setTimeout(fail, TIMEOUT_MS);
      onRefused.add(fail);
    });
    try {
      return await Promise.race([failed, this.go(spot, turn, ask)]);
    } catch (e) {
      return (e as { code?: string }).code === 'ZERO_RESULTS' ? 'none' : 'error';
    } finally {
      clearTimeout(timer);
      if (fail) onRefused.delete(fail);
    }
  }

  private async go(
    spot: StreetSpot,
    turn: number,
    ask: (page: string) => void,
  ): Promise<StreetResult> {
    if (!key) {
      const answer = new Promise<string | null>((resolve) => waiting.push(resolve));
      ask(PAGE);
      if (!(await answer)) return 'error';
    }
    const { StreetViewPanorama, StreetViewService } = await loadLib(key!);
    const { data } = await new StreetViewService().getPanorama({
      location: { lat: spot.lat, lng: spot.lon },
      radius: RADIUS,
      preference: 'nearest',
      sources: ['outdoor'],
    });
    const id = data.location?.pano;
    if (!id) return 'none';
    if (turn !== this.turn) return 'ok';
    // no address and no street names: they would give the place away
    this.pano ??= new StreetViewPanorama(this.el, {
      pano: id,
      disableDefaultUI: true,
      addressControl: false,
      showRoadLabels: false,
      linksControl: true,
      clickToGo: true,
      motionTracking: false,
    });
    this.pano.setPano(id);
    this.pano.setPov({ heading: 0, pitch: 0 });
    this.pano.setZoom(0);
    this.el.classList.add('on');
    return 'ok';
  }

  /** Leaves the screen: the next question must not show this place for a moment. */
  hide() {
    this.turn++;
    this.el.classList.remove('on');
  }

  /** The TV looks around by itself; returns the function that stops it. */
  spin(): () => void {
    let last = performance.now();
    const step = (now: number) => {
      const pov = this.pano?.getPov();
      if (pov) this.pano!.setPov({ ...pov, heading: pov.heading + ((now - last) / 1000) * SPIN });
      last = now;
      this.spinning = requestAnimationFrame(step);
    };
    cancelAnimationFrame(this.spinning);
    this.spinning = requestAnimationFrame(step);
    return () => cancelAnimationFrame(this.spinning);
  }
}

let view: StreetView | null = null;
export const streetView = () => (view ??= new StreetView());
