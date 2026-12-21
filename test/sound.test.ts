// 🔊 Sound on the phones: the TV passes its music and sound effects on to the phones that turned
// their sound on (a group away from the TV hears the game too).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, setupTable, sleep, type Msg, type TestServer } from './helpers.ts';

let srv: TestServer;
before(async () => {
  srv = await startServer();
});
after(async () => {
  await srv?.stop();
});

const isSound = (m: Msg) => m.t === 'sfx' || m.t === 'music';

test('sound: only phones with sound on get the TV music and sound effects, checked', async () => {
  const { host, phones } = await setupTable(srv, ['Anna', 'Ben']);
  const [on, off] = phones;
  host.send({ t: 'audio', music: { vol: 50, muted: true, track: null, play: 'menu' } });
  await sleep(100);

  // turning it on: the music the TV plays (or is going to play) right away
  on.ws.send({ t: 'sound', on: true });
  assert.deepEqual(
    { ...(await on.ws.wait((m) => m.t === 'music')), now: undefined },
    { t: 'music', track: 'menu', now: undefined },
  );

  host.send({ t: 'sfx', name: 'cashIn', args: [500, 10, 7] });
  const sfx = await on.ws.wait((m) => m.t === 'sfx');
  assert.equal(sfx.name, 'cashIn');
  assert.deepEqual(sfx.args, [500, 10], 'at most two numbers');

  // only known names, only numbers
  host.send({ t: 'sfx', name: 'unlock', args: [] });
  host.send({ t: 'sfx', name: 'tick', args: ['x', Infinity] });
  const tick = await on.ws.wait((m) => m.t === 'sfx');
  assert.equal(tick.name, 'tick');
  assert.deepEqual(tick.args, [0, 0]);

  // a new track: the phones with sound on hear about it, a volume change alone is not news
  host.send({ t: 'audio', music: { vol: 80, muted: false, track: 'lobby', play: 'lobby' } });
  assert.equal((await on.ws.wait((m) => m.t === 'music')).track, 'lobby');
  host.send({ t: 'audio', music: { vol: 30, muted: false, track: 'lobby', play: 'lobby' } });
  host.send({ t: 'sfx', name: 'ding', args: [] });
  const first = await on.ws.wait((m) => m.t === 'music' || (m.t === 'sfx' && m.name === 'ding'));
  assert.equal(first.t, 'sfx', 'no music message for the volume');

  // a VIP phone can't play sounds on the others: its 'sfx' is the remote's switch for the TV
  on.ws.send({ t: 'vip', cmd: { t: 'sfx', name: 'buzzer', args: [] } });
  await sleep(200);
  assert.ok(!on.ws.msgs.some((m: Msg) => m.t === 'sfx' && m.name === 'buzzer'));

  // turned off: nothing more
  on.ws.send({ t: 'sound', on: false });
  await sleep(100);
  on.ws.msgs = [];
  host.send({ t: 'sfx', name: 'ding', args: [] });
  host.send({ t: 'audio', music: { vol: 30, muted: false, track: 'quiz', play: 'quiz' } });
  await sleep(200);
  assert.ok(!on.ws.msgs.some(isSound), 'sound off: no sound messages');
  assert.ok(!off.ws.msgs.some(isSound), 'never turned on: no sound messages');
});

test('sound: the phones hear where the music is, checked – also who turns the sound on later', async () => {
  const { host, phones } = await setupTable(srv, ['Emil', 'Fips']);
  const [a, b] = phones;
  a.ws.send({ t: 'sound', on: true });
  await a.ws.wait((m) => m.t === 'music');
  const music = { vol: 50, muted: false, track: 'sunny', play: 'sunny' };
  const sync = { track: 'sunny', variant: 'main', pos: 12.5, at: Date.now() - 20, intensity: 0.4 };
  host.send({ t: 'audio', music: { ...music, sync } });
  assert.deepEqual((await a.ws.wait((m) => m.t === 'music')).sync, sync);
  // the suspense rises in the same track: news, but the volume is not
  const up = { ...sync, pos: 20.25, at: Date.now(), intensity: 0.9 };
  host.send({ t: 'audio', music: { ...music, sync: up } });
  assert.deepEqual((await a.ws.wait((m) => m.t === 'music')).sync, up);
  host.send({ t: 'audio', music: { ...music, vol: 20, sync: up } });
  b.ws.send({ t: 'sound', on: true });
  assert.deepEqual((await b.ws.wait((m) => m.t === 'music')).sync, up, 'joins in step');
  // nonsense is left out – every field is checked
  const groove = { ...music, track: 'groove', play: 'groove' };
  const fine = { ...sync, track: 'groove', at: Date.now() };
  const bad = [
    { ...fine, track: 'x y' },
    { ...fine, track: 7 },
    { ...fine, variant: 'loud' },
    { ...fine, pos: -1 },
    { ...fine, pos: 'x' },
    { ...fine, at: 5 },
    { ...fine, intensity: 2 },
    { ...fine, intensity: Number.NaN },
  ];
  for (const [k, s] of bad.entries()) {
    const play = k % 2 ? 'groove' : 'sunny';
    host.send({ t: 'audio', music: { ...groove, play, sync: s as unknown as typeof sync } });
    const m = await a.ws.wait((x) => x.t === 'music');
    assert.equal(m.track, play);
    assert.equal(m.sync, undefined, JSON.stringify(s));
  }
  // a fade out of range is dropped, the rest stays
  host.send({ t: 'audio', music: { ...groove, sync: { ...fine, fade: 99 } } });
  assert.deepEqual((await a.ws.wait((x) => x.t === 'music')).sync, fine);
});

test('sound: the TV passes on at most a burst of sound effects, then a steady rate', async () => {
  const { host, phones } = await setupTable(srv, ['Cleo']);
  const [p] = phones;
  p.ws.send({ t: 'sound', on: true });
  await p.ws.wait((m) => m.t === 'music');
  for (let i = 0; i < 200; i++) host.send({ t: 'sfx', name: 'pop', args: [] });
  await sleep(300);
  const got = p.ws.msgs.filter((m: Msg) => m.t === 'sfx').length;
  assert.ok(got >= 30 && got <= 40, `${got} of 200 sound effects passed on`);
});

test('sound: the phones hear whether the TV track ended by itself or was cut, checked', async () => {
  const { host, phones } = await setupTable(srv, ['Dora']);
  const [p] = phones;
  p.ws.send({ t: 'sound', on: true });
  await p.ws.wait((m) => m.t === 'music');
  // the playlist moved on by itself: the phone plays its copy to its end first
  host.send({
    t: 'audio',
    music: { vol: 50, muted: false, track: 'sunny', play: 'sunny', ended: true },
  });
  const ended = await p.ws.wait((m) => m.t === 'music' && m.track === 'sunny');
  assert.equal(ended.ended, true);
  // a skip: cut over – and only a real true counts
  const bad = { vol: 50, muted: false, track: 'groove', play: 'groove', ended: 'yes' };
  host.send({
    t: 'audio',
    music: bad as unknown as { vol: number; muted: boolean; track: string },
  });
  const cut = await p.ws.wait((m) => m.t === 'music' && m.track === 'groove');
  assert.equal(cut.ended, false);
});
