import { useEffect } from 'preact/hooks';
import { useMount } from '/js/ui/components.js';
import { useGameEvent } from '/js/ui/screen.js';
import { onKey, streetView } from './street.js';
import type { KeyEvent, NoStreet, StreetSpot } from '/shared/games/geo.js';

/** A TV picture nobody sees (the lobby's speaker, a PC's own layout, js/common/tvview.ts). */
const unseen = () => !!window.frameElement?.hasAttribute('data-hidden');

/**
 * Street View at the spot of a question, on the TV (`spin`: it turns by itself) and the phone.
 * `ask`: request the key for this page; `onFail`: this device can't show it. Nothing is loaded where
 * nobody would see it: every page that opens a panorama counts against the month's limit.
 */
export function StreetBox({
  spot,
  spin,
  loading,
  ask,
  onFail,
}: {
  spot: StreetSpot;
  spin?: boolean;
  /** the text until the picture is there */
  loading: string;
  ask: (page: string) => void;
  onFail: (why: NoStreet['why']) => void;
}) {
  const view = streetView();
  const box = useMount<HTMLDivElement>(view.el);
  useGameEvent<KeyEvent | { e: 'done' }>((e) => {
    if (e.e === 'key') onKey(e);
  });
  useEffect(() => {
    if (unseen()) return;
    let gone = false;
    void view.show(spot, ask).then((r) => {
      if (!gone && r !== 'ok') onFail(r);
    });
    const stop = spin ? view.spin() : null;
    return () => {
      gone = true;
      stop?.();
      view.hide();
    };
  }, [spot.lat, spot.lon]);
  return (
    <div class="geo-street" ref={box}>
      <div class="geo-street-load">{loading}</div>
    </div>
  );
}
