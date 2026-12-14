// 🔈 Wakes a stopped AudioContext (its own file: the phone page uses it without the music engine).

/**
 * Resumes an AudioContext that is not playing – call it from a user gesture.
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
