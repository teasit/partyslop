import { h } from '/js/common/dom.js';
import { PinMap, type PinMapOptions } from '/js/common/pinmap.js';
import { t } from '/js/common/i18n.js';
import { personSprite, SPRITE_W, SPRITE_H, type Look } from '/shared/wimmel/people.js';
import type { FBox, Hint, SceneInfo } from '/shared/games/wimmel.js';

/** The wanted person as a crisp pixel canvas, `scale` CSS pixels per art pixel. */
export function spriteEl(look: Look, scale: number): HTMLCanvasElement {
  const c = h('canvas.wm-sprite', { width: SPRITE_W, height: SPRITE_H });
  // scale 0: sized by CSS (height in vh on the TV, the width follows)
  if (scale) {
    c.style.width = `${SPRITE_W * scale}px`;
    c.style.height = `${SPRITE_H * scale}px`;
  }
  const s = personSprite(look, 'stand');
  // the shadow row stays out: on the poster the person floats
  for (let x = 0; x < SPRITE_W; x++) s.data[((SPRITE_H - 1) * SPRITE_W + x) * 4 + 3] = 0;
  c.getContext('2d')!.putImageData(
    new ImageData(new Uint8ClampedArray(s.data), SPRITE_W, SPRITE_H),
    0,
    0,
  );
  return c;
}

/** What to look for, one line each (no grammar: "Cap (red)" works in every language). */
export function describe(look: Look): string[] {
  const col = (c: string) => t(`wimmel.color.${c}`);
  const lines: string[] = [];
  if (look.hat !== 'none')
    lines.push(t('wimmel.look.hat', { hat: t(`wimmel.hat.${look.hat}`), color: col(look.hatC) }));
  lines.push(
    look.stripe
      ? t('wimmel.look.striped', { color: col(look.shirt), stripe: col(look.stripe) })
      : t('wimmel.look.shirt', { color: col(look.shirt) }),
  );
  lines.push(
    t('wimmel.look.bottom', { what: t(`wimmel.bottom.${look.bottom}`), color: col(look.bottomC) }),
  );
  if (look.glasses) lines.push(t('wimmel.look.glasses'));
  if (look.scarf) lines.push(t('wimmel.look.scarf', { color: col(look.scarf) }));
  if (look.hairStyle === 'bald' && look.hat !== 'none') return lines; // nothing to see under the hat
  lines.push(
    look.hairStyle === 'bald'
      ? t('wimmel.look.bald')
      : t('wimmel.look.hair', {
          color: col(look.hair),
          style: t(`wimmel.style.${look.hairStyle}`),
        }),
  );
  return lines;
}

/**
 * The picture of a round: a PinMap (up to 14× zoom, on phones it starts as high as the screen)
 * with a hint circle and a spotlight on it.
 */
export class SceneView extends PinMap {
  private scene: SceneInfo;
  private hint: Hint | null = null;
  private spot: FBox | null = null;

  constructor(scene: SceneInfo, o: Pick<PinMapOptions, 'interactive' | 'onPin'> = {}) {
    super({ ...scene, cls: 'wm-scene', maxZoom: 14, startHigh: true, ...o });
    this.scene = scene;
  }

  setHint(hint: Hint | null) {
    if (JSON.stringify(hint) === JSON.stringify(this.hint)) return;
    this.hint = hint;
    this.drawOverlay();
  }

  /** dims the picture except a circle around the box (the reveal) */
  spotlight(box: FBox | null) {
    this.spot = box;
    this.drawOverlay();
  }

  /** the dimming overlay with a hole (hint circle or spotlight) */
  private drawOverlay() {
    const { hint, spot, over } = this;
    const { width: w, height: hh } = this.scene;
    over.replaceChildren();
    const circle = hint
      ? { x: hint.x * w, y: hint.y * hh, r: hint.r * w, cls: 'wm-hint' }
      : spot && {
          x: (spot.x + spot.w / 2) * w,
          y: (spot.y + spot.h / 2) * hh,
          r: Math.max(spot.w * w, spot.h * hh) * 1.1,
          cls: 'wm-spot',
        };
    if (!circle) return;
    const { x, y, r, cls } = circle;
    const hole = `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;
    const add = (tag: string, attrs: Record<string, string | number>) => {
      const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
      over.append(e);
    };
    add('path', {
      d: `M0 0H${w}V${hh}H0Z ${hole}`,
      'fill-rule': 'evenodd',
      class: `wm-dim ${cls}`,
    });
    add('circle', { cx: x, cy: y, r, class: `wm-ring ${cls}` });
    if (cls === 'wm-spot') add('circle', { cx: x, cy: y, r, class: `wm-ring ${cls} wm-pulse` });
  }
}
