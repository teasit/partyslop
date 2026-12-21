/**
 * The page side of `npm run music` (scripts/render-music.ts bundles it into a blank page of
 * headless Chromium): renders one song on the synth in an OfflineAudioContext and hands the samples
 * over in pieces. Not part of the app's bundles.
 */
import { Synth } from './synth.ts';
import { SONGS } from './songs.ts';
import { RENDER, fadeOut, tailEnd, type RenderPlan } from './plan.ts';

export interface RenderResult {
  /** frames in the file */
  frames: number;
  /** the loudest sample (dBFS) */
  peak: number;
  /** the tail was cut at RENDER.tailMax (something still played) */
  capped: boolean;
  /** how long the rendering took (ms) */
  ms: number;
}

declare global {
  interface Window {
    psRender: (plan: RenderPlan) => Promise<RenderResult>;
    /** frames [from, from + count) of the last render, interleaved 32-bit floats, base64 */
    psFrames: (from: number, count: number) => string;
  }
}

/** the render stops every so often (seconds) to hand over the notes of the next RENDER_AHEAD */
const RENDER_CHUNK = 0.5;
const RENDER_AHEAD = 1;

let last: Float32Array | null = null;

window.psRender = async (plan) => {
  const { rate, channels, gain, tailMax } = RENDER;
  const song = SONGS[plan.track];
  const body = Math.round(plan.loopEnd * rate);
  const length = body + Math.round(tailMax * rate);
  const ctx = new OfflineAudioContext({ numberOfChannels: channels, length, sampleRate: rate });
  const synth = new Synth<OfflineAudioContext>();
  synth.ctx = ctx;
  synth.build();
  // The notes are handed over a little ahead, as the live engine does (MUSIC_AHEAD): every note's
  // nodes are processed from the moment they are connected, so a whole track handed over up front
  // costs time × notes (minutes for a techno track instead of seconds). One intensity throughout,
  // step 0 at loopStart.
  let next = 0;
  const at = (s: number) => plan.loopStart + s * plan.d;
  const feed = (until: number) => {
    for (; next < plan.steps && at(next) < until; next++)
      song.step(synth, next, at(next), plan.intensity, plan.d);
  };
  feed(RENDER_AHEAD);
  for (let t = RENDER_CHUNK; t < plan.loopEnd; t += RENDER_CHUNK)
    void ctx.suspend(t).then(() => {
      feed(t + RENDER_AHEAD);
      void ctx.resume();
    });
  const t0 = performance.now();
  const buf = await ctx.startRendering();
  const ms = performance.now() - t0;
  const data = Array.from({ length: channels }, (_, ch) => buf.getChannelData(ch));
  let peak = 0;
  for (const ch of data)
    for (let i = 0; i < ch.length; i++) {
      ch[i] *= gain;
      const a = Math.abs(ch[i]);
      if (a > peak) peak = a;
    }
  const { end, capped } = tailEnd(data, body, rate);
  fadeOut(data, end, capped ? RENDER.tailFade : RENDER.endFade, rate);
  last = new Float32Array(end * channels);
  for (let i = 0; i < end; i++)
    for (let ch = 0; ch < channels; ch++) last[i * channels + ch] = data[ch][i];
  return { frames: end, peak: 20 * Math.log10(peak || 1e-9), capped, ms };
};

window.psFrames = (from, count) => {
  const f = last!.subarray(from * RENDER.channels, (from + count) * RENDER.channels);
  const bytes = new Uint8Array(f.buffer, f.byteOffset, f.byteLength);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
