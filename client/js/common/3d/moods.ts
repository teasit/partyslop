/**
 * The mood of a 3D scene by name: sky colour, haze and light for a Stage3D, all from
 * shared/scenery/moods.ts.
 *
 *   const stage = new Stage3D({ parent, scale: 'auto', ...moodStage('sunset') });
 *
 * `Environment` (./environment.ts) adds the sky, the water, the ground and the weather.
 */
import { MOODS, type Mood, type MoodName } from '/shared/scenery/moods.js';
import { skyDir } from '/shared/scenery/sky.js';
import type { StageOptions } from './stage.js';

export { MOODS, MOOD_NAMES, type Mood, type MoodName } from '/shared/scenery/moods.js';

export function moodStage(
  mood: MoodName | Mood,
  { turn = 0 }: { turn?: number } = {},
): Pick<StageOptions, 'background' | 'fog' | 'sky' | 'groundLight' | 'sun' | 'far'> {
  const m: Mood = typeof mood === 'string' ? MOODS[mood] : mood;
  const { sun, sky, ground } = m.light;
  const [x, y, z] = skyDir(sun.az + turn, sun.el).map((v) => v * 100);
  return {
    background: m.fog.color,
    fog: m.fog,
    sky,
    groundLight: ground,
    sun: {
      color: sun.color,
      intensity: sun.intensity,
      from: { x, y, z },
      to: { x: 0, y: 0, z: 0 },
    },
    far: 800,
  };
}
