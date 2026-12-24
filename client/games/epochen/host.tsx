import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { signal, useSignal, type ReadonlySignal } from '@preact/signals';
import { useCss, screenRouter } from '/js/common/ui.js';
import { emoteImg } from '/js/common/pixel.js';
import { screen, useEmote, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { HostIntro, TimerBar } from '/js/ui/components.js';
import { barStyle } from '/js/ui/time.js';
import { TickQueue } from '/js/common/ticks.js';
import { ROLE_ICON } from './roles.js';
import { EpochenStage, GY, H, W } from './scene.js';
import {
  AGES,
  BASE_FRONT,
  LAST_AGE,
  type Commander,
  type EpochenHostEvent,
  type EpochenHostView,
  type EpochenTick,
  type EpochenTypes,
  type Role,
  type TeamInfo,
} from '/shared/games/epochen.js';
import type { HostApi } from '/js/common/api.js';

type Api = HostApi<EpochenTypes>;
type View = EpochenHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/epochen/epochen.css');

/** the music of each age: the highest age any team has reached plays (the future: techno) */
export const AGE_MUSIC = ['stoneAge', 'medieval', 'gunpowder', 'modern', 'rave'];
const EMOTE_MS = 2600;

/**
 * TV of Epochenschlacht: the lane over the whole screen, a panel per team on top (age, base
 * health, the gold towards the next age, the commanders with their roles, turrets and upgrades),
 * the clock in the middle, banners for age-ups, votes, the escalation and the end.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, EpochenHostEvent>(
    root,
    api,
    { intro: screen(Intro), roles: screen(Roles), play: screen(Play) },
    { cls: 'epochen', reactions: false },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const rules = [1, 2, 3, 4].map((n) => t(`epochen.intro.rule${n}`));
  const info = t('epochen.intro.length', { l: t(`epochen.length.${d.length}`) });
  return (
    <HostIntro
      game="epochen"
      endsAt={d.endsAt}
      music={AGE_MUSIC[0]}
      rules={rules}
      info={info}
      aside={<IntroTeams teams={d.teams} roles={false} t={t} />}
    />
  );
}

/** The teams and their commanders – with `roles`, each one's role (… while not picked). */
function IntroTeams({ teams, roles, t }: { teams: TeamInfo[]; roles: boolean; t: Api['t'] }) {
  return (
    <div class="ep-intro-teams">
      {teams.map((tm) => (
        <div class="ep-intro-team" style={{ '--team': tm.color }}>
          <div class="ep-intro-tname">{tm.name}</div>
          {tm.commanders.map((c) => (
            <div class={c.ai ? 'ep-intro-cmd ai' : 'ep-intro-cmd'}>
              <span>{c.ai ? '🤖' : '👤'}</span>
              <span class="ep-name">{c.name}</span>
              {roles && (
                <span class="ep-role">
                  {c.role ? `${ROLE_ICON[c.role]} ${t(`epochen.role.${c.role}`)}` : '…'}
                </span>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** The phones pick the roles: the teams fill in, the countdown runs. */
function Roles({ data: d, api }: Props<'roles'>) {
  const { t } = api;
  return (
    <div class="ep-tvroles">
      <div class="ep-tvroles-title">{t('epochen.intro.rolesTv')}</div>
      <TimerBar endsAt={d.endsAt} label />
      <IntroTeams teams={d.teams} roles t={t} />
      <div class="ep-tvroles-hint">{t('epochen.intro.autoRole')}</div>
    </div>
  );
}

const fmt = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function CommanderRow({ c, t }: { c: Commander; t: Api['t'] }) {
  return (
    <div class={c.ai ? 'ep-cmd ai' : 'ep-cmd'}>
      <span class="ep-cmd-role">{c.role ? ROLE_ICON[c.role] : c.ai ? '🤖' : '👤'}</span>
      <span class="ep-name">{c.name}</span>
      <span class="ep-cmd-tags">
        {c.upgrade > 0 && <span class="ep-tag up">⚔{c.upgrade}</span>}
        {c.turret ? (
          <span class="ep-tag tur" title={t('epochen.player.turret')}>
            🏹{c.turret.level + 1}
          </span>
        ) : null}
      </span>
    </div>
  );
}

/** The health of a base: it comes with the ticks and changes on its own, not with the view. */
function HpBar({ hp, max }: { hp: ReadonlySignal<number>; max: number }) {
  return (
    <div class="ep-bar hp">
      <div style={barStyle(hp.value / max)} />
      <span>
        {Math.ceil(hp.value)} / {max}
      </span>
    </div>
  );
}

function TeamPanel({
  tm,
  hp,
  side,
  vote,
  t,
}: {
  tm: TeamInfo;
  hp: ReadonlySignal<number>;
  side: 0 | 1;
  vote: boolean;
  t: Api['t'];
}) {
  const gold = tm.ageUpPrice > 0 ? Math.min(1, tm.gold / tm.ageUpPrice) : 1;
  return (
    <div class={`ep-panel side${side}`} style={{ '--team': tm.color }}>
      <div class="ep-panel-head">
        <span class="ep-tname">{tm.name}</span>
        <span class="ep-age">{t(`epochen.age.${AGES[tm.age]}`)}</span>
      </div>
      <HpBar hp={hp} max={tm.maxHp} />
      {tm.age < LAST_AGE ? (
        <div class={vote ? 'ep-bar gold vote' : gold >= 1 ? 'ep-bar gold ready' : 'ep-bar gold'}>
          <div style={barStyle(gold)} />
          <span>
            ⏫ {t(`epochen.age.${AGES[tm.age + 1]}`)} · {tm.gold} / {tm.ageUpPrice}
          </span>
        </div>
      ) : (
        <div class="ep-bar gold max">
          <div style={barStyle(1)} />
          <span>{t(`epochen.age.${AGES[tm.age]}`)}</span>
        </div>
      )}
      <div class="ep-cmds">
        {tm.commanders.map((c) => (
          <CommanderRow key={c.id} c={c} t={t} />
        ))}
      </div>
    </div>
  );
}

interface Label {
  n: number;
  left: string;
  top: string;
  cls: string;
  text: string;
}

/** Gold and pings floating up over the lane. */
function Labels({ labels }: { labels: ReadonlySignal<Label[]> }) {
  return (
    <div class="ep-labels">
      {labels.value.map((l) => (
        <div key={l.n} class={`ep-label ${l.cls}`} style={{ left: l.left, top: l.top }}>
          {l.text}
        </div>
      ))}
    </div>
  );
}

function Play({ data: x, api }: Props<'play'>) {
  const { t, audio } = api;
  const box = useRef<HTMLDivElement>(null);
  const emotesEl = useRef<HTMLDivElement>(null);
  const stage = useRef<EpochenStage | null>(null);
  const [ticks] = useState(() => new TickQueue<EpochenTick>(api.serverNow));
  const [hp] = useState(() => x.teams.map((tm) => signal(tm.hp)));

  useLayoutEffect(() => {
    const s = new EpochenStage(
      box.current!,
      x.teams.map((tm) => tm.color),
    );
    stage.current = s;
    let hpAt = 0;
    s.before = () => {
      for (const tk of ticks.due()) {
        s.push(tk);
        const now = performance.now();
        if (now - hpAt < 150) continue;
        hpAt = now;
        tk.b.forEach((n, team) => (hp[team].value = n));
      }
    };
    return () => s.destroy();
  }, []);

  // the bases, turrets and the music follow the teams
  const top = Math.max(...x.teams.map((tm) => tm.age));
  useLayoutEffect(() => {
    stage.current!.setTeams(x.teams);
  }, [x.teams]);
  useLayoutEffect(() => {
    audio.switchMusic(AGE_MUSIC[top]);
    audio.setIntensity(0.3 + top * 0.1);
  }, [top]);

  // banners
  const [banner, setBanner] = useState<{
    title: string;
    sub: string;
    cls: string;
    on: boolean;
  } | null>(null);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(bannerTimer.current), []);
  const showBanner = (title: string, cls: string, ms: number, sub = '') => {
    setBanner({ title, sub, cls, on: true });
    clearTimeout(bannerTimer.current);
    if (ms) bannerTimer.current = setTimeout(() => setBanner((b) => b && { ...b, on: false }), ms);
  };
  useEffect(() => {
    showBanner(t('epochen.board.fight'), 'fight', 2200);
  }, []);
  const winner = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (x.winner !== null && winner.current === null) {
      winner.current = x.winner;
      const tm = x.teams[x.winner];
      showBanner(t('epochen.board.won', { team: tm.name }), 'won', 0);
      audio.win();
    }
  }, [x.winner]);

  // the vote banner
  const votes = useRef(new Set<number>());
  useLayoutEffect(() => {
    for (const v of x.votes)
      if (!votes.current.has(v.team)) {
        const tm = x.teams[v.team];
        showBanner(
          t('epochen.board.vote', { team: tm.name, age: t(`epochen.age.${AGES[tm.age + 1]}`) }),
          `vote side${v.team}`,
          3000,
        );
        audio.ding();
      }
    votes.current = new Set(x.votes.map((v) => v.team));
  }, [x.votes]);

  // the clock
  const time = useSignal('0:00');
  const next = useSignal('');
  const cur = useRef(x);
  cur.current = x;
  useLayoutEffect(() => {
    const step = () => {
      const c = cur.current;
      const now = api.serverNow();
      time.value = fmt(now - c.startedAt);
      next.value =
        c.level >= 3
          ? t('epochen.board.lastStand')
          : c.nextAt
            ? t('epochen.board.next', { t: fmt(c.nextAt - now) })
            : '';
    };
    step();
    const id = setInterval(step, 500);
    return () => clearInterval(id);
  }, []);

  // floating labels (gold, pings)
  const labels = useSignal<Label[]>([]);
  const labelN = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const label = (px: number, py: number, text: string, cls = '', ms = 1400) => {
    const n = ++labelN.current;
    labels.value = [
      ...labels.value.slice(-24),
      { n, left: `${(px / W) * 100}%`, top: `${(py / H) * 100}%`, cls, text },
    ];
    const id = setTimeout(() => {
      timers.current.delete(id);
      labels.value = labels.value.filter((l) => l.n !== n);
    }, ms);
    timers.current.add(id);
  };

  const last = useRef(new Map<string, number>()).current;
  const once = (key: string, ms: number, fn: () => void) => {
    const now = performance.now();
    if (now - (last.get(key) ?? 0) < ms) return;
    last.set(key, now);
    fn();
  };

  useEmote((pid, emote) => {
    const tm = x.teams.findIndex((tm) => tm.commanders.some((c) => c.id === pid));
    if (tm < 0) return false;
    const el = document.createElement('div');
    el.className = `ep-emote side${tm}`;
    // scattered around the team's corner: emotes sent quickly one after another don't hide each other
    el.style.setProperty('--ep-dx', `${Math.round(Math.random() * 10)}vw`);
    el.style.setProperty('--ep-dy', `${Math.round(Math.random() * 14)}vh`);
    el.append(emoteImg(emote, 56));
    emotesEl.current!.append(el);
    setTimeout(() => el.remove(), EMOTE_MS);
    return true;
  });

  useGameEvent<EpochenHostEvent>((e, now) => {
    const s = stage.current!;
    switch (e.e) {
      case 'tick':
        ticks.push(e, now);
        if (e.s.length)
          once('shot', 90, () => audio.noise({ dur: 0.04, vol: 0.03, hp: 2000, lp: 6000 }));
        break;
      case 'kill':
        label(e.x, GY - 40, t('epochen.board.gold', { n: e.gold }), `gold side${e.team}`);
        once('kill', 80, () => audio.noise({ dur: 0.08, vol: 0.06, hp: 200, lp: 900 }));
        break;
      case 'ageup': {
        const tm = x.teams[e.team];
        s.flash(e.team);
        showBanner(
          t('epochen.board.ageup', { team: tm.name, age: t(`epochen.age.${AGES[e.age]}`) }),
          `ageup side${e.team}`,
          3200,
        );
        audio.achievement();
        break;
      }
      case 'rejected':
        showBanner(
          t('epochen.board.rejected', { team: x.teams[e.team].name }),
          `rejected side${e.team}`,
          2200,
        );
        audio.oops();
        break;
      case 'squad':
        label(
          e.team === 0 ? BASE_FRONT[0] + 30 : BASE_FRONT[1] - 30,
          GY - 60,
          t('epochen.board.squad', { n: e.n }),
          `squad side${e.team}`,
        );
        once('squad', 500, () => audio.whoosh());
        break;
      case 'escalate':
        showBanner(t(`epochen.board.escalate${e.level}`), 'escalate', 3500);
        audio.alarm();
        break;
      case 'ping': {
        const c = x.teams[e.team]?.commanders.find((c) => c.id === e.id);
        label(
          e.team === 0 ? 70 : W - 70,
          60,
          `${c?.name ?? ''}: ${t(`epochen.ping.${e.p}`)}`,
          `ping ${e.p} side${e.team}`,
          2400,
        );
        audio.blip();
        break;
      }
    }
  });

  const voteOf = (team: number) => x.votes.some((v) => v.team === team);
  return (
    <div class="ep-play">
      <div class="ep-hud">
        <TeamPanel tm={x.teams[0]} hp={hp[0]} side={0} vote={voteOf(0)} t={t} />
        <div class={x.level >= 3 ? 'ep-clock last' : 'ep-clock'}>
          <div class="ep-time">{time}</div>
          <div class="ep-next">{next}</div>
        </div>
        <TeamPanel tm={x.teams[1]} hp={hp[1]} side={1} vote={voteOf(1)} t={t} />
      </div>
      <div class="ep-stage" ref={box}>
        <Labels labels={labels} />
        <div class="ep-emotes" ref={emotesEl} />
      </div>
      {banner && (
        <div class={`ep-banner ${banner.cls} ${banner.on ? 'on' : ''}`}>
          <div class="ep-banner-title">{banner.title}</div>
          {banner.sub && <div class="ep-banner-sub">{banner.sub}</div>}
        </div>
      )}
    </div>
  );
}
