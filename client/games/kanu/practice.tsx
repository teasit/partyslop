/** Phone of the training mode: paddle as shown (recorded), then keep the recording or delete it. */
import { h } from '/js/common/dom.js';
import type { PlayerApi } from '/js/common/api.js';
import type { ScreenProps } from '/js/ui/screen.js';
import type { KanuPlayerView, KanuTypes } from '/shared/games/kanu.js';
import { paddleControls, withButtons } from './controls.js';
import { movement } from './movement.js';
import { MotionRecorder, savedCalibration } from './paddle.js';

type Api = PlayerApi<KanuTypes>;
type V<S extends KanuPlayerView['screen']> = Extract<KanuPlayerView, { screen: S }>;

/** A test: the animation and a countdown, then paddling until the time is up. */
export function paddleTest(root: HTMLElement, d: V<'test'>, api: Api) {
  const { t } = api;
  const rec = new MotionRecorder(
    {
      buttons: withButtons() || !savedCalibration(),
      cal: savedCalibration(),
      clock: api.serverNow(),
    },
    (piece) => api.send({ a: 'rec', run: d.run, ...piece }),
  );
  const paddle = paddleControls(api, {
    active: () => api.serverNow() >= d.goAt && api.serverNow() <= d.endsAt,
    onStroke: (side, btn) =>
      rec.mark(btn ? (side < 0 ? 'btnL' : 'btnR') : side < 0 ? 'strokeL' : 'strokeR'),
    onRecal: () => rec.mark('recal', savedCalibration() ?? undefined),
  });
  const big = h('div.kn-big');
  root.append(
    h(
      'div.kn-p.kn-race',
      { style: { '--team': d.team.color } },
      h('div.muted', t('kanu.training.test', { n: d.n, total: d.total })),
      movement(d.test),
      h('div.kn-do', t(`kanu.training.do.${d.test}`)),
      big,
      paddle.el,
    ),
  );
  let went = false;
  let raf = 0;
  const loop = () => {
    const now = api.serverNow();
    const wait = d.goAt - now;
    if (wait <= 0 && !went) {
      went = true;
      rec.mark('go');
      api.vibrate(80);
    }
    const left = Math.max(0, Math.ceil((d.endsAt - now) / 1000));
    big.textContent = String(wait > 0 ? Math.ceil(wait / 1000) : left);
    big.className = `kn-big ${wait > 0 ? 'count' : 'go'}`;
    raf = requestAnimationFrame(loop);
  };
  loop();
  return {
    destroy() {
      cancelAnimationFrame(raf);
      rec.end();
      paddle.destroy();
    },
  };
}

/** What was measured: keep it or delete it (then the same test again). */
export function Review({ data: d, api }: ScreenProps<V<'review'>, Api>) {
  const { t } = api;
  const busy = d.state === 'saving';
  return (
    <div class="kn-p p-center kn-review">
      <div class="muted">{t('kanu.training.test', { n: d.n, total: d.total })}</div>
      <div class="qp-big">{t('kanu.training.reviewTitle')}</div>
      <p>
        {t('kanu.training.asked')} <b>{t(`kanu.training.do.${d.test}`)}</b>
      </p>
      <div class="kn-review-strokes">
        <div class="panel">
          <b>{d.left}</b> {t('kanu.player.left')}
        </div>
        <div class="panel">
          <b>{d.right}</b> {t('kanu.player.right')}
        </div>
      </div>
      <p class="muted">{t('kanu.training.reviewHint')}</p>
      {d.state === 'failed' && <div class="warn">{t('kanu.training.failed')}</div>}
      <div class="kn-review-btns">
        <button class="btn red" disabled={busy} onClick={() => api.send({ a: 'drop', run: d.run })}>
          {t('kanu.training.drop')}
        </button>
        <button
          class="btn yellow"
          disabled={busy || d.state === 'waiting'}
          onClick={() => api.send({ a: 'keep', run: d.run })}
        >
          {t('kanu.training.keep')}
        </button>
      </div>
    </div>
  );
}

/** A round is through. */
export function Trained({ data: d, api }: ScreenProps<V<'trained'>, Api>) {
  const { t } = api;
  return (
    <div class="kn-p p-center kn-review">
      <div class="qp-big">{t('kanu.training.roundDone')}</div>
      <p>{t('kanu.training.saved', { n: d.saved })}</p>
      <button class="btn yellow big" onClick={() => api.send({ a: 'more' })}>
        {t('kanu.training.more')}
      </button>
      <button class="btn ghost big" onClick={() => api.send({ a: 'done' })}>
        {t('kanu.training.end')}
      </button>
    </div>
  );
}
