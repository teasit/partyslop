import { useEffect } from 'preact/hooks';
import { useMount } from '/js/ui/components.js';
import { streetView } from './street.js';
import type { NoStreet, StreetSpot } from '/shared/games/geo.js';

/** A TV picture nobody sees (the lobby's speaker, a PC's own layout, js/common/tvview.ts). */
const unseen = () => !!window.frameElement?.hasAttribute('data-hidden');

/**
 * Street View at the spot of a question, on the TV (`spin`: it turns by itself) and the phone.
 * `onFail`: this device can't show it. Nothing is loaded without an API key (preview) or where
 * nobody would see it: every panorama counts against the host's quota.
 */
export function StreetBox({
  spot,
  spin,
  loading,
  onFail,
}: {
  spot: StreetSpot;
  spin?: boolean;
  /** the text until the picture is there */
  loading: string;
  onFail: (why: NoStreet['why']) => void;
}) {
  const view = streetView();
  const box = useMount<HTMLDivElement>(view.el);
  useEffect(() => {
    if (!spot.apiKey || unseen()) return;
    let gone = false;
    void view.show(spot).then((r) => {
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
