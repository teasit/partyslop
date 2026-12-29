/**
 * 📷 Joining by QR code: the camera reads the code on the TV (<joinUrl>/ABCDE) and hands the
 * lobby code to the code entry, as if it had been typed in.
 *
 * A live camera picture where the browser allows it (getUserMedia needs https or localhost);
 * otherwise – and when the camera is not allowed – a photo from the phone's own camera app, which
 * works on a plain http LAN address too. Decoding: the browser's BarcodeDetector where it has one
 * (Chrome on Android), else jsQR, loaded only when somebody actually scans.
 */
import { closeOnBack } from '../common/back.js';
import { closeBtn } from '../common/ui.js';
import { h, toast } from '../common/dom.js';
import { t } from '../common/i18n.js';
import { emojiImg } from '../common/pixel.js';
import { lobbyCodeOf } from '/shared/join.js';

/** What a picture to decode can be: the live video or a photo. */
type Source = HTMLVideoElement | ImageBitmap;
/** Finds the text of a QR code in a picture (w × h pixels); null: none found. */
type Decode = (src: Source, w: number, h: number) => Promise<string | null>;

/** The Barcode Detection API (not in TypeScript's DOM types yet). */
interface BarcodeDetectorLike {
  detect(src: Source): Promise<{ rawValue: string }[]>;
}
interface BarcodeDetectorClass {
  new (o: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats?(): Promise<string[]>;
}

/** The live picture is scaled down to this (long side): plenty for the TV's big code, and fast. */
const LIVE_PX = 640;
/** A photo keeps more detail: the code may be small in it. */
const PHOTO_PX = 1280;

let decoder: Promise<Decode> | null = null;

/** The decoder: BarcodeDetector if the browser has one for QR codes, else jsQR (loaded once). */
function getDecoder(): Promise<Decode> {
  return (decoder ??= (async (): Promise<Decode> => {
    const BD = (window as unknown as { BarcodeDetector?: BarcodeDetectorClass }).BarcodeDetector;
    if (BD) {
      try {
        const formats = (await BD.getSupportedFormats?.()) ?? ['qr_code'];
        if (formats.includes('qr_code')) {
          const d = new BD({ formats: ['qr_code'] });
          return async (src) => (await d.detect(src))[0]?.rawValue ?? null;
        }
      } catch {
        /* no QR codes after all: jsQR */
      }
    }
    const { default: jsQR } = await import('jsqr');
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    return async (src, w, hgt) => {
      const max = src instanceof HTMLVideoElement ? LIVE_PX : PHOTO_PX;
      const s = Math.min(1, max / Math.max(w, hgt));
      canvas.width = Math.round(w * s);
      canvas.height = Math.round(hgt * s);
      ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      // the TV shows dark modules on white: no need to try the inverted picture
      return (
        jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data ?? null
      );
    };
  })().catch((e) => {
    decoder = null;
    throw e;
  }));
}

/** Can this page use the camera directly (a secure page in a browser that has getUserMedia)? */
const liveCamera = () => window.isSecureContext && !!navigator.mediaDevices?.getUserMedia;

/**
 * A hidden file input that opens the phone's camera app (a photo of the QR code) – for pages where
 * the live picture is not possible. Its click() must happen within the user's tap.
 */
function photoInput(onCode: (code: string) => void, onDone?: () => void): HTMLInputElement {
  const input = h('input', {
    type: 'file',
    accept: 'image/*',
    capture: 'environment',
    hidden: true,
  });
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    let text: string | null = null;
    try {
      const [decode, bmp] = await Promise.all([getDecoder(), createImageBitmap(file)]);
      text = await decode(bmp, bmp.width, bmp.height);
      bmp.close();
    } catch {
      /* not a picture the browser can read */
    }
    const code = text === null ? null : lobbyCodeOf(text);
    if (code) {
      onDone?.();
      onCode(code);
    } else toast(t(text === null ? 'player.scan.notFound' : 'player.scan.wrong'), { cls: 'err' });
  });
  return input;
}

/**
 * Scans the TV's QR code and calls onCode with the lobby code. Call it from a tap: without the live
 * camera it opens the phone's camera app right away.
 */
export function scanQrCode(onCode: (code: string) => void): void {
  if (!liveCamera()) {
    const input = photoInput(onCode);
    // after the decoding listener has taken the file
    const done = () => input.remove();
    input.addEventListener('change', done);
    input.addEventListener('cancel', done);
    document.body.append(input);
    input.click();
    return;
  }
  openScanner(onCode);
}

/** The live scanner: a sheet with the camera picture, a frame to aim with and a status line. */
function openScanner(onCode: (code: string) => void) {
  const video = h('video', { autoplay: true, muted: true });
  // iOS: play inside the page, not full screen
  video.setAttribute('playsinline', '');
  const status = h('div.muted.qr-status', t('player.scan.hint'));
  const photo = photoInput(onCode, () => close());
  const photoBtn = h(
    'button.btn.block.ghost.hidden',
    { type: 'button', onclick: () => photo.click() },
    emojiImg('📷', 20),
    t('player.scan.photo'),
  );
  let stream: MediaStream | null = null;
  let timer = 0;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    stream?.getTracks().forEach((tr) => tr.stop());
    removeEventListener('pagehide', close);
    bg.remove();
  };
  const bg = h(
    'div.sheet-bg',
    {
      onclick: (e) => {
        if (e.target === bg) close();
      },
    },
    h(
      'div.panel.sheet.qr-sheet',
      closeBtn(close, { cls: 'sheet-close' }),
      h('h2', emojiImg('📷', 22), ` ${t('player.scan.title')}`),
      h('div.qr-view', video, h('div.qr-frame')),
      status,
      photoBtn,
      photo,
    ),
  );
  document.body.append(bg);
  closeOnBack(bg, close);
  addEventListener('pagehide', close);

  const fail = (key: string) => {
    status.textContent = t(key);
    status.classList.add('err');
    photoBtn.classList.remove('hidden');
  };

  (async () => {
    try {
      const [decode, s] = await Promise.all([
        getDecoder(),
        navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
          audio: false,
        }),
      ]);
      stream = s;
      if (closed) return close();
      video.srcObject = s;
      await video.play().catch(() => {});
      let wrongUntil = 0;
      const tick = async () => {
        if (closed) return;
        let text: string | null = null;
        if (video.readyState >= 2 && video.videoWidth) {
          try {
            text = await decode(video, video.videoWidth, video.videoHeight);
          } catch {
            /* a frame that could not be read: the next one */
          }
        }
        if (closed) return;
        const code = text === null ? null : lobbyCodeOf(text);
        if (code) {
          navigator.vibrate?.(40);
          close();
          onCode(code);
          return;
        }
        // some other QR code: say so for a moment, then back to the hint
        const now = Date.now();
        if (text !== null) wrongUntil = now + 2000;
        const wrong = now < wrongUntil;
        status.textContent = t(wrong ? 'player.scan.wrong' : 'player.scan.hint');
        status.classList.toggle('err', wrong);
        timer = window.setTimeout(tick, 150);
      };
      tick();
    } catch {
      // camera not allowed, no camera, or no decoder: the camera app is still there
      stream?.getTracks().forEach((tr) => tr.stop());
      if (!closed) fail('player.scan.noCamera');
    }
  })();
}
