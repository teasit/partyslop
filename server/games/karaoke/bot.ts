/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * Karaoke: sings with a "microphone" – mostly the right notes (sometimes an octave up), with
 * wobbles and missed bits depending on the bot's talent; rates with 3–5 stars.
 */
import type { BotKit, GameBot } from '../../types.ts';
import type { KaraokePlayerView } from '../../../shared/games/karaoke.ts';

export function karaokeBot(kit: BotKit): GameBot {
  const talent = 0.45 + Math.random() * 0.5;
  return {
    view(d: KaraokePlayerView) {
      if (d.screen === 'ready' && d.role === 'singer' && !d.ready)
        kit.once(`r${d.key}`, () => kit.send({ a: 'ready', mic: d.usesMic }), 1500, 5000);
      if (d.screen === 'rate' && d.role === 'rater' && d.stars == null)
        kit.once(
          `s${d.key}`,
          () => kit.send({ a: 'rate', stars: 3 + Math.floor(Math.random() * 3) }),
          2000,
          8000,
        );
      if (d.screen !== 'sing' || d.role !== 'singer' || !d.mic || !kit.fresh(d.key)) return;
      const notes = d.lines.flatMap((l) => l.n);
      const octave = Math.random() < 0.5 ? 12 : 0;
      let t = d.song.from;
      let miss = 0;
      // real time, independent of the bot speed
      kit.every(
        () => {
          const now = d.song.from + (Date.now() - d.startAt);
          if (now > d.song.to) return false;
          const f: number[] = [];
          for (; t < now; t += 25) {
            const n = notes.find((x) => x.t <= t && t < x.t + x.d);
            if (miss > 0) miss -= 25;
            else if (Math.random() > talent + 0.04) miss = 150 + Math.random() * 400;
            const off = miss > 0 ? 2 + Math.random() * 4 : (Math.random() - 0.5) * 0.8;
            f.push(t, n ? Math.round((n.p + octave + off) * 10) : 0);
          }
          if (f.length) kit.send({ a: 'pitch', f });
          return true;
        },
        100,
        { realtime: true },
      );
    },
  };
}
