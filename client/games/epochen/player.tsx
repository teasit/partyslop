import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, Face, PlayerIntro, TimerBar } from '/js/ui/components.js';
import { useKeys } from '/js/ui/keys.js';
import { isPc } from '/js/common/device.js';
import { usePageLayout } from '/js/ui/layout.js';
import { usePadSession } from '/js/ui/pad.js';
import { barStyle, serverClock, useTimeLeft } from '/js/ui/time.js';
import { computed } from '@preact/signals';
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
import { Art, Dock, RoleDock } from './dock.js';
import { turretPix, unitPix } from './sprites.js';
import { ROLE_ICON } from './roles.js';
import type { PlayerApi } from '/js/common/api.js';

type Api = PlayerApi<EpochenTypes>;
type View = EpochenPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/epochen/epochen.css');

export const PING_ICON = { push: '⚔️', hold: '🛡️', save: '💰' } as const;

/**
 * Phone of Epochenschlacht, upright, everything on one screen, top to bottom: the age and my gold,
 * the stacks, the troops (melee and ranged share the stacks; the special costs gold), the troop
 * upgrade, the own turret, the team gold and the next age, the pings. Held sideways the same
 * controls stand in two columns (CSS only). A vote on an age-up lies over the lower part. Before
 * the battle the roles get a screen of their own.
 * On a PC the TV picture is the battlefield and the pad a command bar below it (./dock.tsx), played
 * with the mouse or the keys.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, EpochenPlayerEvent>(
    root,
    api,
    { intro: screen(Intro), roles: screen(Roles), play: screen(Play) },
    { cls: 'ep-p' },
  );
}

/** Only to watch: a PC shows just the host screen. */
function Watch({ api }: { api: Api }) {
  usePageLayout('watch');
  return <div class="p-center g-pintro ep-watch">{api.t('epochen.player.watch')}</div>;
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  if (d.key === 'watch') return <Watch api={api} />;
  const rules = [t('epochen.intro.rule1'), t('epochen.intro.rule2'), t('epochen.intro.rule4')];
  return <PlayerIntro game="epochen" rules={rules} />;
}

/**
 * The roles, a screen of their own between the rules and the battle: tap a free one (another free
 * one switches). Taken ones show who has them; mine says "you". A PC picks in its bar (RoleDock).
 */
function Roles({ data: d, api }: Props<'roles'>) {
  const { t, send } = api;
  const [pc] = useState(isPc);
  if (pc) return <RoleIntro d={d} api={api} />;
  return (
    <div class="ep-rolepick" style={{ '--team': d.color }}>
      <div class="ep-roles-title">{t('epochen.intro.pickRole')}</div>
      <TimerBar endsAt={d.endsAt} />
      <div class="ep-teamchip">{d.teamName}</div>
      <div class="ep-rolegrid">
        {ROLES.map((r) => {
          const by = d.taken.find((x) => x.role === r);
          const mine = d.role === r;
          return (
            <button
              key={r}
              class={mine ? 'btn tile ep-rolecard selected' : 'btn tile ep-rolecard'}
              disabled={!!by && !mine}
              aria-pressed={mine}
              onClick={() => !mine && send({ a: 'role', role: r })}
            >
              <Emoji e={ROLE_ICON[r]} size={32} />
              <span class="ep-role-name">{t(`epochen.role.${r}`)}</span>
              <span class="ep-role-desc">{t(`epochen.role.${r}Desc`)}</span>
              {by && (
                <span class="ep-role-by">
                  <Face p={api.player(by.pid)} size={24} />
                  {mine ? t('epochen.intro.you') : api.player(by.pid).name}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div class="ep-autorole">{t('epochen.intro.autoRole')}</div>
    </div>
  );
}

function RoleIntro({ d, api }: { d: V<'roles'>; api: Api }) {
  const root = useRef<HTMLDivElement>(null);
  usePadSession(root, { desk: 'dock', landscape: false });
  const taken = d.taken.filter((x) => x.role !== d.role).map((x) => x.role);
  const pick = (role: Role) => !taken.includes(role) && api.send({ a: 'role', role });
  useKeys({ choice: (i) => ROLES[i] && pick(ROLES[i]) });
  return (
    <div class="ep-desk" ref={root}>
      <RoleDock role={d.role} taken={taken} pick={pick} t={api.t} />
    </div>
  );
}

/** The bar until the next stack: it moves on its own, the pad around it isn't rendered again. */
export function Refill({ at, ms }: { at: number; ms: number }) {
  const style = useMemo(
    () => computed(() => barStyle(1 - (at - serverClock.value) / ms)),
    [at, ms],
  );
  return (
    <div class="ep-refill">
      <div style={style} />
    </div>
  );
}

/** Whole seconds until `at` (0: it is over): renders the component again when they change. */
const useSeconds = (at: number) => useTimeLeft(at).seconds.value;

function Play({ data: x, api }: Props<'play'>) {
  const { t, vibrate } = api;
  const root = useRef<HTMLDivElement>(null);
  const [pc] = useState(isPc);
  usePadSession(root, { desk: 'dock', landscape: false });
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

  const specialWait = useSeconds(me.specialAt);
  const specialReady = specialWait <= 0 && me.gold >= me.specialPrice;
  const vote = me.vote;
  const voting = !!vote && !(me.id in vote.votes);
  const askWait = useSeconds(me.askAgainAt);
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
      {voting && <VotePanel vote={vote!} age={me.age} pc={pc} api={api} send={send} />}
      {toast && <div class="ep-toast">{toast}</div>}
    </>
  );
  if (pc)
    return (
      <div class="ep-desk" ref={root} style={{ '--team': x.color }}>
        <Dock
          me={me}
          color={x.color}
          specialWait={specialWait}
          specialReady={specialReady}
          askWait={askWait}
          act={(i) => keys[i]()}
          sell={() => send({ a: 'turret', op: 'sell' })}
          t={t}
        />
        {overlays}
      </div>
    );
  const age = AGES[me.age];
  const unit = (kind: number) => (
    <Art id={`${me.age}:${kind}`} make={() => unitPix(me.age, kind)} color={x.color} />
  );
  const price = (p: number | null) => (p === null ? t('epochen.player.max') : `🪙 ${p}`);
  const full = me.gold >= me.cap;
  const turretAge = me.turret?.age ?? me.age;
  return (
    <div class="ep-pad" ref={root} style={{ '--team': x.color }}>
      <div class="ep-head">
        <span class="ep-age-now">{t(`epochen.age.${age}`)}</span>
        <span class={full ? 'ep-gold full' : 'ep-gold'}>
          🪙 {me.gold}
          {full && <span class="ep-cap">{t('epochen.player.cap')}</span>}
        </span>
      </div>
      <div class="ep-stacks">
        {Array.from({ length: me.maxStacks }, (_, i) => (
          <span class={i < me.stacks ? 'ep-stack on' : 'ep-stack'} />
        ))}
        <Refill at={me.refillAt} ms={me.refillMs} />
      </div>
      <div class="ep-troops">
        {(['melee', 'ranged'] as const).map((kind, i) => (
          <button
            key={kind}
            class={`btn tile ep-btn ep-troop${me.last === kind ? ' last' : ''}`}
            disabled={me.stacks <= 0}
            onClick={() => send({ a: 'send', kind })}
          >
            {unit(i)}
            <span class="ep-card-name">{t(`epochen.unit.${age}.${kind}`)}</span>
            <span class="ep-cost">{t('epochen.player.stackCost')}</span>
          </button>
        ))}
        <button
          class="btn tile ep-btn ep-troop"
          disabled={!specialReady}
          onClick={() => send({ a: 'special' })}
        >
          {unit(2)}
          <span class="ep-card-name">{t(`epochen.unit.${age}.special`)}</span>
          <span class="ep-cost">
            {specialWait > 0 ? `${specialWait} s` : price(me.specialPrice)}
          </span>
        </button>
      </div>
      <button
        class="btn tile ep-btn ep-wide upgrade"
        disabled={me.upgradeCost === null || me.gold < me.upgradeCost}
        onClick={() => send({ a: 'upgrade' })}
      >
        <span>
          ⚔️ {t('epochen.player.troops')} {t('epochen.player.level', { n: me.upgrade })}
        </span>
        <span class="ep-cost">{price(me.upgradeCost)}</span>
      </button>
      <div class={me.turret ? 'ep-turret' : 'ep-turret empty'}>
        <div class="ep-tslot">
          {me.turret && (
            <>
              <Art id={`t${turretAge}`} make={() => turretPix(turretAge)} color={x.color} />
              <span>
                {t('epochen.player.turret')}
                <br />
                {t('epochen.player.level', { n: me.turret.level + 1 })}
              </span>
            </>
          )}
        </div>
        <button
          class="btn tile ep-btn"
          disabled={me.turretCost === null || me.gold < me.turretCost}
          onClick={() => send({ a: 'turret', op: me.turret ? 'upgrade' : 'buy' })}
        >
          <span>
            {me.turret
              ? t('epochen.player.upgradeTurret')
              : `${t('epochen.player.turret')}: ${t('epochen.player.buy')}`}
          </span>
          <span class="ep-cost">{price(me.turretCost)}</span>
        </button>
        {me.turret && (
          <button class="btn tile ep-btn" onClick={() => send({ a: 'turret', op: 'sell' })}>
            <span>{t('epochen.player.sellShort')}</span>
            <span class="ep-cost">+{me.turretSell}</span>
          </button>
        )}
      </div>
      {me.age < LAST_AGE && (
        <>
          <div class="ep-bar gold">
            <div style={barStyle(me.teamGold / me.ageUpPrice)} />
            <span>{t('epochen.player.teamGold', { n: me.teamGold, p: me.ageUpPrice })}</span>
          </div>
          <button
            class="btn tile yellow ep-btn ep-wide ageup"
            disabled={!me.canAsk}
            onClick={() => send({ a: 'ageup' })}
          >
            <span>⏫ {t(`epochen.age.${AGES[me.age + 1]}`)}</span>
            <span class="ep-cost">
              {askWait > 0
                ? t('epochen.player.ageupWait', { s: askWait })
                : t('epochen.player.ageupAsk')}
            </span>
          </button>
        </>
      )}
      <div class="ep-pings">
        {PINGS.map((p) => (
          <button class="btn tile ep-ping" onClick={() => send({ a: 'ping', p })}>
            {PING_ICON[p]}
            <span>{t(`epochen.ping.${p}`)}</span>
          </button>
        ))}
      </div>
      {overlays}
    </div>
  );
}

/** A teammate asks for the next age: yes or no (on a PC also with the keys on the buttons). */
function VotePanel({
  vote,
  age,
  pc,
  api,
  send,
}: {
  vote: Vote;
  age: number;
  pc: boolean;
  api: Api;
  send: (m: EpochenMsg) => void;
}) {
  const { t } = api;
  const wait = useSeconds(vote.endsAt);
  return (
    <div class="ep-vote">
      <div class="ep-vote-title">
        {t('epochen.player.voteTitle', {
          name: vote.byName,
          age: t(`epochen.age.${AGES[Math.min(LAST_AGE, age + 1)]}`),
        })}
      </div>
      <div class="ep-vote-time">{wait} s</div>
      <div class="ep-row">
        <button class="btn tile green ep-btn" onClick={() => send({ a: 'vote', yes: true })}>
          👍 {t('epochen.player.yes')}
          {pc && <kbd class="ep-key">{t('epochen.player.yesKey')}</kbd>}
        </button>
        <button class="btn tile red ep-btn" onClick={() => send({ a: 'vote', yes: false })}>
          👎 {t('epochen.player.no')}
          {pc && <kbd class="ep-key">N</kbd>}
        </button>
      </div>
    </div>
  );
}
