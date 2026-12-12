/**
 * Countdown text for game clocks: "2:05" for 125 s left. Rounds up, like a kitchen timer: the
 * clock shows 0:01 until the last second is over, and minutes and seconds always agree (1:59.5
 * left is "2:00", not "1:00").
 */
export function fmtClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
