/**
 * The parts of a vote on answers (Pointen Duell, Wortsalat, Reimschlacht; partly Lügenbaron). On
 * the server `Ballot` (server/kit/ballot.ts) keeps the votes – its `hostView()` and `phoneView()`
 * are what these components show.
 *
 * TV: `Writing` (waiting for the answers), `VoteFoot` and `CensorButton` while the vote runs,
 * `useVotersIn` + `Voters` + `AnswerAuthor` in the result. Phone: `PhoneVote`.
 */
import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { BaseApi, PlayerApi } from '../common/api.js';
import { audio } from '../common/audio.js';
import { t } from '../common/i18n.js';
import { Avatar, DoneFaces, Emoji, Face, TimerBar } from './components.js';
import { useAttention, useGameEvent } from './screen.js';

export const LETTERS = 'ABCDEFGHIJKLMNOP';

type Players = Pick<BaseApi, 'player'>;

// ---------------------------------------------------------------------- TV

/** Everybody writes: what is asked for (the children), the time, who is done (`foot`: in words). */
export function Writing({
  api,
  x,
  foot,
  children,
}: {
  api: Players;
  x: { players: string[]; done: string[]; endsAt: number };
  foot?: string;
  children: ComponentChildren;
}) {
  useGameEvent<{ e: string }>((e) => {
    if (e.e === 'done') audio.submit();
  });
  return (
    <>
      <div class="g-center">{children}</div>
      <TimerBar endsAt={x.endsAt} label tick />
      <div class="vt-foot">
        <DoneFaces
          players={x.players.map((p) => api.player(p))}
          done={(pid) => x.done.includes(pid)}
        />
        {foot && <div class="muted vt-count">{foot}</div>}
      </div>
    </>
  );
}

/** Below the answers: the time, who voted, how many votes. `tick`: the last seconds are heard. */
export function VoteFoot({
  api,
  x,
  tick = false,
}: {
  api: Players;
  x: { voters: string[]; done: string[]; audience: number; endsAt: number };
  tick?: boolean;
}) {
  const count = t('common.vote.count', { n: x.done.length, total: x.voters.length });
  return (
    <>
      <TimerBar endsAt={x.endsAt} label tick={tick} />
      <div class="vt-foot">
        <DoneFaces
          players={x.voters.map((p) => api.player(p))}
          done={(pid) => x.done.includes(pid)}
        />
        <div class="muted vt-count">
          {x.audience ? `${count} · ${t('common.vote.audience', { n: x.audience })}` : count}
        </div>
      </div>
    </>
  );
}

/** 🚫 in the corner of an answer: the host (not the phones) takes an inappropriate one out. */
export function CensorButton({ onClick }: { onClick: () => void }) {
  return (
    <button class="btn ghost small vt-censor" title={t('common.vote.censor')} onClick={onClick}>
      <Emoji e="🚫" size={16} />
    </button>
  );
}

/**
 * The result: the voters' faces come in one after the other (a blip each), then the audience,
 * then a ding – or the win jingle for a clean sweep. Gives how much of each option to show.
 */
export function useVotersIn(
  options: { voters: string[]; audience: number }[],
  sweep: boolean,
  first = 500,
): { voters: number; audience: boolean }[] {
  const [ms, setMs] = useState(0);
  const at = (k: number) => first + k * 200;
  useEffect(() => {
    const steps = options.flatMap((o) => [
      ...o.voters.map((_, k) => ({ ms: at(k), sound: () => audio.blip() })),
      { ms: at(o.voters.length) + 100, sound: null },
    ]);
    steps.push({ ms: first + 400, sound: () => (sweep ? audio.win() : audio.ding()) });
    const timers = steps.map((s) =>
      setTimeout(() => {
        setMs((m) => Math.max(m, s.ms));
        s.sound?.();
      }, s.ms),
    );
    return () => timers.forEach(clearTimeout);
  }, []);
  return options.map((o) => ({
    voters: o.voters.filter((_, k) => at(k) <= ms).length,
    audience: !!o.audience && at(o.voters.length) + 100 <= ms,
  }));
}

/** Who voted for an answer (`shown`: from useVotersIn). */
export function Voters({
  api,
  o,
  shown,
}: {
  api: Players;
  o: { voters: string[]; audience: number };
  shown: { voters: number; audience: boolean };
}) {
  return (
    <div class="vt-voters">
      {o.voters.slice(0, shown.voters).map((v) => (
        <span key={v} class="pop-in">
          <Face p={api.player(v)} size={34} />
        </span>
      ))}
      {shown.audience && (
        <span class="vt-aud">
          <Emoji e="👀" size={26} />
          {`×${o.audience}`}
        </span>
      )}
    </div>
  );
}

/** Whose answer it was, how they take it, and their points. */
export function AnswerAuthor({
  api,
  o,
  won,
}: {
  api: Players;
  o: { pid: string; points: number };
  won: boolean;
}) {
  const p = api.player(o.pid);
  return (
    <div class="vt-author">
      <Avatar p={p} pose={won ? 'laughing' : o.points ? 'happy' : 'disappointed'} scale={2} />
      <span>{p.name}</span>
      <b class={o.points ? undefined : 'zero'}>{`+${o.points}`}</b>
    </div>
  );
}

// ------------------------------------------------------------------- phone

interface PhoneOption {
  id: number;
  censored?: boolean;
  text?: string | null;
}

/**
 * The vote on the phone: a tap shows at once, then the server's view counts; a censored answer
 * gives the vote back. `own`: shown instead of the answers to those whose answers are up.
 * An answer is its letter and text (none: not listed), or what `choice` makes of it.
 */
export function PhoneVote<O extends PhoneOption>({
  api,
  x,
  cls,
  head,
  label,
  own,
  choice,
  choiceCls = '',
  off,
}: {
  api: Pick<PlayerApi, 'vibrate' | 'audience' | 'attention'> & {
    send(m: { a: 'vote'; id: number }): void;
  };
  x: {
    key: string;
    endsAt: number;
    options: O[];
    mine: number;
    canVote: boolean;
    vote: number | null;
  };
  cls: string;
  head: ComponentChildren;
  label: string;
  own: string;
  choice?: (o: O, mine: boolean) => ComponentChildren;
  choiceCls?: string;
  /** answers nobody can vote for */
  off?: (o: O) => boolean;
}) {
  const [picked, setPicked] = useState(x.vote);
  useGameEvent<{ e: string; id?: number }>((e) => {
    if (e.e === 'voted') setPicked(e.id ?? null);
  });
  let vote = x.vote ?? picked;
  if (vote != null && x.options[vote]?.censored) vote = null;
  useAttention(api, x.canVote && vote == null ? x : null);
  return (
    <div class={`g-col ${cls}`}>
      <TimerBar endsAt={x.endsAt} />
      {head}
      <div class="choices">
        {!x.canVote && !api.audience ? (
          <div class="p-center">
            <div class="big">{own}</div>
          </div>
        ) : (
          <>
            <div class="lbl">{label}</div>
            {x.options.map((o, i) =>
              !choice && o.text == null && !o.censored ? null : (
                <button
                  key={o.id}
                  class={`card choice ${choiceCls}${vote === o.id ? ' on' : ''}`}
                  disabled={o.censored || x.mine === o.id || vote != null || off?.(o)}
                  onClick={() => {
                    setPicked(o.id);
                    api.vibrate(20);
                    api.send({ a: 'vote', id: o.id });
                  }}
                >
                  {choice ? (
                    choice(o, x.mine === o.id)
                  ) : (
                    <>
                      <span class="ck">{LETTERS[i]}</span>
                      <span class="grow">{o.censored ? t('common.vote.censored') : o.text}</span>
                      {x.mine === o.id && <span class="chip">{t('common.vote.mine')}</span>}
                    </>
                  )}
                </button>
              ),
            )}
          </>
        )}
      </div>
      <div class="muted center">{vote != null ? t('common.vote.voted') : ''}</div>
    </div>
  );
}

/** ✔ Everything sent, the others still write. */
export function AllDone() {
  return (
    <div class="p-center">
      <div class="qp-big">✔</div>
      <div class="muted blink">{t('common.vote.allDone')}</div>
    </div>
  );
}
