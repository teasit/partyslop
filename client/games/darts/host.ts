import { h, clear, append } from '/js/common/dom.js';
import { useCss, screenRouter, hostIntro, timerBar } from '/js/common/ui.js';
import { DartsStage } from './scene.js';
import {
  hitLabel,
  startScore,
  type DartThrow,
  type DartsHostEvent,
  type DartsHostView,
  type DartsRow,
  type DartsTypes,
} from '/shared/games/darts.js';
import type { HostApi } from '/js/common/api.js';

type Api = HostApi<DartsTypes>;
type View = DartsHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

useCss('/games/darts/darts.css');

/** TV of Darts: a PixiJS arena with the board and the crowd, a scoreboard at the side. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, DartsHostEvent>(
    root,
    api,
    { intro, board },
    { cls: 'darts', reactions: false },
  );
}

function intro(root: HTMLElement, d: V<'intro'>, api: Api) {
  const { t, faceEl } = api;
  const rules = [
    t('darts.intro.rule1'),
    t('darts.intro.rule2'),
    t('darts.intro.rule3'),
    d.mode === 'score'
      ? t('darts.intro.rule4score', { n: d.rounds })
      : t('darts.intro.rule4x01', { n: startScore(d.mode) }),
    t('darts.intro.rule5'),
  ];
  if (d.doubleOut && d.mode !== 'score') rules.push(t('darts.intro.doubleOut'));
  const r = hostIntro(root, api, {
    game: 'darts',
    endsAt: d.endsAt,
    rules,
    info: t('darts.intro.info', { mode: t(`darts.mode.${d.mode}`), n: d.rounds }),
  });
  root.querySelector('.g-intro .rules')?.after(
    h(
      'div.dt-order',
      h('span.muted', t('darts.intro.order')),
      d.order.map((pid, i) =>
        h(
          'span.chip.slide-up',
          { style: { animationDelay: `${0.3 + i * 0.15}s` } },
          `${i + 1}.`,
          faceEl(api.player(pid), 28),
          api.player(pid).name,
        ),
      ),
    ),
  );
  return r;
}

/** The effect's text on the TV (some carry a number). */
export function effectLabel(api: Api, d: DartThrow): string {
  if (!d.effect) return '';
  const n = d.effect === 'ton' ? d.turnScore : d.hit.n;
  return api.t(`darts.effect.${d.effect}`, { n });
}

/** The scoreboard at the side: everybody's score, average and the last turns. */
function scoreboard(api: Api, x: V<'board'>): HTMLElement {
  const { t, faceEl } = api;
  const x01 = x.mode !== 'score';
  const up = x.turn?.pid ?? (x.phase === 'turnEnd' ? x.last?.pid : null);
  const best = x01
    ? Math.min(...x.rows.map((r) => r.score))
    : Math.max(...x.rows.map((r) => r.score));
  return h(
    'div.dt-board',
    h(
      'div.dt-board-head',
      h(
        'span',
        x.phase === 'done'
          ? t('darts.board.done')
          : t('darts.board.round', { n: x.round + 1, total: x.rounds }),
      ),
      h('span.muted', x01 ? t('darts.board.rest') : t('darts.board.points')),
    ),
    x.rows.map((r: DartsRow) => {
      const p = api.player(r.pid);
      return h(
        `div.dt-row${r.pid === up ? '.up' : ''}${x.phase === 'done' && r.score === best ? '.best' : ''}${r.out !== null ? '.out' : ''}`,
        { style: { '--pc': p.color } },
        faceEl(p, 22),
        h(
          'div.dt-who',
          h('b', p.name),
          h(
            'small',
            `${t('darts.board.avg')} ${api.fmt(r.avg)}`,
            r.turns.length ? ` · ${r.turns.slice(-3).join(' · ')}` : '',
          ),
        ),
        h('div.dt-num', r.out !== null ? t('darts.board.out', { n: r.out }) : String(r.score)),
      );
    }),
  );
}

function board(root: HTMLElement, d: V<'board'>, api: Api) {
  const { t, audio, faceEl } = api;
  audio.playMusic('thinking');
  audio.setIntensity(0.2);
  const box = h('div.dt-stage');
  const side = h('div.dt-side');
  const bar = timerBar({
    onSecond: (s) => {
      if (s <= 5 && s > 0) audio.tick(s <= 3);
    },
  });
  const statusInfo = h('div.dt-sinfo');
  const status = h('div.dt-sbar', statusInfo, bar.el);
  const banner = h('div.dt-banner');
  box.append(h('div.dt-col', status, side), banner);
  root.append(box);
  const stage = new DartsStage(box, () => api.serverNow());

  let cur = d;
  let lastId = d.last?.id ?? 0;
  let turnKey = '';
  let dartKey = 0;
  let calledTurn = '';
  let calledEnd = d.phase === 'turnEnd' ? (d.last?.id ?? 0) : 0;
  const backOf = (pid: string) =>
    api
      .avatarEl(api.player(pid), { scale: 1, react: false, facing: 'back' })
      .querySelector('canvas')!;
  const poseOf = (pid: string, pose: DartThrow['pose']) =>
    api.avatarEl(api.player(pid), { pose, scale: 1, react: false }).querySelector('canvas');

  const drawSide = (x: V<'board'>) => {
    clear(side).append(scoreboard(api, x));
    if (x.phase === 'done' && x.mode !== 'score' && x.rows.every((r) => r.out === null))
      side.append(h('div.dt-note', t('darts.board.nobody')));
  };

  const drawStatus = (x: V<'board'>) => {
    const tn = x.turn;
    const endedTurn = x.phase === 'turnEnd' && x.last ? x.last : null;
    const pid = tn?.pid ?? endedTurn?.pid ?? null;
    status.classList.toggle('hidden', !pid || x.phase === 'done');
    if (!pid) {
      bar.set(null);
      return;
    }
    const p = api.player(pid);
    const hits: DartThrow[] = tn ? tn.hits : x.board.filter((b) => b.pid === pid);
    const bust = hits.some((h) => h.bust);
    const total = bust ? 0 : hits.reduce((a, h) => a + h.hit.pts, 0);
    const slots = [0, 1, 2].map((i) => {
      const dt = hits[i];
      const label = dt ? hitLabel(dt.hit) || '0' : '';
      const now = tn && tn.dart === i && x.phase === 'aim';
      return h(
        `span.dt-slot${dt ? (dt.hit.m === 3 ? '.t' : dt.hit.m === 2 ? '.d' : '') : ''}${now ? '.now' : ''}`,
        label || (now ? '🎯' : ''),
      );
    });
    append(clear(statusInfo), [
      faceEl(p, 30),
      h(
        'div.dt-sname',
        h('b', t('darts.board.up', { name: p.name })),
        h(
          'div.muted',
          tn
            ? `${t('darts.board.round', { n: tn.round + 1, total: x.rounds })} · ${t('darts.board.dart', { n: Math.min(3, tn.dart + 1) })}`
            : '',
        ),
      ),
      h('div.dt-slots', slots),
      h(`div.dt-total${bust ? '.bust' : ''}`, bust ? t('darts.effect.bust') : String(total)),
      tn && x.mode !== 'score'
        ? h(
            `div.dt-route${tn.route ? '' : '.none'}`,
            tn.route ? t('darts.board.route', { route: tn.route.join(' ') }) : '',
          )
        : null,
    ]);
    bar.set(tn && x.phase === 'aim' ? tn.endsAt : null);
  };

  /** The caller: the turn's score, "bust", "game shot", "you require …". */
  const call = (text: string) => {
    if (!cur.caller || typeof speechSynthesis === 'undefined') return;
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = t('_locale');
      u.rate = 0.92;
      u.pitch = 0.75;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch {
      // no speech on this TV
    }
  };

  const showBanner = (text: string, cls = '') => {
    banner.className = `dt-banner show ${cls}`;
    banner.textContent = text;
    setTimeout(() => banner.classList.remove('show'), 2200);
  };

  function draw(x: V<'board'>) {
    cur = x;
    drawSide(x);
    drawStatus(x);
    stage.ready.then(() => {
      if (x.turn) {
        const tn = x.turn;
        const key = `${tn.pid}/${tn.round}`;
        if (key !== turnKey) {
          turnKey = key;
          stage.setThrower(backOf(tn.pid));
          stage.setCrowd(
            x.order
              .filter((pid) => pid !== tn.pid)
              .map((pid) => ({ canvas: backOf(pid), color: api.player(pid).color })),
          );
        }
      }
      const fresh = x.last && x.last.id !== lastId;
      if (x.last && fresh) {
        lastId = x.last.id;
        const dt = x.last;
        if (x.phase === 'fly') {
          stage.throwDart(dt, api.player(dt.pid).color, {
            pop: hitLabel(dt.hit) || '0',
            label: effectLabel(api, dt),
            front: dt.effect ? poseOf(dt.pid, dt.pose) : null,
            onLand: () => {
              if (dt.out) call(t('darts.call.checkout'));
              else if (dt.bust) call(t('darts.call.bust'));
            },
          });
        }
      }
      if (!fresh) stage.syncBoard(x.board, (pid) => api.player(pid).color);
      if (x.turn && x.phase === 'aim' && x.turn.startedAt !== dartKey) {
        dartKey = x.turn.startedAt;
        stage.faceBoard();
        stage.setAim({
          pid: x.turn.pid,
          color: api.player(x.turn.pid).color,
          aim: x.turn.aim,
          startedAt: x.turn.startedAt,
          grip: x.turn.steady ? 'steady' : 'idle',
        });
        // "Ada, you require 40"
        const tn = x.turn;
        const k = `${tn.pid}/${tn.round}`;
        if (tn.dart === 0 && k !== calledTurn && x.mode !== 'score' && tn.route) {
          calledTurn = k;
          setTimeout(
            () =>
              call(t('darts.call.require', { name: api.player(tn.pid).name, n: tn.startScore })),
            600,
          );
        }
      }
      if (x.phase !== 'aim') stage.setAim(null);
    });
    if (x.phase === 'turnEnd' && x.last && x.last.id !== calledEnd) {
      calledEnd = x.last.id;
      const hits = x.board.filter((b) => b.pid === x.last!.pid);
      if (!hits.some((h) => h.bust || h.out)) {
        const total = hits.reduce((a, h) => a + h.hit.pts, 0);
        call(
          total === 180
            ? t('darts.call.oneEighty')
            : total
              ? t('darts.call.total', { n: total })
              : t('darts.call.zero'),
        );
        showBanner(String(total), total >= 100 ? 'ton' : '');
      }
    }
    if (x.phase === 'done') audio.setIntensity(0);
  }
  draw(d);

  return {
    update: draw,
    onEvent(e: DartsHostEvent) {
      if (cur.turn?.pid !== e.pid) return;
      if (e.e === 'aim') stage.moveAim(e.x, e.y);
      else stage.setGrip(e.state === 'cancel' ? 'idle' : e.state);
    },
    destroy() {
      bar.stop();
      stage.destroy();
      if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
    },
  };
}
