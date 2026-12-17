import { h } from '/js/common/dom.js';
import { useMemo } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, type ScreenProps } from '/js/ui/screen.js';
import { Dom, PlayerIntro } from '/js/ui/components.js';
import { probeMotion } from '/js/common/motion.js';
import { landscapeOnly } from '/js/common/landscape.js';
import { keepScreenOn } from '/js/common/wakelock.js';
import type { PlayerApi } from '/js/common/api.js';
import type { BoatInfo, KanuPlayerEvent, KanuPlayerView, KanuTypes } from '/shared/games/kanu.js';
import { calibWidget, paddleControls, setButtons, withButtons } from './controls.js';
import { moving, savedCalibration, setCalibration } from './paddle.js';
import { paddleTest, Review, Trained } from './practice.js';
import { paddleHowto } from './howto.js';

type Api = PlayerApi<KanuTypes>;
type View = KanuPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

useCss('/games/kanu/kanu.css');

/** Phone of Kanu-Cup: the calibration, then the phone is a paddle (or two big buttons) – held across, sideways only. */
export function mount(root: HTMLElement, api: Api) {
  probeMotion();
  keepScreenOn();
  // the page may turn in the middle of a stroke: the gate waits (a tap locks it even then: landscape)
  const gateOff = landscapeOnly(root, { busy: moving });
  return screenRouter<View, Api, KanuPlayerEvent>(
    root,
    api,
    {
      intro: screen(Intro),
      calib,
      race,
      result,
      test: paddleTest,
      review: screen(Review),
      trained: screen(Trained),
    },
    { cls: 'kanu-p', landscape: true, onDestroy: gateOff },
  );
}

function teamChip(team: BoatInfo | null, api: Api): HTMLElement | null {
  if (!team) return null;
  return h(
    'div.kn-team',
    { style: { '--team': team.color } },
    h('span.kn-team-name', team.name),
    h(
      'span.kn-team-crew',
      team.crew.map((pid) => api.faceEl(api.player(pid), 22)),
    ),
  );
}

function Intro({ data: d, api }: ScreenProps<V<'intro'>, Api>) {
  const { t } = api;
  const chip = useMemo(() => teamChip(d.team, api), [d.team]);
  const howto = useMemo(() => paddleHowto(d.team?.color), [d.team?.color]);
  return (
    <PlayerIntro
      game="kanu"
      rules={[1, 2, 3].map((n) => t(`kanu.player.rule${n}`))}
      before={chip && <Dom node={chip} />}
      howto={howto}
    />
  );
}

// ------------------------------------------------------------------ calibration

function calib(root: HTMLElement, d: V<'calib'>, api: Api) {
  const { t } = api;
  const body = h('div.kn-calib-wrap');
  root.append(h('div.kn-p', teamChip(d.team, api), body));
  let widget: ReturnType<typeof calibWidget> | null = null;

  const readyPanel = () => {
    widget?.destroy();
    widget = null;
    body.replaceChildren(
      h(
        'div.kn-ready',
        api.emojiImg('✅', 48),
        h('div.qp-big', t('kanu.player.ready')),
        h('p.muted', t(withButtons() ? 'kanu.player.readyButtons' : 'kanu.player.readyMotion')),
        h('p.muted', t('common.watchScreen')),
        h(
          'button.btn.ghost.small',
          {
            onclick: () => {
              api.send({ a: 'recal' });
              setCalibration(null);
              setButtons(false);
              calibrate();
            },
          },
          t('kanu.player.again'),
        ),
      ),
    );
  };
  const calibrate = () => {
    widget?.destroy();
    widget = calibWidget(api, (b) => {
      setButtons(b);
      api.send({ a: 'ready', buttons: b });
      readyPanel();
    });
    body.replaceChildren(widget.el);
  };
  // calibrated before (an earlier race or game): ready right away
  if (savedCalibration() || withButtons()) {
    if (!d.ready) api.send({ a: 'ready', buttons: withButtons() });
    readyPanel();
  } else calibrate();
  return {
    destroy: () => widget?.destroy(),
  };
}

// ------------------------------------------------------------------ the race

function fmtTime(ms: number) {
  const s = ms / 1000;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
}

function race(root: HTMLElement, d: V<'race'>, api: Api) {
  const { t, vibrate } = api;
  let cur = d;
  const place = h('span.chip.kn-place');
  const togo = h('span.chip.kn-togo');
  const speed = h('span.chip.kn-speed');
  const hint = h('div.kn-hint');
  const big = h('div.kn-big');
  const paddle = paddleControls(api, {
    active: () => api.serverNow() >= cur.goAt && cur.finished === null,
  });
  const wrap = h(
    'div.kn-p.kn-race',
    { style: { '--team': d.team?.color || '#ff4057' } },
    h('div.kn-hud', teamChip(d.team, api), h('div.kn-hud-row', place, togo, speed)),
    big,
    hint,
    paddle.el,
  );
  root.append(wrap);

  // the countdown and the finish
  let raf = 0;
  const loop = () => {
    const left = cur.goAt - api.serverNow();
    if (cur.finished !== null) {
      big.textContent = t('kanu.player.through', { time: fmtTime(cur.finished) });
      big.className = 'kn-big done';
    } else if (left > 0) {
      big.textContent = String(Math.ceil(left / 1000));
      big.className = 'kn-big count';
    } else if (left > -1200) {
      big.textContent = t('kanu.player.go');
      big.className = 'kn-big go';
    } else big.className = 'kn-big hidden';
    raf = requestAnimationFrame(loop);
  };
  loop();
  togo.textContent = t('kanu.player.togo', { n: d.length });

  return {
    update(nd: V<'race'>) {
      if (nd.finished !== null && cur.finished === null) vibrate([60, 40, 60, 40, 200]);
      cur = nd;
    },
    onEvent(e: KanuPlayerEvent) {
      if (e.e === 'boat') {
        place.textContent = t('kanu.player.place', { n: e.place });
        togo.textContent = t('kanu.player.togo', { n: e.togo });
        speed.textContent = t('kanu.player.speed', { n: (e.v * 3.6).toFixed(0) });
        if (cur.finished !== null) {
          hint.textContent = '';
          hint.className = 'kn-hint';
          return;
        }
        const gate = e.togo < 35;
        const dir = e.aim > 0.12 ? 'r' : e.aim < -0.12 ? 'l' : '';
        hint.className = `kn-hint ${dir}${gate ? ' gate' : ''}`;
        hint.textContent = t(
          dir === 'r'
            ? 'kanu.player.steerRight'
            : dir === 'l'
              ? 'kanu.player.steerLeft'
              : gate
                ? 'kanu.player.gate'
                : 'kanu.player.straight',
        );
      } else if (e.e === 'bump') {
        vibrate(e.kind === 'boom' ? [120, 60, 120] : 70);
        if (e.kind === 'boom') {
          hint.textContent = t('kanu.player.boom');
          hint.className = 'kn-hint boom';
        }
      }
    },
    destroy() {
      cancelAnimationFrame(raf);
      paddle.destroy();
    },
  };
}

// ------------------------------------------------------------------ result

function result(root: HTMLElement, d: V<'result'>, api: Api) {
  const { t } = api;
  const r = d.result;
  root.append(
    h(
      'div.kn-p.p-center',
      teamChip(d.team, api),
      r
        ? h(
            'div.kn-res',
            h('div.kn-res-place', d.boats > 1 ? `${r.place}.` : r.time !== null ? '🏁' : '⏱'),
            h(
              'div.qp-big',
              r.time !== null
                ? t('kanu.player.through', { time: fmtTime(r.time) })
                : t('kanu.player.short', { n: r.short }),
            ),
            r.pts ? h('div.chip', `+${r.pts}`) : null,
            r.boomHits ? h('p.muted', t('kanu.player.boomHits', { n: r.boomHits })) : null,
          )
        : null,
      h('p.muted', t(d.last ? 'kanu.player.lastRace' : 'kanu.player.nextRace')),
    ),
  );
}
