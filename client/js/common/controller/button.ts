/**
 * `<pp-button>` – a big action button for game pads (custom element around a native `<button>`).
 *
 * It fires `press` on pointer down (no click delay – a camera shutter must feel instant), and on
 * Enter/Space through the native button. `held` is true while a finger is on it. A cooldown shows
 * as its outline filling up again (`cooldown(ms)`); presses during the cooldown fire `denied`.
 * While held, moving the finger fires `drag` ({ detail: { dx, dy } }, CSS px) – the button doubles
 * as a small touchpad (aiming with the shutter held).
 *
 * It looks like a round .btn, only with finer pixels: a flat face, its side and the outline (the
 * shape is in pixel.css, `held` presses it down).
 * Content: the slotted children (an icon). Styling: `--pp-btn-bg` (the face, one flat colour of the
 * theme), `--side`, `--pp-btn-ring` (the cooldown), `--pp-btn-size`.
 */

const CSS = `
:host { display: inline-block; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
button { position: relative; width: var(--btn-size); height: calc(var(--btn-size) + var(--btn-depth)); padding: 0; cursor: pointer;
  border: 0; border-top: var(--btn-down) solid transparent; border-bottom: calc(var(--btn-depth) - var(--btn-down)) solid transparent;
  display: flex; align-items: center; justify-content: center; color: inherit; font: inherit; touch-action: none;
  background: var(--pp-btn-bg); background-clip: padding-box; clip-path: var(--btn-shape); outline: 0; transition: filter .2s; }
button::before, .ring { content: ''; position: absolute; inset: calc(var(--btn-down) * -1) 0 calc(var(--btn-down) - var(--btn-depth)); pointer-events: none; }
button::before { z-index: -1; background: linear-gradient(var(--side), var(--side)), var(--pp-btn-bg); clip-path: var(--btn-side); }
.ring { background: var(--line); box-shadow: 0 0 0 2px var(--line); clip-path: var(--btn-ring); }
button:focus-visible .ring { background: #fff; box-shadow: 0 0 0 2px #fff; }
:host([cooling]) button { filter: saturate(.35) brightness(.75); }
:host([cooling]) .ring { background: conic-gradient(var(--pp-btn-ring, var(--yellow)) calc(var(--charge, 1) * 360deg), var(--line) 0); }
.label { pointer-events: none; display: flex; align-items: center; justify-content: center; }
`;

export class PpButton extends HTMLElement {
  #btn: HTMLButtonElement;
  #ring: HTMLDivElement;
  #pointer: number | null = null;
  #last = { x: 0, y: 0 };
  #coolUntil = 0;
  #coolMs = 1;
  #raf = 0;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open', delegatesFocus: true });
    const style = document.createElement('style');
    style.textContent = CSS;
    this.#btn = document.createElement('button');
    this.#btn.type = 'button';
    this.#btn.setAttribute('part', 'button');
    this.#ring = document.createElement('div');
    this.#ring.className = 'ring';
    const label = document.createElement('span');
    label.className = 'label';
    label.append(document.createElement('slot'));
    this.#btn.append(this.#ring, label);
    root.append(style, this.#btn);
  }

  get held(): boolean {
    return this.hasAttribute('held');
  }

  /** No cooldown running. */
  get ready(): boolean {
    return performance.now() >= this.#coolUntil;
  }

  connectedCallback() {
    this.#btn.setAttribute('aria-label', this.getAttribute('label') || '');
    this.#btn.addEventListener('pointerdown', this.#down);
    this.#btn.addEventListener('pointerup', this.#up);
    this.#btn.addEventListener('pointermove', this.#move);
    this.#btn.addEventListener('pointercancel', this.#up);
    this.#btn.addEventListener('lostpointercapture', this.#up);
    this.#btn.addEventListener('click', this.#click);
    this.#btn.addEventListener('contextmenu', this.#noMenu);
  }

  disconnectedCallback() {
    cancelAnimationFrame(this.#raf);
    this.#btn.removeEventListener('pointerdown', this.#down);
    this.#btn.removeEventListener('pointerup', this.#up);
    this.#btn.removeEventListener('pointermove', this.#move);
    this.#btn.removeEventListener('pointercancel', this.#up);
    this.#btn.removeEventListener('lostpointercapture', this.#up);
    this.#btn.removeEventListener('click', this.#click);
    this.#btn.removeEventListener('contextmenu', this.#noMenu);
  }

  /** Presses the button from code (keyboard shortcut of the pad). */
  press() {
    if (this.hasAttribute('disabled')) return;
    if (!this.ready) {
      this.dispatchEvent(new CustomEvent('denied', { bubbles: true }));
      return;
    }
    this.dispatchEvent(new CustomEvent('press', { bubbles: true }));
  }

  /** Starts a cooldown of `ms` (from now): the ring fills up again, `ready` turns true at the end. */
  cooldown(ms: number) {
    this.#coolMs = Math.max(1, ms);
    this.#coolUntil = performance.now() + ms;
    this.toggleAttribute('cooling', ms > 0);
    cancelAnimationFrame(this.#raf);
    const loop = () => {
      const left = this.#coolUntil - performance.now();
      this.style.setProperty('--charge', String(Math.max(0, Math.min(1, 1 - left / this.#coolMs))));
      if (left > 0) this.#raf = requestAnimationFrame(loop);
      else {
        this.removeAttribute('cooling');
        this.dispatchEvent(new CustomEvent('ready', { bubbles: true }));
      }
    };
    loop();
  }

  #move = (e: PointerEvent) => {
    if (e.pointerId !== this.#pointer) return;
    const dx = e.clientX - this.#last.x;
    const dy = e.clientY - this.#last.y;
    this.#last = { x: e.clientX, y: e.clientY };
    if (dx || dy)
      this.dispatchEvent(new CustomEvent('drag', { detail: { dx, dy }, bubbles: true }));
  };

  #down = (e: PointerEvent) => {
    e.preventDefault();
    if (this.#pointer !== null) return;
    this.#pointer = e.pointerId;
    this.#last = { x: e.clientX, y: e.clientY };
    try {
      this.#btn.setPointerCapture(e.pointerId);
    } catch {
      // synthetic events
    }
    this.setAttribute('held', '');
    this.dispatchEvent(new CustomEvent('hold', { detail: true, bubbles: true }));
    this.press();
  };

  #up = (e: PointerEvent) => {
    if (e.pointerId !== this.#pointer) return;
    this.#pointer = null;
    this.removeAttribute('held');
    this.dispatchEvent(new CustomEvent('hold', { detail: false, bubbles: true }));
  };

  /** Enter/Space on the focused native button (pointer presses were handled on pointerdown). */
  #click = (e: MouseEvent) => {
    if (e.detail === 0) this.press();
  };

  #noMenu = (e: Event) => e.preventDefault();
}
