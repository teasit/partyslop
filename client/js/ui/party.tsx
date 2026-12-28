/**
 * The Slop-Party's controls (rules: server/party.ts), for every screen that has them: the TV
 * (js/host/lobby.tsx, js/host/party.tsx) and the owner's remote (js/player/remote.tsx).
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { h } from '../common/dom.js';
import { t } from '../common/i18n.js';
import { ConfirmButton, Dom, Emoji, GameIcon } from './components.js';
import type { gameSettings, LobbySend } from './lobby.js';
import {
  PARTY_ROUNDS,
  type GameInfo,
  type PartySetup,
  type PartyState,
  type RoomPlayer,
} from '/shared/protocol.js';

const setup = (send: LobbySend, change: { rounds?: number; teams?: number; pool?: string[] }) =>
  send({ t: 'party', a: 'setup', ...change });

/** How many rounds, and whether the party has teams. */
export function PartyOptions({ party, send }: { party: PartySetup; send: LobbySend }) {
  const rounds = (d: number, sign: string, end: number) => (
    <button
      class="btn ghost icon small"
      disabled={party.rounds === end}
      onClick={() => setup(send, { rounds: party.rounds + d })}
    >
      {sign}
    </button>
  );
  return (
    <div class="party-options">
      <div class="stepper">
        {rounds(-1, '−', PARTY_ROUNDS.min)}
        <span class="val">{t('party.roundCount', { n: party.rounds })}</span>
        {rounds(1, '+', PARTY_ROUNDS.max)}
      </div>
      <div class="stepper">
        <span class="muted">{t('party.teamsLabel')}</span>
        {[0, 2, 3, 4].map((n) => (
          <button
            class={`btn small ${party.teams === n ? 'selected' : 'ghost'}`}
            onClick={() => setup(send, { teams: n })}
          >
            {n || t('party.noTeams')}
          </button>
        ))}
        {party.teams > 0 && (
          <button
            class="btn ghost icon small"
            title={t('lobby.shuffleTeams')}
            aria-label={t('lobby.shuffleTeams')}
            onClick={() => send({ t: 'shuffleTeams' })}
          >
            <Emoji e="🎲" size={18} />
          </button>
        )}
      </div>
    </div>
  );
}

/** Groups of games that go into the pool or out of it together. */
const GROUPS: [string, (g: GameInfo) => boolean][] = [
  ['motion', (g) => g.needs.includes('motion')],
  ['shared', (g) => g.screen === 'shared'],
  ['teams', (g) => !!g.teams && !g.teams.optional],
  ['beta', (g) => g.beta],
];

/** Puts whole groups of games into the pool or takes them out. */
export function PartyGroups({
  party,
  games,
  send,
}: {
  party: PartySetup;
  games: GameInfo[];
  send: LobbySend;
}) {
  const pool = new Set(party.pool);
  const chip = (label: string, group: GameInfo[]) => {
    const ids = group.map((g) => g.id);
    const n = ids.filter((id) => pool.has(id)).length;
    const all = n === ids.length;
    return (
      ids.length > 0 && (
        <button
          class={`btn small ${all ? 'cyan' : 'ghost'}`}
          aria-pressed={all ? true : n ? 'mixed' : false}
          title={t('party.groupHint', { n, total: ids.length })}
          onClick={() => setPool(party, ids, !all, send)}
        >
          {label} {n}/{ids.length}
        </button>
      )
    );
  };
  return (
    <div class="pool-chips">
      {chip(t('party.all'), games)}
      {GROUPS.map(([id, has]) => chip(t(`party.groups.${id}`), games.filter(has)))}
    </div>
  );
}

const setPool = (party: PartySetup, ids: string[], add: boolean, send: LobbySend) =>
  setup(send, {
    pool: add
      ? [...new Set([...party.pool, ...ids])]
      : party.pool.filter((id) => !ids.includes(id)),
  });

/** A click on a game's card: into the pool, or out of it. */
export const togglePool = (party: PartySetup, id: string, send: LobbySend) =>
  setPool(party, [id], !party.pool.includes(id), send);

/**
 * The card of a game (the TV's and the remote's, as they are in the lobby) in a Slop-Party: grey if
 * it isn't drawn. Out of the pool, that is all; in the pool, a badge says why it can't be played
 * with who is here now. `party` null: an ordinary card again.
 */
export function poolLook(card: HTMLElement, id: string, party: PartySetup | null) {
  const on = !!party?.pool.includes(id);
  const why = on ? party?.unfit[id] : undefined;
  card.classList.toggle('out', !!party && (!on || !!why));
  if (party) card.setAttribute('aria-pressed', String(on));
  else card.removeAttribute('aria-pressed');
  const old = card.querySelector<HTMLElement>('.badge-unfit');
  if (old?.dataset.why === why) return;
  old?.remove();
  if (why)
    card.append(
      h(
        'span.badge-unfit',
        { 'data-why': why, title: t(`party.unfit.${why}`) },
        t(`party.badge.${why}`),
      ),
    );
}

/** Can the party start? */
export const partyReady = (party: PartySetup, games: GameInfo[], players: RoomPlayer[]) =>
  players.some(isHere) && games.some((g) => party.pool.includes(g.id) && !party.unfit[g.id]);

const isHere = (p: RoomPlayer) => p.online && !p.bot && !p.watching;

/** What is in the pool (or missing), and what the badges on the cards mean. */
export function PartyHint({
  party,
  games,
  players,
}: {
  party: PartySetup;
  games: GameInfo[];
  players: RoomPlayer[];
}) {
  const listed = games.filter((g) => party.pool.includes(g.id));
  if (!players.some(isHere)) return <div class="party-hint">{t('party.needPeople')}</div>;
  if (!listed.length) return <div class="party-hint">{t('party.poolEmpty')}</div>;
  const reasons = [...new Set(listed.flatMap((g) => party.unfit[g.id] ?? []))];
  return (
    <div class="party-hint">
      <div>{t('party.poolCount', { n: listed.length, total: games.length })}</div>
      {reasons.map((why) => (
        <div key={why} class="party-why">
          <span class="badge-unfit">{t(`party.badge.${why}`)}</span> {t(`party.unfit.${why}`)}
        </div>
      ))}
    </div>
  );
}

/**
 * Between two games: the drawn game with the host's buttons. Its settings and the pool open below
 * (on the TV instead of `children`, the table). `settingsNo` counts the settings that arrived,
 * `cards` are the screen's cards of the games, `sortBar` is their heading with the sort menu.
 */
export function PartyRound({
  party,
  pool,
  games,
  cards,
  sortBar,
  settings,
  settingsNo,
  send,
  children,
}: {
  party: PartyState;
  pool: PartySetup;
  games: GameInfo[];
  cards: HTMLElement;
  sortBar: HTMLElement;
  settings: ReturnType<typeof gameSettings>;
  settingsNo: number;
  send: LobbySend;
  children?: ComponentChildren;
}) {
  const { next, over } = party;
  const game = games.find((g) => g.id === next?.gameId);
  const [open, setOpen] = useState<'settings' | 'pool' | null>(null);
  const [, redraw] = useState(0);
  const form = useRef<HTMLDivElement>(null);
  const gameId = next?.gameId;
  // another game: its settings are another page
  useEffect(() => setOpen((o) => (o === 'settings' ? null : o)), [gameId]);
  useEffect(() => {
    if (open === 'settings' && gameId && form.current)
      settings.form(form.current, gameId, () => redraw((n) => n + 1));
  }, [open, gameId, settingsNo]);
  const tab = (id: 'settings' | 'pool', icon: string, label: string) => (
    <button
      class={`btn ${open === id ? 'cyan' : 'ghost'}`}
      aria-pressed={open === id}
      onClick={() => setOpen(open === id ? null : id)}
    >
      <Emoji e={icon} size={20} /> {label}
    </button>
  );
  // (never opened: the game starts with the settings it had last)
  const values = gameId ? settings.values(gameId) : undefined;
  return (
    <div class="party-round">
      <div class="panel party-next">
        <div class="party-no">
          {over
            ? t('party.done', { n: party.rounds })
            : t('party.round', { n: party.round, total: party.rounds })}
        </div>
        {game && next ? (
          <div class="party-game" key={game.id}>
            <div class="muted">{t('party.nextGame')}</div>
            <GameIcon id={game.id} size={64} icon={game.icon} />
            <h2>{game.name}</h2>
            <div class="muted">{game.tagline}</div>
            {next.either ? (
              <div class="stepper wrap">
                {[true, false].map((on) => (
                  <button
                    class={`btn small ${next.team === on ? 'selected' : 'ghost'}`}
                    onClick={() => send({ t: 'teamMode', on })}
                  >
                    {t(on ? 'lobby.modeTeams' : 'lobby.modeFfa')}
                  </button>
                ))}
              </div>
            ) : null}
            {party.teams && (
              <div class="party-counts">{t(next.team ? 'party.asTeam' : 'party.asSingle')}</div>
            )}
            {next.bots > 0 && (
              <div class="party-bots">
                <Emoji e="🤖" size={20} />{' '}
                {t(next.bots === 1 ? 'party.bot' : 'party.bots', { n: next.bots })}
              </div>
            )}
          </div>
        ) : (
          !over && <div class="party-game">{t('party.noFit')}</div>
        )}
        <div class="party-buttons">
          {over ? (
            <button class="btn yellow party-go" onClick={() => send({ t: 'next' })}>
              {t('party.toLobby')}
            </button>
          ) : (
            <>
              <button
                class="btn yellow party-go"
                disabled={!gameId || (!!values && !settings.valid(gameId))}
                onClick={() => gameId && send({ t: 'start', gameId, settings: values })}
              >
                <Emoji e="▶️" size={24} /> {t('lobby.start')}
              </button>
              {game && tab('settings', '⚙️', t('lobby.settings'))}
              <button class="btn ghost" onClick={() => send({ t: 'party', a: 'redraw' })}>
                <Emoji e="🎲" size={20} /> {t('party.redraw')}
              </button>
              {tab('pool', '🎮', t('party.pool'))}
              <ConfirmButton
                cls="btn red"
                label={t('party.end')}
                onConfirm={() => send({ t: 'party', a: 'end' })}
              />
            </>
          )}
        </div>
      </div>
      {open === 'settings' && !over ? (
        <div class="panel party-panel" key="settings">
          <h3>{t('lobby.settings')}</h3>
          <div class="settings" ref={form} />
        </div>
      ) : open === 'pool' && !over ? (
        <div class="panel party-panel" key="pool">
          <PartyGroups party={pool} games={games} send={send} />
          <Dom node={sortBar} />
          <Dom node={cards} />
        </div>
      ) : (
        children
      )}
    </div>
  );
}
