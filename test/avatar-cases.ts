import type { Gender } from '../shared/items.ts';

/**
 * What the avatar golden pictures show (scripts/avatar-goldens.ts, test/avatar-golden.test.ts):
 * the plain avatar (neutral, male and female) in every view and clip, and every built-in item in a
 * few of them.
 */
export interface GoldenCase {
  file: string;
  gender?: Gender;
  equip: Record<string, string>;
  view: 'front' | 'back' | 'side' | 'top';
  clip: string;
}

const VIEWS = ['front', 'back', 'side', 'top'] as const;
const PLAIN_CLIPS = [
  'idle',
  'happy',
  'laughing',
  'proud',
  'thinking',
  'surprised',
  'angry',
  'disappointed',
  'sad',
];
/** the clips every item is shown in */
const ITEM_CLIPS = ['idle', 'happy'];

export function goldenCases(
  items: { id: string; slot: string }[],
  views: readonly GoldenCase['view'][] = VIEWS,
): GoldenCase[] {
  const out: GoldenCase[] = [];
  for (const view of views)
    for (const clip of PLAIN_CLIPS)
      out.push({ file: `plain--${view}--${clip}.png`, equip: {}, view, clip });
  for (const gender of ['male', 'female'] as const)
    for (const view of views)
      for (const clip of PLAIN_CLIPS)
        out.push({ file: `${gender}--${view}--${clip}.png`, gender, equip: {}, view, clip });
  for (const it of items)
    for (const view of views)
      for (const clip of ITEM_CLIPS)
        out.push({
          file: `${it.id}--${view}--${clip}.png`,
          equip: { [it.slot]: it.id },
          view,
          clip,
        });
  return out;
}
