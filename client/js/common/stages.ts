/**
 * The end of a PixiJS stage. Pools, shapes and batches are shared by all stages on a page: only
 * when the last one ends they may go – a stage that still draws would be left with destroyed
 * shapes (a game's intro shows a map while the 3D stage is already there).
 */
import type { Application } from '/vendor/pixi.mjs';

let live = 0;

/** A stage was made; end it with endStage. */
export function countStage() {
  live++;
}

/** Destroys a stage's application, with everything on it. */
export function endStage(app: Application, { texture = false } = {}) {
  live--;
  app.destroy({ removeView: true, releaseGlobalResources: live <= 0 }, { children: true, texture });
}
