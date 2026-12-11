import { h, clear } from '/js/common/dom.js';
import { useCss, screenRouter, hostIntro, timerBar } from '/js/common/ui.js';
import { emoteImg } from '/js/common/pixel.js';
import { Battlefield, type Look } from './scene.js';
import {
  MAX_HP,
  type TanksHostEvent,
  type TanksHostView,
  type TanksTypes,
  type TeamInfo,
  type VolleyEvent,
} from '/shared/games/tanks.js';
import type { HostApi } from '/js/common/api.js';
import type { Emote } from '/shared/protocol.js';

type Api = HostApi<TanksTypes>;
type View = TanksHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

useCss('/games/tanks/tanks.css');

export const WEAPON_ICON: Record<string, string> = {
  shell: '💥',
  triple: '🔱',
  bouncer: '🏀',
  cluster: '🎆',
  bomblet: '🎆',
  roller: '🎳',
  dirt: '⛰️',
  nuke: '☢️',
  repair: '🔧',
};

/**
 * TV of Panzerschlacht: the battlefield over the whole width, the wind and the clock above, the
 * tanks' crews below; between the rounds the results.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, TanksHostEvent>(
    root,
    api,
    { intro, play, break: breakScreen },
    { cls: 'tanks', reactions: false },
  );
}

function intro(root: HTMLElement, d: V<'intro'>, api: Api) {
  const { t } = api;
  const rules: (string | Node)[] = [
    t('tanks.intro.rule1'),
    t('tanks.intro.rule2'),
    t('tanks.intro.rule3'),
    t('tanks.intro.rule4'),
  ];
  if (d.weapons.length) {
    rules.push(
      h(
        'div',
        t('tanks.intro.weapons'),
        h(
          'div.tk-intro-weapons',
          d.weapons.map((w) =>
            h(
              'span.tk-intro-weapon',
              api.emojiImg(WEAPON_ICON[w], 28),
              h('span', t(`tanks.weapon.${w}`)),
            ),
          ),
        ),
      ),
    );
  }
  if (d.crates) rules.push(t('tanks.intro.rule5'));
  const info = [t('tanks.intro.mode', { rounds: d.rounds })];
  if (d.wind === 'off') info.push(t('tanks.intro.windOff'));
  if (d.wind === 'storm') info.push(t('tanks.intro.storm'));
  return hostIntro(root, api, {
    game: 'tanks',
    endsAt: d.endsAt,
    music: 'tension',
    rules,
    info: info.join(' · '),
  });
}

/** the wind as arrows: one per 2.5 points, ◀ or ▶ */
export function windEl(api: { t: Api['t'] }, wind: number): HTMLElement {
  const n = Math.ceil(Math.abs(wind) / 2.5);
  const arrows = wind ? (wind > 0 ? '▶' : '◀').repeat(n) : '';
  return h(
    `span.tk-wind${Math.abs(wind) >= 8 ? '.strong' : ''}`,
    h('span.tk-wind-label', api.t('tanks.board.wind')),
    wind
      ? h(
          'span.tk-wind-arrows',
          wind < 0 ? arrows : '',
          h('b', String(Math.abs(wind))),
          wind > 0 ? arrows : '',
        )
      : h('b', api.t('tanks.board.noWind')),
  );
}

// ------------------------------------------------------------------ the round

function play(root: HTMLElement, d: V<'play'>, api: Api) {
  const { t, audio, faceEl } = api;
  audio.playMusic('tension');
  audio.setIntensity(0.25);
  const roundChip = h('span.chip.tk-round');
  const turnChip = h('span.chip.tk-turn');
  const windBox = h('span.tk-windbox');
  const bar = timerBar({ cls: 'tk-timer', onSecond: (s) => s <= 5 && s > 0 && audio.tick(s <= 3) });
  const clock = h('span.chip.tk-clock');
  const stage = h('div.tk-stage');
  const labels = h('div.tk-labels');
  const names = h('div.tk-names');
  const banner = h('div.tk-banner.hidden');
  const callout = h('div.tk-callout.hidden');
  const roster = h('div.tk-roster');
  const watching = h('div.tk-watching');
  stage.append(names, labels, callout, banner, bar.el);
  root.append(
    h('div.tk-play', h('div.tk-top', roundChip, turnChip, windBox, clock), stage, roster, watching),
  );

  const looks: Look[] = d.tanks.map((tk) => {
    const p = api.player(tk.pid);
    return {
      pid: tk.pid,
      color: p.color || '#ff4f9a',
      face: faceEl(p, 24, '', 'idle', { react: false }),
    };
  });
  let cur = d;
  let boomAt = 0;

  const label = (x: number, y: number, text: string | Node, cls = '', ms = 1600) => {
    const [rx, ry] = field.rel(x, y);
    const el = h(
      `div.tk-label${cls ? `.${cls}` : ''}`,
      { style: { left: `${rx * 100}%`, top: `${ry * 100}%` } },
      text,
    );
    labels.append(el);
    setTimeout(() => el.remove(), ms);
  };
  const tankAt = (pid: string) => field.tanks.find((x) => x.look.pid === pid);

  const onVolley = (e: VolleyEvent, late: boolean) => {
    if (e.e === 'hit' || e.e === 'die') drawRoster();
    if (late) return;
    if (e.e === 'boom') {
      const now = performance.now();
      if (now - boomAt > 60) {
        boomAt = now;
        if (e.dirt) audio.knock();
        else {
          audio.noise({
            t: 0,
            dur: e.r > 40 ? 1.1 : 0.45,
            vol: e.r > 40 ? 0.32 : 0.22,
            hp: 50,
            lp: e.r > 40 ? 700 : 1100,
          });
          audio.knock();
        }
      }
    } else if (e.e === 'hit') {
      const tk = tankAt(e.pid);
      if (tk) {
        label(tk.x, tk.dy - 50, `-${e.dmg}`, 'dmg');
        if (e.direct && e.by !== e.pid)
          label(tk.x, tk.dy - 64, t('tanks.board.direct'), 'direct', 1800);
      }
    } else if (e.e === 'die') {
      const tk = tankAt(e.pid);
      if (tk) label(tk.x, tk.dy - 20, '💀', 'skull', 2200);
      audio.sad();
    } else if (e.e === 'crate') {
      const tk = tankAt(e.pid);
      if (tk)
        label(
          tk.x,
          tk.dy - 64,
          h('span', api.emojiImg(WEAPON_ICON[e.gift], 22), ` ${t(`tanks.weapon.${e.gift}`)}`),
          'gift',
          2200,
        );
      audio.coin();
    } else if (e.e === 'bounce') audio.blip();
    else if (e.e === 'split') audio.pop();
  };

  const field = new Battlefield(stage, {
    theme: d.theme,
    surf: d.surf,
    tanks: d.tanks,
    looks,
    crates: d.crates,
    now: () => api.serverNow(),
    events: { onVolley, onLaunch: () => audio.whoosh() },
  });
  stage.prepend(field.canvas);

  const teamOf = (pid: string): TeamInfo | undefined =>
    cur.teams.find((tm) => tm.members.includes(pid));

  /** the crews: face, name, health, ready / destroyed, points */
  const drawRoster = () => {
    clear(roster).append(
      ...cur.tanks.map((tk, i) => {
        const p = api.player(tk.pid);
        const s = field.tanks[i];
        const hp = s ? Math.max(0, s.hp) : tk.hp;
        const alive = s ? s.alive : tk.alive;
        const ready = s ? s.ready : tk.ready;
        const tm = teamOf(tk.pid);
        return h(
          `div.tk-pl${alive ? '' : '.dead'}${ready && cur.phase === 'aim' && alive ? '.ready' : ''}${cur.winners.includes(tk.pid) ? '.won' : ''}`,
          { style: { '--c': p.color, '--tc': tm?.color || 'transparent' } },
          faceEl(p, 30),
          h(
            'div.tk-pmid',
            h('div.tk-pname', p.name),
            h(
              'div.tk-hp',
              h(`div.tk-hp-fill.${hp > 50 ? 'ok' : hp > 25 ? 'mid' : 'low'}`, {
                style: { width: `${(hp / MAX_HP) * 100}%` },
              }),
            ),
          ),
          h(
            'div.tk-pright',
            h('div.tk-pscore', String(cur.scores[tk.pid] || 0)),
            h('div.tk-pstate', !alive ? '💀' : ready && cur.phase === 'aim' ? '✔' : ''),
          ),
        );
      }),
    );
  };

  /** names under the tanks follow them */
  const nameEls = new Map<string, HTMLElement>();
  for (const tk of d.tanks) {
    const el = h(
      'div.tk-name',
      { style: { '--c': api.player(tk.pid).color } },
      api.player(tk.pid).name,
    );
    names.append(el);
    nameEls.set(tk.pid, el);
  }
  let nameRaf = 0;
  const moveNames = () => {
    for (const s of field.tanks) {
      const el = nameEls.get(s.look.pid);
      if (!el) continue;
      const [rx, ry] = field.rel(s.x, s.dy + 3);
      el.style.left = `${rx * 100}%`;
      el.style.top = `${ry * 100}%`;
      el.classList.toggle('dead', !s.alive);
    }
    nameRaf = requestAnimationFrame(moveNames);
  };
  moveNames();

  let calloutTimer: ReturnType<typeof setTimeout> | null = null;
  const shout = (text: string, cls = '', ms = 1400) => {
    callout.textContent = text;
    callout.className = `tk-callout ${cls}`;
    if (calloutTimer) clearTimeout(calloutTimer);
    calloutTimer = setTimeout(() => callout.classList.add('hidden'), ms);
  };

  let lastPhase = '';
  let lastTurn = 0;
  let lastSurf = d.surf;
  const draw = (x: V<'play'>) => {
    const prevPhase = lastPhase;
    cur = x;
    roundChip.textContent = t('tanks.board.round', { n: x.round, total: x.rounds });
    turnChip.textContent = t('tanks.board.turn', { n: x.turn, total: x.maxTurns });
    turnChip.classList.toggle('last', x.turn === x.maxTurns);
    clear(windBox).append(windEl(api, x.wind));
    if (x.surf !== lastSurf) {
      lastSurf = x.surf;
      field.setSurf(x.surf);
    }
    if (x.phase === 'fire' && x.volley) {
      bar.set(null);
      const fresh = field.volley?.id !== x.volley.id;
      // a new volley starts from the tanks before it; the same one again (reconnect, after a
      // pause) just goes on from where the replay is
      if (fresh) {
        field.setTanks(x.tanks);
        field.setCrates(x.crates, false);
      }
      field.play(x.volley, x.fireAt);
      if (fresh) {
        shout(t('tanks.board.fire'), 'fire', 1200);
        audio.setIntensity(0.7);
      }
    } else {
      field.volley = null;
      // a turn begins: positions and health from the server (the volley is over)
      field.setTanks(x.tanks, prevPhase !== 'aim' || x.turn !== lastTurn);
      field.setCrates(x.crates);
      bar.set(x.phase === 'aim' ? x.endsAt : null);
      if (x.phase === 'aim' && (prevPhase !== 'aim' || x.turn !== lastTurn)) {
        audio.ding();
        audio.setIntensity(0.25 + 0.5 * (x.turn / x.maxTurns));
        shout(
          x.turn === x.maxTurns ? t('tanks.board.lastTurn') : t('tanks.board.aim'),
          'aim',
          1400,
        );
      }
    }
    if (x.phase === 'over') {
      const tm = x.winners.length > 1 ? teamOf(x.winners[0]) : undefined;
      const title = !x.winners.length
        ? t('tanks.board.nobody')
        : tm && x.winners.every((p) => teamOf(p)?.id === tm.id)
          ? t('tanks.board.teamWins', { name: tm.name })
          : x.winners.length > 1
            ? t('tanks.board.draw')
            : t('tanks.board.wins', { name: api.player(x.winners[0]).name });
      clear(banner).append(
        h(
          'div.tk-banner-faces',
          x.winners.map((p) => faceEl(api.player(p), 64)),
        ),
        h('div.tk-banner-title', title),
      );
      banner.classList.remove('hidden');
      if (prevPhase !== 'over') audio.fanfare();
    } else banner.classList.add('hidden');
    lastPhase = x.phase;
    lastTurn = x.turn;
    drawRoster();
    clear(watching).append(
      ...(x.watching.length
        ? [
            h('span.muted', `${t('tanks.board.watching')}: `),
            ...x.watching.map((pid) => faceEl(api.player(pid), 20)),
          ]
        : []),
    );
  };
  draw(d);

  const clockLoop = setInterval(() => {
    const left = Math.max(0, cur.endsAt - api.serverNow());
    clock.textContent = cur.phase === 'aim' ? `⏱ ${Math.ceil(left / 1000)}` : '⏱ –';
    clock.classList.toggle('hot', cur.phase === 'aim' && left < 5000);
  }, 200);

  return {
    update: draw,
    onEvent(e: TanksHostEvent) {
      if (e.e === 'aim') {
        field.aim(e.t);
        drawRoster();
      } else if (e.e === 'ready') {
        audio.click();
        const s = tankAt(e.pid);
        if (s) {
          s.ready = true;
          label(s.x, s.dy - 50, '✔', 'ready', 1000);
        }
        drawRoster();
      }
    },
    // emotes pop up over the tank instead of flying through the screen
    onEmote(pid: string, emote: Emote) {
      const s = tankAt(pid);
      if (!s) return false;
      label(s.x, s.dy - 58, emoteImg(emote, 48), 'emote', 2600);
      return true;
    },
    destroy() {
      field.destroy();
      bar.stop();
      clearInterval(clockLoop);
      cancelAnimationFrame(nameRaf);
      if (calloutTimer) clearTimeout(calloutTimer);
    },
  };
}

// ------------------------------------------------------------------ between the rounds

function breakScreen(root: HTMLElement, d: V<'break'>, api: Api) {
  const { t, faceEl, audio } = api;
  audio.setIntensity(0.2);
  const bar = timerBar();
  bar.set(d.endsAt);
  const table = h(
    'div.panel.tk-results',
    d.results.map((r) => {
      const p = api.player(r.pid);
      return h(
        `div.tk-res${r.place === 1 ? '.first' : ''}`,
        { style: { '--c': p.color } },
        h('span.tk-res-place', r.place === 1 ? '🏆' : t('tanks.break.place', { n: r.place })),
        faceEl(p, 30),
        h('span.tk-res-name', p.name),
        h('span.tk-res-stat', t('tanks.break.dmg', { n: r.dmg })),
        h('span.tk-res-stat', r.kills ? t('tanks.break.kills', { n: r.kills }) : ''),
        h('span.tk-res-pts', `+${r.pts}`),
      );
    }),
  );
  const totals = Object.entries(d.totals).sort((a, b) => b[1] - a[1]);
  const board = h(
    'div.panel.tk-totals',
    d.teams.length
      ? d.teams.map((tm) =>
          h(
            'div.tk-tot.team',
            { style: { '--c': tm.color } },
            h('span.tk-tot-name', tm.name),
            h('span.tk-tot-pts', String(tm.score)),
          ),
        )
      : totals.map(([pid, n], i) =>
          h(
            'div.tk-tot',
            h('span.tk-tot-rank', `${i + 1}.`),
            faceEl(api.player(pid), 24),
            h('span.tk-tot-name', api.player(pid).name),
            h('span.tk-tot-pts', String(n)),
          ),
        ),
  );
  root.append(
    h(
      'div.tk-break',
      h('h2.tk-break-title', t('tanks.break.title', { n: d.round })),
      h('div.tk-break-body', table, board),
      h('div.tk-next', d.next === 'end' ? t('tanks.break.end') : t('tanks.break.next')),
      bar.el,
    ),
  );
  audio.chips(3);
  return { destroy: () => bar.stop() };
}
