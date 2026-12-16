import { useEffect, useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { PlayerIntro } from '/js/ui/components.js';
import { useKeys } from '/js/ui/keys.js';
import { isPc } from '/js/common/device.js';
import { usePageLayout } from '/js/ui/layout.js';
import { usePadSession } from '/js/ui/pad.js';
import {
  AGES,
  LAST_AGE,
  PINGS,
  ROLES,
  type EpochenMsg,
  type EpochenPlayerEvent,
  type EpochenPlayerView,
  type EpochenTypes,
  type Me,
  type Role,
  type Vote,
} from '/shared/games/epochen.js';
import { Dock, RoleDock } from './dock.js';
import { ROLE_ICON } from './host.js';
import type { PlayerApi } from '/js/common/api.js';

type Api = PlayerApi<EpochenTypes>;
type View = EpochenPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/epochen/epochen.css');

export const PING_ICON = { push: '⚔️', hold: '🛡️', save: '💰' } as const;

/**
 * Phone of Epochenschlacht, held sideways: on the left the troops (melee and ranged share the
 * stacks; the special costs gold), in the middle the gold with the troop upgrade and the own
 * turret, on the right the next age and the pings. A vote on an age-up covers the screen.
 * On a PC the TV picture is the battlefield and the pad a command bar below it (./dock.tsx), played
 * with the mouse or the keys.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, EpochenPlayerEvent>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play) },
    { cls: 'ep-p' },
  );
}

/** Only to watch: a PC shows just the host screen. */
function Watch({ api }: { api: Api }) {
  usePageLayout('watch');
  return <div class="p-center g-pintro ep-watch">{api.t('epochen.player.watch')}</div>;
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t, send } = api;
  const [pc] = useState(isPc);
  if (d.key === 'watch') return <Watch api={api} />;
  // a PC: the host screen has the rules, the bar below it only the roles
  if (pc && d.roles) return <RoleIntro d={d} api={api} />;
  const rules = [t('epochen.intro.rule1'), t('epochen.intro.rule2'), t('epochen.intro.rule4')];
  return (
    <PlayerIntro game="epochen" rules={rules} landscape>
      {d.roles && (
        <div class="ep-roles">
          <div class="ep-roles-title">{t('epochen.intro.pickRole')}</div>
          {ROLES.map((r) => {
            const taken = d.taken.includes(r);
            return (
              <button
                class={d.role === r ? 'ep-role-btn on' : 'ep-role-btn'}
                disabled={taken}
                onClick={() => send({ a: 'role', role: r })}
              >
                <span class="ep-role-icon">{ROLE_ICON[r]}</span>
                <span class="ep-role-name">{t(`epochen.role.${r}`)}</span>
                <span class="ep-role-desc">{t(`epochen.role.${r}Desc`)}</span>
              </button>
            );
          })}
        </div>
      )}
    </PlayerIntro>
  );
}

function RoleIntro({ d, api }: { d: V<'intro'>; api: Api }) {
  const root = useRef<HTMLDivElement>(null);
  usePadSession(root, { desk: 'dock' });
  const pick = (role: Role) => !d.taken.includes(role) && api.send({ a: 'role', role });
  useKeys({ choice: (i) => ROLES[i] && pick(ROLES[i]) });
  return (
    <div class="ep-desk" ref={root}>
      <RoleDock role={d.role} taken={d.taken} pick={pick} t={api.t} />
    </div>
  );
}

/** re-renders every `ms` (the cooldown bars) */
function useNow(api: Api, ms = 100) {
  const [now, setNow] = useState(() => api.serverNow());
  useEffect(() => {
    const id = setInterval(() => setNow(api.serverNow()), ms);
    return () => clearInterval(id);
  }, []);
  return now;
}

function Play({ data: x, api }: Props<'play'>) {
  const { t, vibrate } = api;
  const root = useRef<HTMLDivElement>(null);
  const [pc] = useState(isPc);
  usePadSession(root, { desk: 'dock' });
  const now = useNow(api);
  const me: Me = x.me;
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const say = (s: string) => {
    setToast(s);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 1800);
  };
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  useGameEvent<EpochenPlayerEvent>((e) => {
    if (e.e === 'denied') {
      say(t('epochen.player.denied'));
      vibrate?.(80);
    } else if (e.e === 'ageup') {
      say(t('epochen.player.ageReached', { age: t(`epochen.age.${AGES[e.age]}`) }));
      vibrate?.([60, 40, 60]);
    } else if (e.e === 'ping') say(t(`epochen.ping.${e.p}`));
  });
  const send = (m: EpochenMsg) => {
    api.send(m);
    vibrate?.(15);
  };

  const refill = Math.max(0, Math.min(1, 1 - (me.refillAt - now) / me.refillMs));
  const specialLeft = me.specialAt - now;
  const specialReady = specialLeft <= 0 && me.gold >= me.specialPrice;
  const vote = me.vote;
  const voting = !!vote && !(me.id in vote.votes);
  const askWait = me.askAgainAt - now;
  const over = x.winner !== null;

  // the keys of a PC, in the order of the command bar: each does what its button does
  const ask = (yes: boolean) => voting && send({ a: 'vote', yes });
  const troop = (kind: 'melee' | 'ranged') => me.stacks > 0 && send({ a: 'send', kind });
  const keys = [
    () => troop('melee'),
    () => troop('ranged'),
    () => specialReady && send({ a: 'special' }),
    () => me.upgradeCost !== null && me.gold >= me.upgradeCost && send({ a: 'upgrade' }),
    () =>
      me.turretCost !== null &&
      me.gold >= me.turretCost &&
      send({ a: 'turret', op: me.turret ? 'upgrade' : 'buy' }),
    () => me.age < LAST_AGE && me.canAsk && send({ a: 'ageup' }),
    ...PINGS.map((p) => () => send({ a: 'ping', p })),
  ];
  useKeys(
    {
      main: () => troop(me.last),
      choice: (i) => keys[i]?.(),
      // yes in German and in English, whatever the language
      more: { j: () => ask(true), y: () => ask(true), n: () => ask(false) },
    },
    pc && !over,
  );

  if (over)
    return (
      <div class="p-center ep-over" ref={root}>
        <div class="qp-big">
          {x.winner === me.team ? t('epochen.player.won') : t('epochen.player.lost')}
        </div>
      </div>
    );

  const overlays = (
    <>
      {voting && <VotePanel vote={vote!} age={me.age} now={now} pc={pc} api={api} send={send} />}
      {toast && <div class="ep-toast">{toast}</div>}
    </>
  );
  if (pc)
    return (
      <div class="ep-desk" ref={root} style={{ '--team': x.color }}>
        <Dock
          me={me}
          color={x.color}
          refill={refill}
          specialLeft={specialLeft}
          specialReady={specialReady}
          askWait={askWait}
          act={(i) => keys[i]()}
          sell={() => send({ a: 'turret', op: 'sell' })}
          t={t}
        />
        {overlays}
      </div>
    );
  return (
    <div class="ep-pad" ref={root} style={{ '--team': x.color }}>
      <div class="ep-col troops">
        <div class="ep-stacks">
          {Array.from({ length: me.maxStacks }, (_, i) => (
            <span class={i < me.stacks ? 'ep-stack on' : 'ep-stack'} />
          ))}
          <div class="ep-refill">
            <div style={{ width: `${refill * 100}%` }} />
          </div>
        </div>
        <div class="ep-send">
          <button
            class={me.last === 'melee' ? 'ep-btn melee last' : 'ep-btn melee'}
            disabled={me.stacks <= 0}
            onClick={() => send({ a: 'send', kind: 'melee' })}
          >
            <span class="ep-big">⚔️</span>
            {t(`epochen.unit.${AGES[me.age]}.melee`)}
          </button>
          <button
            class={me.last === 'ranged' ? 'ep-btn ranged last' : 'ep-btn ranged'}
            disabled={me.stacks <= 0}
            onClick={() => send({ a: 'send', kind: 'ranged' })}
          >
            <span class="ep-big">🏹</span>
            {t(`epochen.unit.${AGES[me.age]}.ranged`)}
          </button>
        </div>
        <button
          class="ep-btn special"
          disabled={!specialReady}
          onClick={() => send({ a: 'special' })}
        >
          <span class="ep-big">⭐</span>
          {t(`epochen.unit.${AGES[me.age]}.special`)}
          <span class="ep-cost">
            {specialLeft > 0 ? `${Math.ceil(specialLeft / 1000)} s` : `🪙 ${me.specialPrice}`}
          </span>
        </button>
      </div>
      <div class="ep-col gold">
        <div class="ep-gold">
          🪙 {me.gold}
          {me.gold >= me.cap && <div class="ep-cap">{t('epochen.player.cap')}</div>}
        </div>
        <button
          class="ep-btn upgrade"
          disabled={me.upgradeCost === null || me.gold < me.upgradeCost}
          onClick={() => send({ a: 'upgrade' })}
        >
          {t('epochen.player.troops')} {t('epochen.player.level', { n: me.upgrade })}
          <span class="ep-cost">
            {me.upgradeCost === null ? t('epochen.player.max') : `🪙 ${me.upgradeCost}`}
          </span>
        </button>
        <div class="ep-turret">
          <div class="ep-turret-title">
            {t('epochen.player.turret')}
            {me.turret && (
              <span>
                {' '}
                · {t(`epochen.age.${AGES[me.turret.age]}`)}{' '}
                {t('epochen.player.level', { n: me.turret.level + 1 })}
              </span>
            )}
          </div>
          <div class="ep-row">
            <button
              class="ep-btn tur"
              disabled={me.turretCost === null || me.gold < me.turretCost}
              onClick={() => send({ a: 'turret', op: me.turret ? 'upgrade' : 'buy' })}
            >
              {me.turret ? t('epochen.player.upgradeTurret') : t('epochen.player.buy')}
              <span class="ep-cost">
                {me.turretCost === null ? t('epochen.player.max') : `🪙 ${me.turretCost}`}
              </span>
            </button>
            {me.turret && (
              <button class="ep-btn sell" onClick={() => send({ a: 'turret', op: 'sell' })}>
                {t('epochen.player.sell', { n: me.turretSell })}
              </button>
            )}
          </div>
        </div>
      </div>
      <div class="ep-col age">
        <div class="ep-age-now">{t(`epochen.age.${AGES[me.age]}`)}</div>
        {me.age < LAST_AGE && (
          <>
            <div class="ep-bar gold">
              <div style={{ width: `${Math.min(100, (me.teamGold / me.ageUpPrice) * 100)}%` }} />
              <span>{t('epochen.player.teamGold', { n: me.teamGold, p: me.ageUpPrice })}</span>
            </div>
            <button class="ep-btn ageup" disabled={!me.canAsk} onClick={() => send({ a: 'ageup' })}>
              ⏫ {t(`epochen.age.${AGES[me.age + 1]}`)}
              <span class="ep-cost">
                {askWait > 0
                  ? t('epochen.player.ageupWait', { s: Math.ceil(askWait / 1000) })
                  : t('epochen.player.ageupAsk')}
              </span>
            </button>
          </>
        )}
        <div class="ep-pings">
          {PINGS.map((p) => (
            <button class={`ep-ping ${p}`} onClick={() => send({ a: 'ping', p })}>
              {PING_ICON[p]}
              <span>{t(`epochen.ping.${p}`)}</span>
            </button>
          ))}
        </div>
      </div>
      {overlays}
    </div>
  );
}

/** A teammate asks for the next age: yes or no (on a PC also with the keys on the buttons). */
function VotePanel({
  vote,
  age,
  now,
  pc,
  api,
  send,
}: {
  vote: Vote;
  age: number;
  now: number;
  pc: boolean;
  api: Api;
  send: (m: EpochenMsg) => void;
}) {
  const { t } = api;
  return (
    <div class="ep-vote">
      <div class="ep-vote-title">
        {t('epochen.player.voteTitle', {
          name: vote.byName,
          age: t(`epochen.age.${AGES[Math.min(LAST_AGE, age + 1)]}`),
        })}
      </div>
      <div class="ep-vote-time">{Math.max(0, Math.ceil((vote.endsAt - now) / 1000))} s</div>
      <div class="ep-row">
        <button class="ep-btn yes" onClick={() => send({ a: 'vote', yes: true })}>
          👍 {t('epochen.player.yes')}
          {pc && <kbd class="ep-key">{t('epochen.player.yesKey')}</kbd>}
        </button>
        <button class="ep-btn no" onClick={() => send({ a: 'vote', yes: false })}>
          👎 {t('epochen.player.no')}
          {pc && <kbd class="ep-key">N</kbd>}
        </button>
      </div>
    </div>
  );
}
