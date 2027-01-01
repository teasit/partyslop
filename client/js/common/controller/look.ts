/**
 * `<pp-look>` – a drag-to-look zone (custom element with shadow DOM, Pointer Events), the second
 * thumb of a 3D game: dragging over it turns the camera, like the right half of the screen in
 * mobile shooters. It holds no value – every move fires `look` ({ detail: { dx, dy } } in CSS
 * pixels since the last move); the game turns by it (`Controller` collects the deltas, see
 * `takeLook()`). One finger at a time; a mouse drag works too.
 *
 * Content: the slotted children are a faint hint (shown until the first drag; placed at the
 * bottom middle, a game moves it with pp-look::part(hint)).
 * Styling from outside: `--pp-look-trail` (the dot under the finger).
 */
import { drawDisc } from './disc.js';

const CSS = `
:host { display: block; position: relative; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; cursor: grab; }
:host([active]) { cursor: grabbing; }
.dot { position: absolute; transform: translate(-50%, -50%); pointer-events: none; opacity: 0;
  background: var(--pp-look-trail, var(--yellow)); clip-path: var(--pad-ring); transition: opacity .15s; }
:host([active]) .dot { opacity: 1; }
.hint { position: absolute; left: 0; right: 0; bottom: 8px; text-align: center; font: 15px/1.1 var(--body); color: rgba(255, 255, 255, .5);
  pointer-events: none; transition: opacity .4s; text-shadow: 0 1px 2px rgba(0, 0, 0, .6); }
:host([used]) .hint { opacity: 0; }
`;

export interface LookDelta {
  dx: number;
  dy: number;
}

export class PpLook extends HTMLElement {
  #dot: HTMLDivElement;
  #pointer: number | null = null;
  #last = { x: 0, y: 0 };

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    this.#dot = document.createElement('div');
    this.#dot.className = 'dot';
    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.part.add('hint');
    hint.append(document.createElement('slot'));
    root.append(style, this.#dot, hint);
  }

  /** A finger is on the zone. */
  get active(): boolean {
    return this.#pointer !== null;
  }

  connectedCallback() {
    drawDisc(this, this.#dot, 45);
    this.setAttribute('role', 'application');
    this.setAttribute('aria-label', this.getAttribute('label') || 'Look around');
    this.addEventListener('pointerdown', this.#down);
    this.addEventListener('pointermove', this.#move);
    this.addEventListener('pointerup', this.#up);
    this.addEventListener('pointercancel', this.#up);
    this.addEventListener('lostpointercapture', this.#up);
    this.addEventListener('contextmenu', this.#noMenu);
  }

  disconnectedCallback() {
    this.removeEventListener('pointerdown', this.#down);
    this.removeEventListener('pointermove', this.#move);
    this.removeEventListener('pointerup', this.#up);
    this.removeEventListener('pointercancel', this.#up);
    this.removeEventListener('lostpointercapture', this.#up);
    this.removeEventListener('contextmenu', this.#noMenu);
  }

  #dotAt(e: PointerEvent) {
    const r = this.getBoundingClientRect();
    this.#dot.style.left = `${e.clientX - r.left}px`;
    this.#dot.style.top = `${e.clientY - r.top}px`;
  }

  #down = (e: PointerEvent) => {
    if (this.#pointer !== null) return;
    e.preventDefault();
    this.#pointer = e.pointerId;
    try {
      this.setPointerCapture(e.pointerId);
    } catch {
      // synthetic events (tests) have no capture
    }
    this.#last = { x: e.clientX, y: e.clientY };
    this.setAttribute('active', '');
    this.setAttribute('used', '');
    this.#dotAt(e);
  };

  #move = (e: PointerEvent) => {
    if (e.pointerId !== this.#pointer) return;
    e.preventDefault();
    const dx = e.clientX - this.#last.x,
      dy = e.clientY - this.#last.y;
    this.#last = { x: e.clientX, y: e.clientY };
    this.#dotAt(e);
    if (!dx && !dy) return;
    this.dispatchEvent(new CustomEvent<LookDelta>('look', { detail: { dx, dy }, bubbles: true }));
  };

  #up = (e: PointerEvent) => {
    if (e.pointerId !== this.#pointer) return;
    this.#pointer = null;
    this.removeAttribute('active');
  };

  #noMenu = (e: Event) => e.preventDefault();
}
