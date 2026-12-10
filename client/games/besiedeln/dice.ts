import { h, clear } from '/js/common/dom.js';

/** pip cells (0…8 of a 3×3 grid) per face */
const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

function face(n: number): HTMLElement {
  const el = h('div.bs-die');
  for (let i = 0; i < 9; i++) el.append(h(`span${PIPS[n]?.includes(i) ? '.pip' : ''}`));
  return el;
}

export interface DiceBox {
  el: HTMLElement;
  /** tumbling for `ms`, then the faces and the sum */
  roll(d: [number, number], ms?: number): void;
  /** shows a result without animation (unless a roll is running) */
  set(d: [number, number] | null): void;
  stop(): void;
}

/** Two pixel dice and their sum (`seven`: the text for a 7). */
export function diceBox(seven: string): DiceBox {
  const dice = h('div.bs-dice-faces');
  const sum = h('div.bs-sum');
  const el = h('div.bs-dice', dice, sum);
  let timer = 0;
  let rolling = false;
  let shown = '';

  const show = (d: [number, number], landed: boolean) => {
    clear(dice).append(face(d[0]), face(d[1]));
    const s = d[0] + d[1];
    sum.textContent = landed ? (s === 7 ? seven : `= ${s}`) : '';
    sum.classList.toggle('seven', landed && s === 7);
    el.classList.toggle('landed', landed);
  };
  return {
    el,
    roll(d, ms = 1200) {
      clearInterval(timer);
      rolling = true;
      el.hidden = false;
      const until = performance.now() + ms;
      el.classList.add('rolling');
      timer = window.setInterval(() => {
        if (performance.now() >= until) {
          clearInterval(timer);
          rolling = false;
          el.classList.remove('rolling');
          show(d, true);
          shown = d.join();
          return;
        }
        show([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)], false);
      }, 70);
    },
    set(d) {
      if (rolling) return;
      el.hidden = !d;
      if (!d || d.join() === shown) return;
      shown = d.join();
      show(d, true);
    },
    stop: () => clearInterval(timer),
  };
}
