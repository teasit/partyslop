import { execFile } from 'node:child_process';
import fs from 'node:fs';

/**
 * ffmpeg for animated GIFs: it scales a GIF and builds one palette for all frames (palettegen /
 * paletteuse) about twice as fast as sharp, with better colours. Optional – without it (or with
 * FFMPEG_PATH=off) sharp does the work.
 */

const DISABLED = /^(off|0|false|no)$/i;
let available: Promise<boolean> | null = null;

const bin = () => process.env.FFMPEG_PATH || 'ffmpeg';

/** Is ffmpeg there? (asked once) */
export function hasFfmpeg(): Promise<boolean> {
  if (DISABLED.test(process.env.FFMPEG_PATH ?? '')) return Promise.resolve(false);
  return (available ??= new Promise((resolve) => {
    execFile(bin(), ['-hide_banner', '-version'], { timeout: 5000 }, (err) => {
      if (err) console.log('[emotes] ffmpeg nicht gefunden – GIFs rechnet sharp (langsamer)');
      resolve(!err);
    });
  }));
}

export interface GifOptions {
  /** contain: a px×px square (transparent borders); inside: fit into px×px, no enlarging */
  fit: 'contain' | 'inside';
  px: number;
  /** keep at most this many frames */
  frames: number;
  colours: number;
  /** false: flat pixel-art areas */
  dither: boolean;
}

/** Scales an animated GIF into a new GIF (written to a temporary file first). */
export function ffmpegGif(input: string, output: string, o: GifOptions): Promise<void> {
  const scale =
    o.fit === 'contain'
      ? `scale=${o.px}:${o.px}:force_original_aspect_ratio=decrease:flags=area,` +
        `pad=${o.px}:${o.px}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`
      : `scale='min(${o.px},iw)':'min(${o.px},ih)':force_original_aspect_ratio=decrease:flags=lanczos`;
  const graph =
    `[0:v]format=rgba,${scale},split[a][b];` +
    `[a]palettegen=max_colors=${o.colours}:reserve_transparent=1:stats_mode=full[p];` +
    `[b][p]paletteuse=dither=${o.dither ? 'sierra2_4a' : 'none'}:alpha_threshold=128`;
  const tmp = `${output}.${process.pid}.tmp`;
  const args = [
    '-hide_banner',
    '-v',
    'error',
    '-nostdin',
    // frames without a delay (or 1/100 s) play at 100 ms, like in browsers
    '-default_delay',
    '10',
    '-min_delay',
    '2',
    '-i',
    input,
    '-filter_complex',
    graph,
    '-frames:v',
    String(o.frames),
    // keep each frame's own delay (no constant frame rate)
    '-fps_mode',
    'passthrough',
    '-loop',
    '0',
    '-f',
    'gif',
    '-y',
    tmp,
  ];
  return new Promise((resolve, reject) => {
    execFile(bin(), args, { timeout: 60_000, maxBuffer: 1 << 20 }, (err, _out, stderr) => {
      if (err) {
        fs.rmSync(tmp, { force: true });
        return reject(
          new Error(
            `ffmpeg: ${String(stderr || err.message)
              .trim()
              .slice(0, 300)}`,
          ),
        );
      }
      try {
        fs.renameSync(tmp, output);
        resolve();
      } catch (e) {
        reject(e as Error);
      }
    });
  });
}
