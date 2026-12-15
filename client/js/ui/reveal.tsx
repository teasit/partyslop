import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { PublicProfile } from '/shared/protocol.js';
import { Emoji, Face } from './components.js';
import { t } from '../common/i18n.js';

/**
 * A reveal on the phone: the answers of a round, one after the other, each with who wrote it and
 * who picked it – what the TV shows, in a list that fits a phone (a lobby without a TV, or a
 * player who looks down). Lügenbaron's lies, Pointen Duell's answers …
 */
export interface RevealEntry {
  key: string | number;
  text: ComponentChildren;
  /** who wrote it (shown with their faces); empty: nobody (the truth, a card) */
  authors?: string[];
  /** who picked it */
  voters?: string[];
  /** how many of the audience picked it */
  audience?: number;
  /** the stamp on it (e.g. "TRUTH", "+300") – `good` is green, otherwise red */
  stamp?: { text: string; good?: boolean } | null;
  /** the label of the voters for this entry (default: the list's votersLabel) */
  votersLabel?: string;
  /** this player's own answer: outlined */
  mine?: boolean;
}

export function RevealList({
  entries,
  player,
  first = 0,
  step = 0,
  byLabel = t('common.by'),
  votersLabel = t('common.pickedBy'),
}: {
  entries: RevealEntry[];
  /** the profile of a player id (`api.player`) */
  player: (pid: string) => PublicProfile;
  /** ms until the first entry shows (keep it in step with the TV's reveal) */
  first?: number;
  /** ms between two entries; 0: all at once */
  step?: number;
  byLabel?: string;
  votersLabel?: string;
}) {
  const [shown, setShown] = useState(step || first ? 0 : entries.length);
  useEffect(() => {
    if (!step && !first) return;
    const timers = entries.map((_, i) => setTimeout(() => setShown(i + 1), first + i * step));
    return () => timers.forEach(clearTimeout);
  }, []);
  const faces = (pids: string[]) =>
    pids.map((pid) => (
      <span class="rv-who" key={pid}>
        <Face p={player(pid)} size={24} />
        {player(pid).name}
      </span>
    ));
  return (
    <div class="rv-list">
      {entries.slice(0, shown).map((e) => (
        <div class={e.mine ? 'panel rv-item pop-in mine' : 'panel rv-item pop-in'} key={e.key}>
          <div class="rv-head">
            <div class="rv-text">{e.text}</div>
            {e.stamp && (
              <div class={e.stamp.good ? 'rv-stamp good' : 'rv-stamp'}>{e.stamp.text}</div>
            )}
          </div>
          {!!e.authors?.length && (
            <div class="rv-by">
              <span class="muted">{byLabel}</span> {faces(e.authors)}
            </div>
          )}
          {(!!e.voters?.length || !!e.audience) && (
            <div class="rv-voters">
              <span class="muted">{e.votersLabel ?? votersLabel}</span>
              {faces(e.voters || [])}
              {!!e.audience && (
                <span class="rv-who">
                  <Emoji e="👀" size={18} />
                  {`${e.audience}× ${t('common.audience')}`}
                </span>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
