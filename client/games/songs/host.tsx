import { render } from 'preact';
import { useEffect, useMemo, useRef } from 'preact/hooks';
import { signal, type Signal } from '@preact/signals';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, type ScreenProps, useMusic } from '/js/ui/screen.js';
import { Dom, Emoji, Face, IconText, IntroBar, TeamsBar } from '/js/ui/components.js';
import { timeColor, useEverySecond, useTimeLeft } from '/js/ui/time.js';
import { SongPlayer } from './song-player.js';
import { introRules } from './rules.js';
import { tvUnit } from '/js/common/pixel.js';
import type { SongPlayerInfo, SongResult, SongTurn } from '/shared/games/songs.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { SongHostView, SongTypes } from '/shared/games/songs.js';

type Api = HostApi<SongTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<SongTypes, 'hostEvent'>;
type View = SongHostView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api> & { player: SongPlayer };

useCss('/games/songs/songs.css');

const FULL_BAR = `width:100%;background:${timeColor(1)}`;

const LABEL_COLORS = ['#ff4f9a', '#ffd23f', '#3ee0d0', '#6fdc4a', '#4a8cff', '#ff9a3c', '#b36bff'];

/** 32x32 pixel vinyl record. */
function vinyl(scale: number, label: string) {
  const c = document.createElement('canvas');
  c.className = 'px vinyl';
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const d = Math.hypot(x - 15.5, y - 15.5);
      if (d > 15.5) continue;
      let col = d > 14.5 ? '#0d0820' : Math.floor(d) % 3 === 0 ? '#2a2438' : '#17121f';
      if (d < 6.5) col = label;
      if (d < 5.5 && d > 4.5) col = '#fff6';
      if (d < 1.5) col = '#0d0820';
      // printed text on the label: the only asymmetric detail, so the 90° spin steps show
      if ((y === 12 && x >= 14 && x <= 17) || (y === 19 && x >= 14 && x <= 16)) col = '#0d082066';
      if (col.length > 7) {
        // translucent detail: paint it over the label colour
        ctx.fillStyle = label;
        ctx.fillRect(x, y, 1, 1);
      }
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  c.style.width = tvUnit(32 * scale);
  c.style.height = tvUnit(32 * scale);
  return c;
}

function Vinyl({ scale, label }: { scale: number; label: string }) {
  const node = useMemo(() => vinyl(scale, label), [scale, label]);
  return <Dom node={node} />;
}

/** Over everything: autoplay blocked ("click to play"), or the music turned to zero. */
function Overlay({
  api,
  blocked,
  muted,
}: {
  api: Api;
  blocked: Signal<(() => void) | null>;
  muted: Signal<boolean>;
}) {
  const { audio, t } = api;
  return (
    <>
      {blocked.value && (
        <button
          class="btn big yellow sq-blocked"
          onClick={() => {
            const resume = blocked.value;
            resume?.();
            blocked.value = null;
          }}
        >
          <IconText text={t('songs.clickToPlay')} />
        </button>
      )}
      {muted.value && (
        <button
          class="btn big yellow sq-blocked"
          onClick={() => {
            audio.unlock();
            audio.setMusicLevel(0.5);
            audio.setMusicMuted(false);
          }}
        >
          <IconText text={t('songs.muted')} />
        </button>
      )}
    </>
  );
}

export function mount(root: HTMLElement, api: Api) {
  // the player survives screen changes so the song keeps playing during the reveal
  const ytBox = document.createElement('div');
  ytBox.className = 'sq-yt';
  ytBox.innerHTML = '<div class="sq-yt-cover">♪</div>';
  document.body.append(ytBox);
  const player = new SongPlayer(ytBox);
  const { audio } = api;
  // a music quiz needs sound: music muted in an earlier game comes back at 50 % – where the lobby's
  // sound plays, not on a PC that shows the TV's picture
  if (api.speaker && (audio.musicMuted || audio.musicLevel === 0)) {
    audio.setMusicLevel(0.5);
    audio.setMusicMuted(false);
  }
  // the clips follow the music slider – and while one is on, the music shows "Song Quiz" as the
  // track (never the real title, that would spoil the answer)
  player.setGain(audio.externalVol);
  const blocked = signal<(() => void) | null>(null);
  const muted = signal(false);
  const overlay = document.createElement('div');
  document.body.append(overlay);
  render(<Overlay api={api} blocked={blocked} muted={muted} />, overlay);
  let current: View | null = null;
  /** turned to zero while a song plays: say so (like the autoplay block) */
  const checkMuted = () => {
    muted.value =
      api.speaker && audio.externalVol === 0 && (current?.screen === 'listen' || player.playing);
  };
  const offVolume = audio.onVolumeChange(() => {
    player.setGain(audio.externalVol);
    checkMuted();
  });
  player.onStart = () => (blocked.value = null);
  player.onBlocked = (resume) => (blocked.value = resume);
  // the countdown on the phones starts once the clip is audible here (only where the lobby's sound
  // plays – from other TV views it isn't sent)
  player.onPlaying = () => {
    if (current?.screen === 'listen') api.game({ a: 'playing', round: current.round });
  };

  // the screens share the song player
  const router = screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      listen: screen((p: ScreenProps<V<'listen'>, Api>) => <Listen {...p} player={player} />),
      reveal: screen((p: ScreenProps<V<'reveal'>, Api>) => <Reveal {...p} player={player} />),
    },
    { cls: 'songs' },
  );
  return {
    ...router,
    update(data: View) {
      const fresh = data.key !== current?.key || data.screen !== current?.screen;
      current = data;
      if (fresh && data.screen === 'listen') audio.setExternalTrack('songQuiz');
      // load the next clip while the intro / reveal is on
      if (data.screen !== 'listen' && data.next)
        player.prefetch(data.next.source, data.next.startAt);
      router.update(data);
      if (fresh) checkMuted();
    },
    destroy() {
      router.destroy?.();
      player.destroy();
      ytBox.remove();
      render(null, overlay);
      overlay.remove();
      offVolume();
      audio.setExternalTrack(null);
    },
  };
}

function Header({ api, d }: { api: Api; d: V<'listen'> | V<'reveal'> | V<'intro'> }) {
  const { t } = api;
  return (
    <div class="sq-header">
      <div class="chip round">{t('songs.round', { n: d.round, total: d.rounds })}</div>
      {'list' in d && (
        <div class="chip">
          <Emoji e={d.list.icon} size={24} />
          {d.list.title}
        </div>
      )}
      {d.mode === 'timeline' && <div class="chip">{t('songs.player.target', { n: d.target })}</div>}
    </div>
  );
}

function Intro({ data: d, api }: ScreenProps<V<'intro'>, Api>) {
  const { t } = api;
  useMusic('boogie', { fade: 0.6 });
  const rules = introRules(t, d, d.teams.length > 0);
  return (
    <div class="sq-intro">
      <div class="sq-logo">
        <Vinyl scale={4} label="#ff4f9a" />
        <h1>{t('songs.name')}</h1>
      </div>
      <div class="tagline">{t(`songs.modes.${d.mode}`)}</div>
      <div class="panel rules">
        <h2>{t('songs.intro.title')}</h2>
        <ol>
          {rules.map((r, i) => (
            <li class="slide-up" style={{ animationDelay: `${i * 0.6}s` }}>
              {r}
            </li>
          ))}
        </ol>
      </div>
      {/* the starting cards */}
      {d.teams.length > 0 && (
        <TeamsBar
          api={api}
          teams={d.teams.map((tm) => ({ ...tm, score: d.mode === 'timeline' ? 1 : 0 }))}
        />
      )}
      <IntroBar endsAt={d.endsAt} />
    </div>
  );
}

function PlayerStrip({
  api,
  players,
  mode,
}: {
  api: Api;
  players: SongPlayerInfo[];
  mode: string;
}) {
  return (
    <div class="sq-players">
      {players.map((p) => {
        const prof = api.player(p.pid);
        return (
          <div class={p.answered ? 'sq-pl done' : 'sq-pl'}>
            <Face p={prof} size={52} />
            <div class="n">{prof.name}</div>
            <div class="c">
              {mode === 'timeline' ? api.t('songs.cards', { n: p.cards }) : api.points(p.points)}
            </div>
            {p.answered && <div class="tick">✔</div>}
            {p.named && (
              <div class="mic">
                <Emoji e="🎤" size={20} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Team mode: the timeline of the team at turn, where it put the song and the others' bets. */
function TurnTimeline({ turn }: { turn: SongTurn }) {
  const row = [];
  for (let i = 0; i <= turn.timeline.length; i++) {
    const bet = turn.steals.find((s) => s.slot === i);
    if (turn.placed === i)
      row.push(
        <div class="sq-year mine pop-in" style={{ '--team': turn.team.color }}>
          ?
        </div>,
      );
    else if (bet)
      row.push(
        <div class="sq-year bet pop-in" style={{ '--team': bet.team.color }}>
          <Emoji e="🪙" size={24} />
        </div>,
      );
    if (i < turn.timeline.length) row.push(<div class="sq-year">{String(turn.timeline[i])}</div>);
  }
  return <div class="sq-years">{row}</div>;
}

function Listen({ data: d, api, player }: Props<'listen'>) {
  const { t, audio } = api;
  const left = useTimeLeft(d.endsAt);
  useEverySecond(left, (sec) => {
    if (sec <= 5 && sec > 0) audio.tick(true);
  });
  useGameEvent<Ev>((e) => {
    if (e.e === 'place' || e.e === 'year') audio.submit();
    if (e.e === 'buy' || e.e === 'steal' || e.e === 'skip') audio.coin();
  });
  // the equalizer jumps while the song plays (~9 times a second, half way first) – a timer, not
  // requestAnimationFrame or a CSS transition: those keep the page busy with 60 frames a second
  const bars = useRef<HTMLDivElement[]>([]);
  useEffect(() => {
    audio.stopMusic();
    player.play(d.source, d.startAt);
    const from: number[] = [];
    const to: number[] = [];
    let half = false;
    const eq = setInterval(() => {
      half = !half;
      const on = player.playing;
      bars.current.forEach((b, i) => {
        const was = to[i] ?? 6; // % (the height in the CSS)
        if (half) {
          const base = on ? 0.25 + Math.random() * 0.75 * (1 - Math.abs(i - 8) / 14) : 0.06;
          from[i] = was;
          to[i] = Math.round(base * 8) * 12.5;
        }
        if (from[i] !== to[i]) b.style.height = `${half ? (from[i] + to[i]) / 2 : to[i]}%`;
      });
    }, 55);
    return () => clearInterval(eq);
  }, []);
  return (
    <>
      <Header api={api} d={d} />
      <div class="sq-stage">
        <div class="sq-disc">
          <Vinyl scale={9} label={LABEL_COLORS[d.round % LABEL_COLORS.length]} />
        </div>
        <div class="sq-side">
          {d.turn && (
            <div class="sq-turn" style={{ '--team': d.turn.team.color }}>
              {d.turn.closing ? t('songs.closing') : t('songs.turn', { team: d.turn.team.name })}
            </div>
          )}
          <div class="sq-listen blink">{d.source ? t('songs.listen') : t('songs.noSource')}</div>
          {/* until the clip plays (endsAt null) the countdown stands still */}
          <div class="sq-num">{d.endsAt ? left.seconds : d.clip}</div>
          <div class="sq-bar">
            <div class="sq-bar-fill" style={d.endsAt ? left.bar : FULL_BAR} />
          </div>
          <div class="sq-eq">
            {Array.from({ length: 18 }, (_, i) => (
              <div
                class="sq-eq-bar"
                ref={(el) => {
                  if (el) bars.current[i] = el;
                }}
              />
            ))}
          </div>
        </div>
      </div>
      {d.turn ? (
        <div class="sq-teams">
          {d.mode === 'timeline' && <TurnTimeline turn={d.turn} />}
          <TeamsBar
            api={api}
            active={d.turn.team.id}
            teams={d.players.map((p) => ({
              ...p.team!,
              score: d.mode === 'timeline' ? p.cards : p.points,
            }))}
          />
        </div>
      ) : (
        <div>
          <PlayerStrip api={api} players={d.players} mode={d.mode} />
          <div class="sq-answered">
            {t('songs.answered', {
              n: d.players.filter((p) => p.answered).length,
              total: d.players.length,
            })}
          </div>
        </div>
      )}
    </>
  );
}

function Reveal({ data: d, api, player }: Props<'reveal'>) {
  const { t, fmt, audio } = api;
  const timeline = d.mode === 'timeline';
  const song = d.song;
  useEffect(() => {
    audio.ding();
    // keep the music going for a few seconds, then fade out slowly
    const stop = setTimeout(() => player.stop(5000), 3500);
    const won = d.winners?.length ? setTimeout(() => audio.win(), 900) : undefined;
    return () => {
      clearTimeout(stop);
      clearTimeout(won);
    };
  }, []);
  return (
    <>
      <Header api={api} d={d} />
      <div class="sq-reveal">
        <div class="sq-disc slow">
          <Vinyl scale={5} label={LABEL_COLORS[d.round % LABEL_COLORS.length]} />
        </div>
        <div class="sq-card flip">
          <div class="sq-card-year">{String(song.year)}</div>
          <div class="sq-card-artist">{song.artist}</div>
          <div class="sq-card-title">{song.title}</div>
        </div>
      </div>
      <div class={d.players.length > 6 ? 'sq-results many' : 'sq-results'}>
        {d.players.map((p, i) => {
          const prof = p.team ?? api.player(p.pid);
          const r: Partial<SongResult> = p.result || {};
          // team mode: only the team at turn (and whoever bet on another gap) was right or wrong
          const rival = d.turn !== null && p.pid !== d.turn;
          let detail: string;
          if (rival)
            detail = r.steal === undefined ? '' : t(r.steal ? 'songs.stolen' : 'songs.stealMissed');
          else if (timeline) {
            if (r.slot == null) detail = t('songs.noAnswer');
            else {
              const [a, b] = r.between || [];
              detail = `${a ?? '…'} – ${b ?? '…'}`;
            }
          } else detail = r.guess != null ? `${r.guess} (±${r.diff})` : t('songs.noAnswer');
          return (
            <div
              class={r.correct ? 'sq-res slide-up ok' : 'sq-res slide-up'}
              style={{ animationDelay: `${0.8 + i * 0.12}s` }}
            >
              {p.team ? (
                <div class="sq-res-team" style={{ background: p.team.color }} />
              ) : (
                <Face p={api.player(p.pid)} size={44} />
              )}
              <div class="sq-res-name">{prof.name}</div>
              <div class="sq-res-mark">
                {rival && r.steal === undefined ? '' : r.correct ? '✔' : '✘'}
              </div>
              <div class="sq-res-detail">
                {r.bought ? `${detail} (${t('songs.bought')})` : detail}
              </div>
              {r.named?.title || r.named?.artist ? (
                <div class="sq-res-named">
                  <Emoji e="🎤" size={18} />
                  {t('songs.named')}
                </div>
              ) : (
                <div />
              )}
              {timeline ? (
                <div class="sq-res-tok">
                  <Emoji e="🪙" size={18} />
                  {` ${p.tokens}${r.token ? ' (+1)' : ''}`}
                </div>
              ) : (
                <div class="sq-res-pts">
                  {!rival ? (
                    `+${r.points || 0}`
                  ) : r.token ? (
                    <>
                      +1 <Emoji e="🪙" size={18} />
                    </>
                  ) : null}
                </div>
              )}
              {timeline ? (
                <div class="sq-res-cards">
                  <div class="sq-prog">
                    <div
                      style={{
                        width: `${Math.min(100, (p.cards / d.target) * 100)}%`,
                        background: prof.color,
                      }}
                    />
                  </div>
                  <span>{t('songs.cards', { n: p.cards })}</span>
                </div>
              ) : (
                <div class="sq-res-cards">{fmt(p.points)}</div>
              )}
            </div>
          );
        })}
      </div>
      {d.winners?.length ? (
        <div class="sq-win pop-in">
          {t('songs.winner', {
            name: d.winners
              .map((id) => d.players.find((p) => p.pid === id)?.team?.name ?? api.player(id).name)
              .join(' & '),
            n: d.target,
          })}
        </div>
      ) : null}
    </>
  );
}
