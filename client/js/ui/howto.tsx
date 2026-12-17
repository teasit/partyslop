/**
 * `<HowTo script={…} />`: plays a how-to animation (/js/common/howto) – a phone in 3D, held and
 * moved the way the game is played – with the caption of the current step below it. It loops
 * while it is shown. The 3D part (PixiJS 3D) is loaded only when one is shown; without WebGL only
 * the captions change.
 *
 * Intros show one with their `howto` prop (HostIntro, PlayerIntro).
 */
import { useEffect, useRef } from 'preact/hooks';
import { poseAt, type Script } from '../common/howto/script.js';
import { t } from '../common/i18n.js';

export function HowTo({ script, class: cls }: { script: Script; class?: string }) {
  const view = useRef<HTMLDivElement>(null);
  const say = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let shown: string | null | undefined;
    const caption = (key: string | null) => {
      if (key === shown) return;
      shown = key;
      const el = say.current!;
      el.textContent = key ? t(key) : '';
      // the new caption pops in
      el.classList.remove('pop');
      void el.offsetWidth;
      el.classList.add('pop');
    };
    const t0 = performance.now();
    const now = () => (performance.now() - t0) / 1000;
    let stop = () => {};
    let gone = false;
    // the captions alone, until the 3D view is there (or when it can't be)
    let raf = 0;
    const words = () => {
      caption(poseAt(script, now()).say);
      raf = requestAnimationFrame(words);
    };
    words();
    void (async () => {
      try {
        const { HowToRig, howtoStage } = await import('../common/howto/rig.js');
        const { Stage3D } = await import('../common/3d/index.js');
        if (gone) return;
        const stage = new Stage3D(howtoStage(view.current!));
        stop = () => stage.destroy();
        await stage.ready;
        if (gone || stage.destroyed) return;
        const rig = new HowToRig(stage, script);
        cancelAnimationFrame(raf);
        const frame = () => {
          const f = poseAt(script, now());
          rig.set(f.pose);
          caption(f.say);
        };
        frame();
        stage.onFrame(frame);
        view.current!.classList.add('on');
      } catch {
        // no WebGL: the captions go on alone
        view.current?.classList.add('off');
      }
    })();
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      stop();
    };
  }, [script]);
  return (
    <div class={cls ? `pp-howto ${cls}` : 'pp-howto'} aria-hidden="true">
      <div class="pp-howto-view" ref={view} />
      <div class="pp-howto-say" ref={say} />
    </div>
  );
}
