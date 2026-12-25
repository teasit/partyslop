/**
 * Bot players – used by the dev script (scripts/bots.ts, real websockets) and by the demo mode
 * (server/demo.ts, in-process). Bots play every game, badly but plausibly: random estimates,
 * random pins, made-up lies, scribbles, the lowest legal card …
 *
 * createBotBrain({ send, speed }) → { onMessage(msg), stop() }
 *   send(msg)  sends a game message ({ a: … }) for this bot
 *   speed      delay factor (0.3 = three times faster than a human-ish pace)
 * onMessage gets the messages the room sends to a phone ({ t: 'view', view }).
 *
 * Every game's bot lives with the game (GameDef.bot, server/games/<id>/bot.ts) and gets the
 * helpers below as a BotKit. A game without one is simply not played by bots.
 */
import type { ServerToPlayer } from '../shared/protocol.ts';
import type { BotKit, BotMsg, GameBot } from './types.ts';
import { allGames } from './games/index.ts';

/** how often a bot looks whether a pause is over */
const HOLD_MS = 100;

const pick = <T>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

export type { BotMsg };

export interface BotBrain {
  onMessage(m: ServerToPlayer): void;
  stop(): void;
}

/**
 * `texts(key)`: canned texts in the server's language (i18n lists `bots.<NAME>`, e.g. bots.LIES);
 * without them (or for German) the bots use the German ones in their game folder.
 */
export function createBotBrain({
  send,
  speed = 1,
  texts,
}: {
  send: (msg: BotMsg) => void;
  speed?: number;
  texts?: (key: string) => string[];
}): BotBrain {
  const list = (name: string, fallback: string[]) => {
    const l = texts?.(`bots.${name}`) || [];
    return l.length ? l : fallback;
  };
  const timers = new Set<NodeJS.Timeout>();
  let stopped = false;
  /** paused (or counting down after it): what the bot is about to do waits */
  let paused = false;
  let resumeAt = 0;
  const held = () => paused || Date.now() < resumeAt;
  let lastKey: string | null = null;

  const wait = (fn: () => void) => {
    const h = setTimeout(() => {
      timers.delete(h);
      if (stopped) return;
      if (held()) wait(fn);
      else fn();
    }, HOLD_MS);
    timers.add(h);
  };
  const later = (fn: () => void, min = 800, max = 4000) => {
    const h = setTimeout(
      () => {
        timers.delete(h);
        if (stopped) return;
        if (held()) wait(fn);
        else fn();
      },
      (min + Math.random() * (max - min)) * speed,
    );
    timers.add(h);
  };
  const every = (fn: () => boolean, ms: number, { realtime = false } = {}) => {
    const h = setInterval(
      () => {
        if (!stopped && held()) return;
        if (stopped || fn() === false) {
          clearInterval(h);
          timers.delete(h);
        }
      },
      realtime ? ms : ms * speed,
    );
    timers.add(h);
  };
  const fresh = (key: string) => {
    if (lastKey === key) return false;
    lastKey = key;
    return true;
  };
  const once = (key: string, fn: () => void, min?: number, max?: number) => {
    if (fresh(key)) later(fn, min, max);
  };

  // every game brings its own bot (GameDef.bot): made on first use, one per game and brain
  const kit: BotKit = { send, later, every, once, fresh, pick, list, stopped: () => stopped };
  const ownBots = new Map<string, GameBot | null>();
  const ownBot = (game: string) => {
    if (!ownBots.has(game)) ownBots.set(game, allGames.get(game)?.bot?.(kit) ?? null);
    return ownBots.get(game);
  };

  return {
    onMessage(m) {
      if (stopped) return;
      if (m.t === 'room') {
        paused = m.paused;
        resumeAt = m.resumeAt ?? 0;
        return;
      }
      if (m.t === 'gameEvent') {
        return ownBot(m.game)?.event?.(m.data); // called as a method, so a bot's event keeps its `this`
      }
      if (m.t !== 'view' || m.view.screen !== 'game') return;
      ownBot(m.view.game)?.view(m.view.data, !!m.view.audience);
    },
    stop() {
      stopped = true;
      for (const h of timers) {
        clearTimeout(h);
        clearInterval(h);
      }
      timers.clear();
    },
  };
}
