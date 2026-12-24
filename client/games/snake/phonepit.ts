/**
 * The pit on a phone: the stage (./scene.ts) needs PixiJS, and most phones only show the pad – so
 * both are loaded when the pit is shown. What happens until then reaches the stage afterwards: the
 * first tick has all the food, the next ones only what changed.
 */
import type { SnakeStage } from './scene.js';

type Scene = typeof import('./scene.js');

export class PhonePit {
  private stage: SnakeStage | null = null;
  private missed: ((s: SnakeStage) => void)[] = [];
  private gone = false;

  constructor(make: (scene: Scene) => SnakeStage) {
    void import('./scene.js').then((scene) => {
      if (this.gone) return;
      this.stage = make(scene);
      for (const f of this.missed.splice(0)) f(this.stage);
    });
  }

  /** Tells the stage something, as soon as it is there. */
  tell(f: (s: SnakeStage) => void) {
    if (this.stage) f(this.stage);
    else this.missed.push(f);
  }

  destroy() {
    this.gone = true;
    this.stage?.destroy();
  }
}
