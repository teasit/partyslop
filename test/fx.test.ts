// The sound library: every recipe makes a clean, short sound in its limits, bursts are thinned out,
// and the phones hear it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FX, FX_RATE, fxSamples } from '../client/js/common/audio/fx.ts';
import { Sketch } from '../client/js/common/audio/sketch.ts';
import { Chip } from '../client/js/common/audio.ts';
import { FX_NAMES, type FxName } from '../shared/fx.ts';
import { RELAYED_SOUNDS, SFX_NAMES } from '../shared/protocol.ts';

const rms = (d: Float32Array) => Math.sqrt(d.reduce((sum, v) => sum + v * v, 0) / d.length);
/** how bright: sign changes per second */
const brightness = (d: Float32Array) => {
  let n = 0;
  for (let i = 1; i < d.length; i++) if (d[i] >= 0 !== d[i - 1] >= 0) n++;
  return (n * FX_RATE) / d.length;
};

test('fx: every sound is there, not silent, not too long, and ends without a click', () => {
  assert.deepEqual(Object.keys(FX).sort(), [...FX_NAMES].sort());
  for (const name of FX_NAMES) {
    const def = FX[name];
    const d = fxSamples(name);
    assert.equal(d.length, Math.ceil(def.sec * FX_RATE), name);
    assert.ok(def.sec <= 4, `${name}: ${def.sec} s`);
    assert.ok(def.vol > 0 && def.vol <= 0.7, `${name}: vol ${def.vol}`);
    assert.ok(d.every(Number.isFinite), `${name}: a number everywhere`);
    const peak = d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    assert.ok(peak > 0.99 && peak <= 1.0001, `${name}: peak ${peak}`);
    assert.ok(rms(d) > 0.03, `${name}: more than a click (${rms(d)})`);
    // no jump at the start or the end, and nothing cut off: the end is quiet before its fade-out
    assert.ok(Math.abs(d[0]) < 0.35, `${name}: starts at ${d[0]}`);
    assert.ok(Math.abs(d[d.length - 1]) < 0.01, `${name}: ends at ${d[d.length - 1]}`);
    const before = d.slice(-Math.floor(0.03 * FX_RATE), -Math.floor(0.02 * FX_RATE));
    assert.ok(rms(before) < 0.12, `${name}: cut off at its end (${rms(before)})`);
    // around zero: a constant offset would eat the headroom
    assert.ok(Math.abs(d.reduce((sum, v) => sum + v, 0) / d.length) < 0.06, `${name}: offset`);
  }
});

test('fx: no two sounds are the same, and big ones are longer and deeper', () => {
  const seen = new Map<string, string>();
  for (const name of FX_NAMES) {
    const key = [...fxSamples(name).slice(0, 400)].map((v) => v.toFixed(3)).join();
    assert.ok(!seen.has(key), `${name} = ${seen.get(key)}`);
    seen.set(key, name);
  }
  const bright = (name: FxName) => brightness(fxSamples(name));
  assert.ok(bright('nuke') < bright('explosion') && bright('explosion') < bright('firecracker'));
  assert.ok(bright('cannon') < bright('shotgun') && bright('shotgun') < bright('smg'));
  assert.ok(FX.explosion.sec < FX.bigExplosion.sec && FX.bigExplosion.sec < FX.nuke.sec);
  assert.ok(FX.explosion.vol < FX.bigExplosion.vol && FX.bigExplosion.vol < FX.nuke.vol);
});

test('fx: a recipe gives the same samples every time', () => {
  const make = () => FX.ak.make(new Sketch(FX.ak.sec, FX_RATE, 5)).done();
  assert.deepEqual(make(), make());
});

test('fx: the library and the named effects never share a name', () => {
  assert.equal(new Set(RELAYED_SOUNDS).size, SFX_NAMES.length + FX_NAMES.length);
  const chip = new Chip() as unknown as Record<string, unknown>;
  for (const name of FX_NAMES) assert.equal(chip[name], undefined, `${name} is a method of Chip`);
});

test('fx: a chain of explosions is one bang, a different sound is not held back', () => {
  const chip = new Chip();
  assert.equal(chip.fx('explosion'), true);
  assert.equal(chip.fx('explosion'), false, 'within its gap');
  assert.equal(chip.fx('pistol'), true);
  assert.equal(chip.fx('explosion', { wait: 1 }), true, 'later is not now');
  assert.equal(chip.fx('nope' as FxName), false);
  assert.equal(chip.fx('constructor' as FxName), false);
});

test('fx: the TV passes the library on to the phones – of a machine gun only some shots', () => {
  const tv = new Chip();
  const sent: [string, number[]][] = [];
  const stop = tv.relaySfx(RELAYED_SOUNDS, (name, args) => sent.push([name, args]));
  tv.fx('smg', { vol: 0.5 });
  tv.fx('pistol');
  tv.fx('nuke', { rate: 0.8 });
  tv.fx('nuke');
  assert.deepEqual(sent, [
    ['smg', [0.5]],
    ['nuke', [1, 0.8]],
  ]);
  stop();
  tv.fx('sniper');
  assert.equal(sent.length, 2);

  const phone = new Chip();
  const played: unknown[] = [];
  phone.fx = (...a) => played.push(a) > 0;
  phone.playSfx(RELAYED_SOUNDS, 'nuke', [1, 0.8]);
  phone.playSfx(RELAYED_SOUNDS, 'smg', []);
  phone.playSfx(RELAYED_SOUNDS, 'fx', [1]);
  assert.deepEqual(played, [
    ['nuke', { vol: 1, rate: 0.8 }],
    ['smg', { vol: 1, rate: undefined }],
  ]);
});
