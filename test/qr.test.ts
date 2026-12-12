import { test } from 'node:test';
import assert from 'node:assert/strict';
import jsqr from 'jsqr';
import sharp from 'sharp';
import { qrSvg } from '../server/qr.ts';
import { lobbyCodeOf } from '../shared/join.ts';

// CommonJS: the default import is module.exports, which also carries jsQR as .default
const jsQR = jsqr.default;

/** The SVG as `px`×`px` RGBA pixels, scanned like the phone does (client/js/player/qrscan.ts). */
async function scan(svg: string, px: number): Promise<string | null> {
  const { data, info } = await sharp(Buffer.from(svg), { density: 600 })
    .resize(px, px)
    .flatten({ background: '#fff' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const r = jsQR(new Uint8ClampedArray(data), info.width, info.height, {
    inversionAttempts: 'dontInvert',
  });
  return r?.data ?? null;
}

test('the join QR code still scans with the TV in its middle', async () => {
  for (const url of [
    'http://192.168.178.23:3000/join/KQZTW', // LAN address: version 4, the TV covers the most
    'https://party.example.com/join/KQZTW',
    // a long PUBLIC_URL: version 7+, an alignment pattern sits under the TV
    'https://partyslop.a-rather-long-domain.example.org:8443/join/KQZTW',
  ]) {
    const svg = qrSvg(url);
    assert.match(svg, /fill="#3ee0d0"/, 'the TV (its screen) is drawn');
    for (const px of [150, 300]) {
      const read = await scan(svg, px);
      assert.equal(read, url, `${url} at ${px}px`);
      assert.equal(lobbyCodeOf(read), 'KQZTW');
    }
  }
});

test('short texts get a big enough code for the TV', async () => {
  // version 1 would be 21 modules: the TV would cover the format information
  assert.equal(await scan(qrSvg('x'), 200), 'x');
});
