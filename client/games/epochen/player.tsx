import { useEffect, useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { PlayerIntro } from '/js/ui/components.js';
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
} from '/shared/games/epochen.js';
import { ROLE_ICON } from './host.js';
import type { PlayerApi } from '/js/common/api.js';

type Api = PlayerApi<EpochenTypes>;
type View = EpochenPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/epochen/epochen.css');

const PING_ICON = { push: '⚔️', hold: '🛡️', save: '💰' } as const;

/**
 * Phone of Epochenschlacht, held sideways: on the left the troops (melee and ranged share the
 * stacks; the special costs gold), in the middle the gold with the troop upgrade and the own
 * turret, on the right the next age and the pings. A vote on an age-up covers the screen.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, EpochenPlayerEvent>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play) },
    { cls: 'ep-p' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t, send } = api;
  if (d.key === 'watch') return <div class="p-center ep-watch">{t('epochen.player.watch')}</div>;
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
  usePadSession(root);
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

  if (x.winner !== null)
    return (
      <div class="p-center ep-over" ref={root}>
        <div class="qp-big">
          {x.winner === me.team ? t('epochen.player.won') : t('epochen.player.lost')}
        </div>
      </div>
    );

  const refill = Math.max(0, Math.min(1, 1 - (me.refillAt - now) / me.refillMs));
  const specialLeft = me.specialAt - now;
  const specialReady = specialLeft <= 0 && me.gold >= me.specialPrice;
  const vote = me.vote;
  const voted = vote ? me.id in vote.votes : false;
  const askWait = me.askAgainAt - now;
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
      {vote && !voted && (
        <div class="ep-vote">
          <div class="ep-vote-title">
            {t('epochen.player.voteTitle', {
              name: vote.byName,
              age: t(`epochen.age.${AGES[Math.min(LAST_AGE, me.age + 1)]}`),
            })}
          </div>
          <div class="ep-vote-time">{Math.max(0, Math.ceil((vote.endsAt - now) / 1000))} s</div>
          <div class="ep-row">
            <button class="ep-btn yes" onClick={() => send({ a: 'vote', yes: true })}>
              👍 {t('epochen.player.yes')}
            </button>
            <button class="ep-btn no" onClick={() => send({ a: 'vote', yes: false })}>
              👎 {t('epochen.player.no')}
            </button>
          </div>
        </div>
      )}
      {toast && <div class="ep-toast">{toast}</div>}
    </div>
  );
}
