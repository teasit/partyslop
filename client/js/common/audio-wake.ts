// 🔈 Wakes a stopped AudioContext – for the music engine (audio.ts) and the phones' buzz fallback.

/**
 * Resumes an AudioContext that is not playing – call it from a user gesture (see onGesture).
 *
 * Not only "suspended": Safari on iPhone and iPad sets "interrupted" when something else takes the
 * audio (a call, Discord voice, Siri, the screen locks, another app). Such a context only plays
 * again after resume() – checking for "suspended" alone left the music silent until a reload.
 * A "closed" context can't come back.
 */
export function wakeAudio(ctx: { state: string; resume(): Promise<void> } | null | undefined) {
  if (!ctx || ctx.state === 'running' || ctx.state === 'closed') return;
  // a resume() outside a user gesture is refused: the next tap tries again
  ctx.resume().catch(() => {});
}

/**
 * The events that count as a user gesture for starting sound. On a touch screen only the end of a
 * tap does (pointerup / touchend): Safari on iPhone and iPad refuses a resume() in pointerdown, so a
 * page that listened to pointerdown alone stayed silent there. A mouse counts on pointerdown.
 */
export const GESTURE_EVENTS = ['pointerdown', 'pointerup', 'touchend', 'keydown'] as const;

/** Calls fn on every user gesture that may start sound (see GESTURE_EVENTS); returns the remover. */
export function onGesture(fn: () => void, target: EventTarget = window): () => void {
  const opts = { capture: true, passive: true };
  for (const ev of GESTURE_EVENTS) target.addEventListener(ev, fn, opts);
  return () => {
    for (const ev of GESTURE_EVENTS) target.removeEventListener(ev, fn, opts);
  };
}

/**
 * Safari (iOS 17+) plays Web Audio as "ambient" sound: the silent switch / Silent Mode mutes it
 * entirely, while videos still play. `playback` lets the game's sound through, like a video –
 * call it with true while the sound is on; false gives the phone back to other apps' audio.
 * Other browsers have no navigator.audioSession: nothing happens there.
 */
export function playThroughSilentMode(on: boolean, nav: unknown = globalThis.navigator) {
  const session = (nav as { audioSession?: { type: string } } | undefined)?.audioSession;
  if (!session) return;
  const type = on ? 'playback' : 'auto';
  if (session.type === type) return;
  try {
    session.type = type;
  } catch {
    /* an older Safari with a fixed type */
  }
}
