/**
 * "Bereit" on a game's intro (server: Room.intro, IntroReady in shared/protocol.ts). The pages
 * show it, not the games: every game whose TV view has `screen: 'intro'` gets it. The phone a
 * button under its screen, the TV the faces of who is ready. All online players ready: the game
 * goes on as if the host pressed "Weiter" (the timer and "Weiter" still work as before).
 */
import { h, clear } from './dom.js';
import { t } from './i18n.js';
import { faceEl } from './pixel.js';
import type { IntroReady, PublicProfile } from '/shared/protocol.js';

const readyCount = (s: IntroReady) => s.need.filter((pid) => s.ready.includes(pid)).length;

/** Phone / PC: "Bereit!" – once pressed, how many are ready. Hidden for the audience and bots. */
export function readyButton({ me, send }: { me: () => string | null; send: () => void }) {
  const el = h('div.intro-ready.hidden');
  let state: IntroReady | null = null;
  const draw = () => {
    const pid = me();
    const s = state;
    const show = !!s && !!pid && s.need.includes(pid);
    el.classList.toggle('hidden', !show);
    clear(el);
    if (!show) return;
    const done = s.ready.includes(pid);
    el.append(
      h(
        `button.btn.block.${done ? 'ghost' : 'green'}`,
        { type: 'button', disabled: done, onclick: () => !done && send() },
        done
          ? t('common.readyWaiting', { n: readyCount(s), total: s.need.length })
          : t('common.ready'),
      ),
    );
  };
  return {
    el,
    update(s: IntroReady | null) {
      state = s;
      draw();
    },
  };
}

/** TV: the faces of the players the intro waits for, ✔ on those who are ready. */
export function readyFaces(player: (pid: string) => PublicProfile | undefined) {
  const el = h('div.intro-ready-faces.hidden');
  return {
    el,
    update(s: IntroReady | null) {
      clear(el);
      const show = !!s && s.need.length > 0;
      el.classList.toggle('hidden', !show);
      if (!show) return;
      el.append(
        h('div.irf-label', t('common.readyCount', { n: readyCount(s), total: s.need.length })),
        h(
          'div.irf-faces',
          s.need.map((pid) => {
            const done = s.ready.includes(pid);
            return h(
              `div.irf-face${done ? '.done' : ''}`,
              faceEl(player(pid), 32),
              done && h('div.tick', '✔'),
            );
          }),
        ),
      );
    },
  };
}
