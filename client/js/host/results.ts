import { clear, h, sleep } from '../common/dom.js';
import { HEAD_Y, tvUnit, wearClownHat } from '../common/pixel.js';
import type { HostApi } from '../common/api.js';
import type { HostScreen } from './main.js';
import type { HostView } from '/shared/protocol.js';

const CONFETTI = ['#ff4f9a', '#ffd23f', '#3ee0d0', '#6fdc4a', '#4a8cff', '#b36bff'];

/**
 * Confetti once over the whole screen. The pieces go together after the last one has landed: taking
 * each away on its own was a layout and a paint more for each of them (a quarter of the work).
 */
function confetti(n = 90) {
  let falling = n;
  const layer = h('div.confetti-layer', {
    onanimationend: () => {
      if (!--falling) layer.remove();
    },
  });
  for (let i = 0; i < n; i++)
    layer.append(
      h('div.confetti', {
        style: {
          left: `${Math.random() * 100}vw`,
          background: CONFETTI[i % CONFETTI.length],
          '--d': `${2.2 + Math.random() * 2.5}s`,
          '--dx': `${(Math.random() - 0.5) * 30}vw`,
          animationDelay: `${Math.random() * 1.2}s`,
        },
      }),
    );
  document.body.append(layer);
}

/** the next podium's fanfare: another one every time */
let fanfareNo = Math.floor(Math.random() * 100);

/**
 * Podium with poses (happy / proud / disappointed / sad), a crown dropping onto the winner and
 * hats a game hands out (the Dummkopf's clown hat).
 */
export function mountPodium(
  el: HTMLElement,
  api: HostApi,
  view: Extract<HostView, { screen: 'podium' }>,
): HostScreen {
  const { t, audio, avatarEl, crownEl } = api;
  el.classList.add('podium-screen');
  const winnerText = h('div.winner-text');
  const podium = h('div.podium');
  el.append(h('h1', t(view.party ? 'party.ceremony' : 'podium.title')), winnerText, podium);
  const gold = (r: (typeof view.ranking)[number]) => {
    const n = view.party?.gold[r.id];
    return n ? h('div.podium-gold', api.emojiImg('🪙', 22), `+${n}`) : null;
  };

  const ranking = view.ranking;
  const huge = ranking.length > 7;
  const onPodium = huge ? ranking.slice(0, 5) : ranking;
  const below = huge ? ranking.slice(5) : [];
  const many = onPodium.length > 5;
  // order on the podium: 4th.. | 2nd | 1st | 3rd | 5th..
  const top = onPodium.slice(0, 3);
  const rest = onPodium.slice(3);
  const order: typeof ranking = [];
  if (top[1]) order.push(top[1]);
  if (top[0]) order.push(top[0]);
  if (top[2]) order.push(top[2]);
  rest.forEach((r, i) => (i % 2 ? order.push(r) : order.unshift(r)));

  // Avatars have their own sizes (tvUnit()), the blocks and texts grow with the screen: on a short (wide)
  // screen the podium would reach below the bottom edge. So: build it, measure, and if it does not
  // fit, build it again with avatars that are smaller by what is missing (half-pixel steps).
  const slots = new Map();
  const build = (fit: number) => {
    clear(podium);
    el.querySelector('.podium-rest')?.remove();
    slots.clear();
    const px = (scale: number) => Math.max(1, Math.floor(scale * fit * 2) / 2);
    for (const r of order) {
      const p = api.player(r.id);
      const scale = px(r.rank === 1 ? 6 : many ? 3 : 4);
      const av = avatarEl(p, { pose: r.pose, scale, name: true });
      const blockCls = r.rank <= 3 ? `r${r.rank}` : 'rx';
      // everything beyond the first three slots is narrow (ties can put several players on rank 3)
      const slot = h(
        `div.podium-slot${rest.includes(r) ? '.small' : ''}`,
        av,
        h('div.score', r.label || api.points(r.score)),
        gold(r),
        h(`div.podium-block.${blockCls}`, String(r.rank)),
      );
      slots.set(r, { slot, av, scale });
      podium.append(slot);
    }
    if (below.length) {
      const strip = h('div.podium-rest');
      for (const r of below) {
        const scale = px(2);
        const av = avatarEl(api.player(r.id), { pose: r.pose, scale, name: true });
        const slot = h(
          'div.podium-slot.rest-slot',
          av,
          h('div.score', `${r.rank}. · ${r.label || api.points(r.score)}`),
          gold(r),
        );
        slots.set(r, { slot, av, scale });
        strip.append(slot);
      }
      el.append(strip);
    }
  };
  build(1);
  const over = el.scrollHeight - el.clientHeight;
  if (over > 0 && el.clientHeight) {
    // the tallest slot (the winner's) gives it all back from its avatar
    const tallest = Math.max(
      ...[...slots.values()].map((s) => s.av.querySelector('canvas').offsetHeight),
    );
    build(Math.max(0.3, (tallest - over) / tallest));
    // still too tall (a very wide screen: the texts grow with its width): shrink it all to fit
    const room = el.clientHeight;
    const full = el.scrollHeight;
    if (full > room) {
      el.style.height = `${full}px`;
      el.style.transformOrigin = 'top center';
      el.style.transform = `scale(${room / full})`;
    }
  }

  /** shows a slot – and drops the hat its player gets (once) */
  const reveal1 = (r: (typeof ranking)[number]) => {
    const s = slots.get(r);
    s.slot.classList.add('show');
    if (r.hat === 'clown' && !s.hat) s.hat = wearClownHat(s.av, s.scale);
  };

  let alive = true;
  (async () => {
    audio.fadeOutMusic(0.4);
    // reveal from last to first
    const reveal = [...ranking].reverse();
    for (const r of reveal) {
      if (!alive) return;
      if (r.rank === 1) break;
      reveal1(r);
      audio.blip();
      await sleep(ranking.length > 6 ? 280 : 700);
    }
    if (!alive) return;
    // a party can have a winning team without a winner in the players' own table
    const partyTeam = view.teams?.find((x) => x.id === view.party?.team);
    if (view.noWinner && !partyTeam) {
      // a tie between everybody: no crown, no fanfare – and no defeat either
      for (const r of ranking) reveal1(r);
      winnerText.textContent = t('podium.noWinner');
      winnerText.classList.add('pop-in');
      audio.roundOver();
      return;
    }
    audio.drumroll(1.8);
    await sleep(1900);
    if (!alive) return;
    for (const r of ranking) if (r.rank === 1) reveal1(r);
    const winners = view.noWinner ? [] : ranking.filter((r) => r.rank === 1);
    const bestTeam = view.teams?.length ? [...view.teams].sort((a, b) => b.score - a.score) : null;
    const partyWinner = (name: string, several: boolean) =>
      t(view.teams ? 'party.bestPlayer' : several ? 'party.winners' : 'party.winner', { name });
    if (view.party) {
      const names = winners.map((w) => api.player(w.id).name).join(' & ');
      if (partyTeam)
        winnerText.append(
          h(
            'span',
            { style: { color: partyTeam.color } },
            t('podium.teamWins', { name: partyTeam.name }),
          ),
        );
      if (names) winnerText.append(h('div', partyWinner(names, winners.length > 1)));
    } else if (bestTeam && bestTeam[0].score !== bestTeam[1]?.score) {
      winnerText.textContent = t('podium.teamWins', { name: bestTeam[0].name });
      winnerText.style.color = bestTeam[0].color;
    } else {
      winnerText.textContent =
        winners.length > 1
          ? t('podium.tie')
          : t('podium.winner', { name: api.player(winners[0].id).name });
    }
    winnerText.classList.add('pop-in');
    await sleep(500);
    if (!alive) return;
    audio.fanfare(fanfareNo++);
    for (const w of winners) {
      const { av, scale } = slots.get(w);
      const body = av.querySelector('.avatar-body');
      const crown = crownEl(scale);
      // the crown is 10px tall (incl. outline); let it overlap the head by 3px
      crown.style.top = tvUnit((HEAD_Y - 8) * scale);
      body.append(crown);
      for (let i = 0; i < 6; i++) {
        body.append(
          h('div.sparkle', {
            style: {
              left: `${Math.random() * 100}%`,
              top: `${-10 + Math.random() * 60}%`,
              '--sz': `${scale * 2}px`,
              animationDelay: `${Math.random()}s`,
            },
          }),
        );
      }
    }
    confetti();
    await sleep(2600);
    if (alive) audio.playMusic('victory');
  })();

  return {
    destroy() {
      alive = false;
      document.querySelector('.confetti-layer')?.remove();
    },
  };
}

/** Stats & achievements after a game. */
export function mountStats(
  el: HTMLElement,
  api: HostApi,
  view: Extract<HostView, { screen: 'stats' }>,
): HostScreen {
  const { t, emojiImg, gameIcon, faceEl, audio } = api;
  el.classList.add('stats-screen');
  const grid = h(`div.stats-grid${view.cards.length > 4 ? '.many' : ''}`);
  el.append(
    h('h1', t('statsScreen.title')),
    grid,
    h(
      'div.stats-actions',
      h(
        'button.btn.big.yellow',
        {
          onclick: () => {
            audio.blip();
            api.send({ t: 'again' });
          },
        },
        emojiImg('🔁', 28),
        t('statsScreen.again'),
      ),
      h(
        'button.btn.big.ghost',
        {
          onclick: () => {
            audio.blip();
            api.send({ t: 'lobby' });
          },
        },
        t('statsScreen.lobby'),
      ),
    ),
  );

  view.cards.forEach((c, i) => {
    const p = api.player(c.id);
    const lines = h('div.lines');
    let lastGame: string | null = null;
    for (const l of c.stats) {
      if (l.game && l.game !== lastGame) {
        lastGame = l.game;
        lines.append(
          h(
            'div',
            { style: { gridColumn: '1 / -1', color: 'var(--cyan)', marginTop: '.5vh' } },
            l.gameId ? gameIcon(l.gameId, 20, l.icon) : emojiImg(l.icon || '', 20),
            ` ${l.game}`,
          ),
        );
      }
      lines.append(h('div', l.label), h('div.v', api.fmt(l.value)));
    }
    const earned = h(
      'div.earned',
      h('h4', c.earned.length ? t('statsScreen.newAch') : t('statsScreen.noAch')),
    );
    for (const a of c.earned) {
      earned.append(
        h(
          'div.ach',
          emojiImg(a.icon, 30),
          h(
            'div.grow',
            h('div.ach-name', a.name, (a.count ?? 0) > 1 ? ` ×${a.count}` : ''),
            h('div.ach-desc', a.desc),
          ),
          a.first ? h('span.badge-new', t('statsScreen.new')) : null,
        ),
      );
    }
    grid.append(
      h(
        'div.panel.stat-card.slide-up',
        { style: { animationDelay: `${i * 0.12}s` } },
        h(
          'div.head',
          h('div.rank', `#${c.rank}`),
          faceEl(p, 48),
          h('div.name', p.name),
          h('div.pts', c.label || api.points(c.score)),
          c.gold ? h('div.gold', emojiImg('🪙', 22), `+${c.gold}`) : null,
        ),
        lines,
        earned,
      ),
    );
  });
  return {};
}
