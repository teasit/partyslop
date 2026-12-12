import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useComputed } from '@preact/signals';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Avatar, Dom, Emoji, Face, HostIntro, Standings, TimerBar } from '/js/ui/components.js';
import { serverClock } from '/js/ui/time.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { Pose } from '/shared/items.js';
import type {
  Fighter,
  JokeHighlight,
  MutterHostView,
  MutterTypes,
  Roast,
  Turn,
} from '/shared/games/mutter.js';

type Api = HostApi<MutterTypes>;
type Ev = GamePart<MutterTypes, 'hostEvent'>;
type View = MutterHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/mutter/mutter.css');

/** TV of "Deine Mutter Battle". */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      write: screen(Write),
      matchup: screen(Matchup),
      battle: screen(Battle),
      matchResult: screen(MatchResult),
      standings: screen(StandingsScreen),
      bracket: screen(Bracket),
      summary: screen(Summary),
    },
    { cls: 'mutter', onDestroy: () => api.audio.setIntensity(0) },
  );
}

const decode = (b64: string) => {
  const bin = atob(b64);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return buf.buffer;
};

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <HostIntro
      game="mutter"
      endsAt={d.endsAt}
      music="beatStreet"
      rules={[1, 2, 3, 4].map((n) =>
        t(`mutter.intro.rule${n}`, { bestOf: d.bestOf, wins: Math.floor(d.bestOf / 2) + 1 }),
      )}
      info={<span class="chip">{t(`mutter.mode.${d.mode}`)}</span>}
    />
  );
}

function Write({ data: x, api }: Props<'write'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('thinking');
  });
  useGameEvent<Ev>((e) => {
    if (e.e === 'written') audio.submit();
  });
  return (
    <>
      <div class="g-center">
        <div class="mu-title">
          <Emoji e="✍️" size={16} cls="inline" />{' '}
          {t(x.topUp ? 'mutter.write.topUp' : 'mutter.write.title')}
        </div>
        <div class="mu-status blink">{t('mutter.write.hint')}</div>
      </div>
      <TimerBar
        endsAt={x.endsAt}
        label
        onSecond={(s) => {
          if (s <= 5 && s > 0) audio.tick(s <= 3);
        }}
      />
      <div class="mu-writers">
        {x.players.map((pid) => (
          <div class="mu-writer">
            <Face p={api.player(pid)} size={56} />
            <b>{t('mutter.write.jokes', { n: x.counts[pid] || 0 })}</b>
          </div>
        ))}
      </div>
    </>
  );
}

function StageChip({
  api,
  d,
}: {
  api: Api;
  d: { stage: { kind: string; match: number; matches: number } };
}) {
  return (
    <div class="chip">{`${api.t(`mutter.stage.${d.stage.kind}`)} · ${d.stage.match}/${d.stage.matches}`}</div>
  );
}

function Matchup({ data: d, api }: Props<'matchup'>) {
  const { audio, t } = api;
  useOnce(() => {
    audio.stopMusic();
    audio.drumroll(1.2);
    const timer = setTimeout(() => audio.buzzer(), 1200);
    return () => clearTimeout(timer);
  });
  const side = (f: Fighter, cls: string) => {
    const p = api.player(f.pid);
    return (
      <div class={`mu-mu-side ${cls}`} style={{ '--c': p.color }}>
        <div class="mu-face">
          <Avatar p={p} pose="angry" scale={7} />
        </div>
        <div class="mu-name">{p.name}</div>
        <div class="mu-score">
          <Emoji e="🔥" size={24} />
          {String(f.score)}
        </div>
      </div>
    );
  };
  return (
    <>
      <div class="g-header">
        <StageChip api={api} d={d} />
        <div class="chip">{t('mutter.settings.bestOfN', { n: d.bestOf })}</div>
      </div>
      <div class="mu-matchup">
        {side(d.a, 'left')}
        <div class="mu-vs slam">VS</div>
        {side(d.b, 'right')}
      </div>
    </>
  );
}

/** Round pips of a fighter (best of X: rounds needed to win). */
function Pips({ won, bestOf }: { won: number; bestOf: number }) {
  const need = Math.floor(bestOf / 2) + 1;
  return (
    <div class="mu-pips">
      {Array.from({ length: need }, (_, i) => (
        <span class={i < won ? 'on' : undefined} />
      ))}
    </div>
  );
}

// ------------------------------------------------------------------- battle

/** How the avatars act out the current turn. */
interface Act {
  /** the turn (-1: none yet) */
  n: number;
  pose: Record<string, Pose>;
  /** 'cool1..3' for the attacker, 'roast1..3' for the target, 'flop' */
  fx: Record<string, string | null>;
  roasted: boolean;
  /** the full roast: 1 the skeleton, 2 the ash */
  boom: number;
}

interface Float {
  id: number;
  n: number;
  kind: 'fire' | 'boo';
  left: number;
}

/** The joke in the bubble, its words popping in as it is read out. */
function JokeWords({ tn }: { tn: Turn }) {
  const words = (tn.text || '').split(/\s+/);
  const shown = useComputed(() => {
    if (!tn.readMs) return 0;
    if (tn.state !== 'deliver') return words.length;
    return Math.max(0, Math.ceil(((serverClock.value - tn.deliverAt) / tn.readMs) * words.length));
  });
  return (
    <div class="mu-joke">
      {words.map((w, i) => (
        <span class={i < shown.value ? 'mu-w pop' : 'mu-w hide'}>{`${w} `}</span>
      ))}
    </div>
  );
}

function Bubble({ api, tn, right, act }: { api: Api; tn: Turn | null; right: boolean; act: Act }) {
  const { t } = api;
  if (!tn) return <div class="panel mu-bubble" />;
  const p = api.player(tn.pid);
  let body;
  if (tn.state === 'pick' || tn.state === 'countdown')
    body = (
      <div class="mu-wait blink">
        {t(tn.state === 'pick' ? 'mutter.battle.picking' : 'mutter.battle.countdown', {
          name: p.name,
        })}
      </div>
    );
  else if (tn.freestyle)
    body = (
      <>
        <div class="mu-tag">
          <Emoji e="🎤" size={16} cls="inline" /> {t('mutter.battle.freestyle')}
        </div>
        <div class={tn.text ? 'mu-joke' : 'mu-joke muted'}>
          {tn.text ??
            (tn.state === 'freestyle' ? t('mutter.battle.listening') : t('mutter.battle.noText'))}
        </div>
      </>
    );
  else body = <JokeWords key={tn.n} tn={tn} />;
  const r = tn.roast as Roast;
  const label = !act.roasted ? null : r === -1 ? 'flop' : r ? `roast${r}` : null;
  return (
    <div class={right ? 'panel mu-bubble right' : 'panel mu-bubble'} style={{ '--c': p.color }}>
      {body}
      {label && <div class={`mu-stamp pop-in r${r}`}>{t(`mutter.battle.${label}`)}</div>}
      {act.roasted && tn.judged && (
        <div class="chip mu-judge">
          <Emoji e="🤖" size={16} cls="inline" /> {t('mutter.battle.judged')}
        </div>
      )}
    </div>
  );
}

function Battle({ data: x, api }: Props<'battle'>) {
  const { t, audio } = api;
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));
  useOnce(() => {
    audio.playMusic('beatStreet');
    audio.setIntensity(0.3);
    return () => timers.current.forEach(clearTimeout);
  });

  // between rounds (no turn) the last one stays: the joke, its roast, the winner
  const last = useRef<Turn | null>(null);
  if (x.turn) last.current = x.turn;
  const tn = last.current;

  const [act, setAct] = useState<Act>({ n: -1, pose: {}, fx: {}, roasted: false, boom: 0 });
  const [counts, setCounts] = useState<{ n: number; fire: number; boo: number } | null>(null);
  const actRef = useRef(act);
  actRef.current = act;
  useLayoutEffect(() => {
    const tn = x.turn;
    if (!tn) return;
    let a = actRef.current;
    if (tn.n !== a.n) {
      a = {
        n: tn.n,
        pose: { [tn.pid]: 'thinking', [tn.target]: 'idle' },
        fx: {},
        roasted: false,
        boom: 0,
      };
      setCounts({ n: tn.n, fire: tn.fire, boo: tn.boo });
    } else
      setCounts(
        (c) => c && { n: c.n, fire: Math.max(c.fire, tn.fire), boo: Math.max(c.boo, tn.boo) },
      );
    if (tn.state === 'done') {
      if (!a.roasted) {
        // after the vote: the roast plays out on both avatars
        const r = tn.roast as Roast;
        const atk = tn.pid;
        const tgt = tn.target;
        if (r === -1) {
          a = { ...a, pose: { [atk]: 'sad', [tgt]: 'laughing' }, fx: { [atk]: 'flop' } };
          audio.sad();
        } else if (r === 0) a = { ...a, pose: { [atk]: 'thinking', [tgt]: 'idle' } };
        else {
          a = {
            ...a,
            pose: { [atk]: 'proud', [tgt]: r === 1 ? 'angry' : 'sad' },
            fx: { [atk]: `cool${r}`, [tgt]: `roast${r}` },
          };
          if (r === 3) {
            audio.fanfare();
            const n = tn.n;
            const boom = (b: number) => setAct((s) => (s.n === n ? { ...s, boom: b } : s));
            later(900, () => boom(1));
            later(2000, () => boom(2));
          } else audio.ding();
        }
        a = { ...a, roasted: true };
      }
    } else if (tn.state === 'deliver' || tn.state === 'freestyle')
      a = { ...a, pose: { ...a.pose, [tn.pid]: 'proud' } };
    if (a !== actRef.current) setAct(a);
  }, [x]);

  // reactions and the winner of the round – shown until the next turn's view
  const [floats, setFloats] = useState<Float[]>([]);
  const floatId = useRef(0);
  const [won, setWon] = useState<{ text: string; on: V<'battle'> } | null>(null);
  const latest = useRef(x);
  latest.current = x;
  useGameEvent<Ev>((e) => {
    const cur = latest.current;
    if (e.e === 'react' && cur.turn?.n === e.n) {
      const kind = e.kind;
      setCounts((c) => c && { ...c, [kind]: c[kind] + 1 });
      // a 🔥 rises from the attacker, a 🍅 flies at them and splats
      const f: Float = { id: ++floatId.current, n: e.n, kind, left: 20 + Math.random() * 60 };
      setFloats((fs) => [...fs, f]);
      later(1600, () => setFloats((fs) => fs.filter((g) => g !== f)));
      audio.pop();
    } else if (e.e === 'read' && cur.turn?.n === e.n) {
      const at = cur.turn.deliverAt;
      later(Math.max(0, at - api.serverNow()), () => audio.playVoice(decode(e.audio), 0.3));
    } else if (e.e === 'round') {
      let text = t('mutter.battle.tie');
      if (e.winner) {
        const p = api.player(e.winner);
        text = e.hype
          ? `${t('mutter.battle.won', { name: p.name })} · ${t('mutter.battle.hype', { n: e.streak })}`
          : t('mutter.battle.won', { name: p.name });
        audio.setIntensity(Math.min(1, 0.3 + e.streak * 0.15));
        if (e.hype) audio.coin();
      }
      setWon({ text, on: cur });
    }
  });
  const status =
    won && (won.on === x || !x.turn)
      ? won.text
      : x.turn?.state === 'vote'
        ? t('mutter.battle.vote')
        : '';

  const fighter = (f: Fighter, cls: 'left' | 'right') => {
    const p = api.player(f.pid);
    const fx = act.n === tn?.n ? act.fx[f.pid] : null;
    const mine = tn && act.n === tn.n && tn.pid === f.pid;
    return (
      <div class={`mu-fighter ${cls}${fx ? ` fx-${fx}` : ''}`} style={{ '--c': p.color }}>
        <div class="mu-wrap">
          <div class="mu-fx">
            {(fx === 'cool2' || fx === 'cool3') && <div class="mu-flames" />}
            {fx === 'cool3' && (
              <>
                <div class="mu-aura" />
                <div class="mu-aura two" />
              </>
            )}
            {fx === 'roast3' && (
              <>
                <div class="mu-boom">
                  <Emoji e="💥" size={140} />
                </div>
                {act.boom >= 1 && (
                  <div class="mu-skeleton">
                    <Emoji e="💀" size={110} />
                  </div>
                )}
                {act.boom >= 2 && <div class="mu-ash" />}
              </>
            )}
            {mine &&
              floats
                .filter((g) => g.n === act.n)
                .map((g) => (
                  <span
                    key={g.id}
                    class={g.kind === 'fire' ? 'mu-float' : 'mu-tomato'}
                    style={{ left: `${g.left}%` }}
                  >
                    <Emoji e={g.kind === 'fire' ? '🔥' : '🍅'} size={48} />
                  </span>
                ))}
          </div>
          <div class="mu-body">
            <Avatar p={p} pose={act.pose[f.pid] ?? 'idle'} scale={7} react={false} />
          </div>
          <div class="mu-over">
            {fx?.startsWith('cool') && (
              <div class="mu-shades">
                <i />
                <i />
              </div>
            )}
          </div>
        </div>
        <div class="mu-name">{p.name}</div>
        <div class="mu-info">
          <Pips won={f.rounds} bestOf={x.bestOf} />
          <div class="mu-stat">
            <Emoji e="🔥" size={20} />
            {String(f.score)}
          </div>
          <div class="mu-left muted">{t('mutter.battle.left', { n: f.left })}</div>
          {f.streak >= 2 && (
            <div class="mu-hype pop-in">{t('mutter.battle.hype', { n: f.streak })}</div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <div class="g-header">
        <StageChip api={api} d={x} />
        {x.suddenDeath ? (
          <div class="chip mu-sd blink">{t('mutter.battle.suddenDeath')}</div>
        ) : (
          <div class="chip">{t('mutter.battle.round', { n: x.round, total: x.bestOf })}</div>
        )}
      </div>
      <div class="mu-arena">
        <div class="mu-stage">
          {fighter(x.a, 'left')}
          <div class="mu-vs">VS</div>
          {fighter(x.b, 'right')}
        </div>
      </div>
      <div class="mu-mid">
        <div class={tn?.state === 'vote' ? 'mu-turn-status blink' : 'mu-turn-status'}>{status}</div>
        <Bubble api={api} tn={tn} right={tn?.pid === x.b.pid} act={act} />
        <div class="mu-counts">
          {counts && (
            <>
              <span>
                <Emoji e="🔥" size={28} />
                {String(counts.fire)}
              </span>
              <span>
                <Emoji e="🍅" size={28} />
                {String(counts.boo)}
              </span>
            </>
          )}
        </div>
      </div>
      <TimerBar endsAt={!x.turn || x.turn.state === 'done' ? 0 : x.turn.endsAt} label />
    </>
  );
}

// ------------------------------------------------------------------ results

function MatchResult({ data: d, api }: Props<'matchResult'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.fadeOutMusic(1);
    audio.fanfare();
  });
  const crown = useMemo(() => api.crownEl(), []);
  const w = api.player(d.winner);
  const l = api.player(d.loser);
  const wf = d.a.pid === d.winner ? d.a : d.b;
  const lf = d.a.pid === d.winner ? d.b : d.a;
  return (
    <>
      <div class="g-header">
        <StageChip api={api} d={d} />
      </div>
      <div class="mu-result">
        <div class="mu-res-side won" style={{ '--c': w.color }}>
          <div class="mu-crown">
            <Dom node={crown} />
          </div>
          <Avatar p={w} pose="laughing" scale={8} />
          <div class="mu-name">{w.name}</div>
        </div>
        <div class="mu-res-mid">
          <div class="mu-title">{t('mutter.result.winner', { name: w.name })}</div>
          <div class="mu-rounds">{t('mutter.result.rounds', { a: wf.rounds, b: lf.rounds })}</div>
        </div>
        <div class="mu-res-side lost" style={{ '--c': l.color }}>
          <Avatar p={l} pose="sad" scale={6} />
          <div class="mu-name">{l.name}</div>
        </div>
      </div>
    </>
  );
}

function StandingsScreen({ data: d, api }: Props<'standings'>) {
  const { t } = api;
  return (
    <>
      <Standings api={api} standings={d.standings} title={t(`mutter.standings.${d.title}`)} />
      {d.title === 'qualifier' && d.last && (
        <div class="mu-note">{t('mutter.standings.advance')}</div>
      )}
    </>
  );
}

function Bracket({ data: d, api }: Props<'bracket'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('thinking');
  });
  const slot = (pid: string | null, won: boolean, lost: boolean) => {
    if (!pid) return <div class="mu-slot empty">?</div>;
    const p = api.player(pid);
    return (
      <div class={`mu-slot${won ? ' won' : ''}${lost ? ' lost' : ''}`} style={{ '--c': p.color }}>
        <Face p={p} size={32} />
        <span>{p.name}</span>
      </div>
    );
  };
  const final = d.stages[d.stages.length - 1]?.matches[0];
  return (
    <>
      <div class="mu-title">{t('mutter.bracket.title')}</div>
      <div class="mu-bracket">
        {d.stages.map((s) => (
          <div class="mu-col">
            <div class="lbl">{t(`mutter.stage.${s.kind}`)}</div>
            {s.matches.map((m) => (
              <div class="panel mu-match">
                {slot(m.a, !!m.winner && m.winner === m.a, !!m.winner && m.winner !== m.a)}
                {slot(m.b, !!m.winner && m.winner === m.b, !!m.winner && m.winner !== m.b)}
              </div>
            ))}
          </div>
        ))}
      </div>
      {final?.winner && (
        <div class="mu-champ pop-in">
          {t('mutter.bracket.champion', { name: api.player(final.winner).name })}
        </div>
      )}
    </>
  );
}

function Summary({ data: d, api }: Props<'summary'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('thinking');
  });
  const card = (label: string, x: JokeHighlight | null, cls: string) => {
    if (!x) return null;
    const p = api.player(x.pid);
    return (
      <div class={`panel mu-hl ${cls} slide-up`} style={{ '--c': p.color }}>
        <div class="lbl">{label}</div>
        <div class="mu-joke">{x.text ?? t('mutter.battle.noText')}</div>
        <div class="mu-by">
          <Face p={p} size={32} />
          <span>{p.name}</span>
          <b>{`${x.net > 0 ? '+' : ''}${x.net}`}</b>
          <Emoji e="🔥" size={20} />
        </div>
      </div>
    );
  };
  return (
    <>
      <div class="mu-title">{t('mutter.summary.title')}</div>
      <div class="mu-hls">
        {card(t('mutter.summary.best'), d.best, 'best')}
        {card(t('mutter.summary.worst'), d.worst, 'worst')}
      </div>
    </>
  );
}
