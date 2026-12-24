import { useMemo, useState } from 'preact/hooks';
import { fmt, t } from '../common/i18n.js';
import { Emoji, GameIcon, IconText } from '../ui/components.js';
import { PageHead, PageSheet, Segments } from './page.js';
import type { ApiCall } from '../common/api.js';
import type { ProfileAchievement, PublicProfile } from '/shared/protocol.js';

type Show = 'all' | 'done' | 'open';
/** what the card at the bottom is about: a badge, or a whole game */
type Card = { ach: string } | { game: string | null };

/** Groups items by game, in order of first appearance; items without a game come first as `null`. */
export function byGame<T>(items: T[], key: (x: T) => string | null): [string | null, T[]][] {
  const groups = new Map<string | null, T[]>([[null, []]]);
  for (const x of items) {
    const k = key(x);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(x);
  }
  return [...groups];
}

export const unlockedOf = (list: ProfileAchievement[]) => list.filter((a) => a.unlocked).length;

/** Whose badges a row has: the core ones are the party's own. */
const gameName = (a: ProfileAchievement) => a.game || t('player.album.general');

function RowIcon({ a, size }: { a: ProfileAchievement; size: number }) {
  if (!a.gameId) return <Emoji e="🏆" size={size} />;
  if (a.gameId === 'arcade') return <Emoji e={a.gameIcon || '🕹️'} size={size} />;
  return <GameIcon id={a.gameId} size={size} icon={a.gameIcon} />;
}

function Progress({ n, of }: { n: number; of: number }) {
  return (
    <div class="album-progress">
      <i style={{ width: `${of ? (100 * n) / of : 0}%` }} />
    </div>
  );
}

/**
 * 🏆 The album: a row of badges per game, open ones as grey shapes, secret ones as "?". A tap on
 * a badge tells what it is for, and an unlocked one can be worn as the title under the name.
 */
export function Achievements({
  list,
  profile,
  call,
  onProfile,
  onBack,
}: {
  list: ProfileAchievement[];
  profile: PublicProfile;
  call: ApiCall;
  onProfile: (p: PublicProfile) => void;
  onBack: () => void;
}) {
  const [show, setShow] = useState<Show>('all');
  const [card, setCard] = useState<Card | null>(null);
  const [title, setTitle] = useState(profile.title ?? null);
  const groups = useMemo(() => byGame(list, (a) => a.gameId).filter(([, as]) => as.length), [list]);
  const done = unlockedOf(list);

  const wear = async (key: string | null) => {
    const r = await call('POST', '/api/profile/title', { key });
    if (!r.ok) return;
    const p = r.profile as PublicProfile;
    setTitle(p.title ?? null);
    onProfile(p);
    setCard(null);
  };

  const rows = groups
    .map(([id, as]) => ({
      id,
      all: as,
      n: unlockedOf(as),
      shown: show === 'all' ? as : as.filter((a) => a.unlocked === (show === 'done')),
    }))
    .filter((r) => r.shown.length);

  return (
    <>
      <PageHead title={t('player.achievements')} onBack={onBack}>
        <Emoji e="🏆" size={20} /> {done}/{list.length}
      </PageHead>
      <div class="album-top">
        <Progress n={done} of={list.length} />
        <Segments
          value={show}
          onPick={setShow}
          options={[
            ['all', t('player.album.all')],
            ['done', t('player.album.done', { n: done })],
            ['open', t('player.album.open')],
          ]}
        />
        {title ? (
          <div class="album-title">
            <span class="grow">
              {t('player.album.title')} <Emoji e={title.icon} size={18} />{' '}
              <b>
                <IconText text={title.text} />
              </b>
            </span>
            <button
              class="btn ghost small"
              onClick={() => wear(null)}
              aria-label={t('player.album.takeOff')}
              title={t('player.album.takeOff')}
            >
              ✕
            </button>
          </div>
        ) : (
          <div class="album-title muted">{t('player.album.hint')}</div>
        )}
      </div>
      <div class="album">
        {rows.map(({ id, all, n, shown }) => (
          <div key={id ?? ''} class={`album-row${n === all.length ? ' full' : ''}`}>
            <button
              class="album-game"
              onClick={() => setCard({ game: id })}
              aria-label={gameName(all[0])}
              title={gameName(all[0])}
            >
              <RowIcon a={all[0]} size={28} />
            </button>
            <div class="album-badges">
              {shown.map((a) => (
                <button
                  key={a.key}
                  class={`album-badge${a.unlocked ? '' : a.secret ? ' secret' : ' open'}${title?.key === a.key ? ' worn' : ''}`}
                  onClick={() => setCard({ ach: a.key })}
                  aria-label={a.name}
                >
                  {a.secret ? '?' : <Emoji e={a.icon} size={26} />}
                </button>
              ))}
            </div>
            <small>{n === all.length ? '✔' : `${n}/${all.length}`}</small>
          </div>
        ))}
        {!rows.length && <p class="muted center">{t('player.album.none')}</p>}
      </div>
      {card && (
        <PageSheet label={t('player.achievements')} onClose={() => setCard(null)}>
          {'ach' in card ? (
            <BadgeCard
              a={list.find((a) => a.key === card.ach)!}
              worn={title?.key === card.ach}
              onWear={wear}
            />
          ) : (
            <GameCard all={groups.find(([id]) => id === card.game)![1]} />
          )}
        </PageSheet>
      )}
    </>
  );
}

function BadgeCard({
  a,
  worn,
  onWear,
}: {
  a: ProfileAchievement;
  worn: boolean;
  onWear: (key: string | null) => void;
}) {
  return (
    <>
      <div class="album-card">
        <span class={`album-big${a.unlocked ? '' : ' open'}`}>
          {a.secret ? '?' : <Emoji e={a.icon} size={64} />}
        </span>
        <div class="grow">
          <small class="album-of">{gameName(a)}</small>
          <h3>{a.name}</h3>
          <p>
            <IconText text={a.desc} />
          </p>
          <small class="muted">
            {a.unlocked
              ? t('player.album.count', { n: fmt(Math.max(1, a.count)) })
              : t('player.locked')}
          </small>
        </div>
      </div>
      {a.unlocked && (
        <button
          class={`btn block ${worn ? 'ghost' : 'yellow'}`}
          onClick={() => onWear(worn ? null : a.key)}
        >
          {t(worn ? 'player.album.takeOff' : 'player.album.wear')}
        </button>
      )}
    </>
  );
}

function GameCard({ all }: { all: ProfileAchievement[] }) {
  const n = unlockedOf(all);
  return (
    <div class="album-card">
      <span class="album-big">
        <RowIcon a={all[0]} size={64} />
      </span>
      <div class="grow">
        <h3>{gameName(all[0])}</h3>
        <p>{t('player.album.of', { n, total: all.length })}</p>
        <Progress n={n} of={all.length} />
      </div>
    </div>
  );
}
