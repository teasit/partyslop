// "Bereit" on a game's intro (Room.intro): the players get to the game sooner than the timer.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startServer, setupTable, joinPhone, schemaOf, sleep, type Client } from './helpers.ts';

let srv;
before(async () => {
  srv = await startServer({
    prepare(tmp) {
      const c = path.join(tmp, 'content', 'luegenbaron');
      fs.mkdirSync(c);
      fs.writeFileSync(
        path.join(c, 't.txt'),
        '@titel: Test-Lügen\nWas isst der Testhamster am liebsten? | Gurkenchips | Gurken-Chips | Wirklich.\n',
      );
    },
  });
});
after(() => srv?.stop());

const readyState = (c: Client, pred: (s) => boolean, label: string) =>
  c.wait((m) => m.t === 'introReady' && pred(m.state), 3000, label).then((m) => m.state);

async function startBluff(host: Client) {
  const schema = await schemaOf(host, 'bluff');
  const set = schema
    .find((f) => f.key === 'sets')
    .options.find((o) => o.label === 'Test-Lügen').value;
  host.send({
    t: 'start',
    gameId: 'bluff',
    settings: { rounds: 1, writeTime: 60, voteTime: 60, doubleLast: false, sets: [set] },
  });
  await host.game('intro');
}

test('intro: everybody "Bereit" – the game goes on without the timer or "Weiter"', async () => {
  const { host, phones, room } = await setupTable(srv, ['Lia', 'Max', 'Kim']);
  const [lia, max, kim] = phones;
  // "Bereit" in the lobby means nothing
  lia.ws.send({ t: 'ready' });
  await startBluff(host);
  const pids = phones.map((p) => p.pid).sort();
  const first = await readyState(host, (s) => !!s, 'intro starts');
  assert.deepEqual(first.ready, [], 'a new intro: nobody is ready');
  assert.deepEqual([...first.need].sort(), pids, 'it waits for every online player');
  await readyState(lia.ws, (s) => s?.need.length === 3, 'the phones know it too');

  // the audience can't press it
  const zoe = await joinPhone(srv, room.code, 'Zoe');
  await zoe.ws.wait((m) => m.t === 'introReady' && m.state, 3000, 'audience gets the state');
  zoe.ws.send({ t: 'ready' });

  lia.ws.send({ t: 'ready' });
  lia.ws.send({ t: 'ready' });
  const one = await readyState(host, (s) => s?.ready.length === 1, 'Lia ready');
  assert.deepEqual(one.ready, [lia.pid]);
  max.ws.send({ t: 'ready' });
  await readyState(host, (s) => s?.ready.length === 2, 'Max ready');
  await sleep(100);
  assert.ok(
    !host.msgs.some((m) => m.t === 'introReady' && m.state?.ready.includes(zoe.pid)),
    'the audience is not counted',
  );
  kim.ws.send({ t: 'ready' });
  // the intro runs 14 s: the write screen comes right away
  await host.game('write', () => true, 2000, 'write after everybody is ready');
  await readyState(lia.ws, (s) => s === null, 'the intro is over on the phones');
  for (const p of [...phones, zoe]) p.ws.close();
  host.close();
});

test('intro: who leaves is not waited for', async () => {
  const { host, phones } = await setupTable(srv, ['Ada', 'Bob', 'Cem']);
  const [ada, bob, cem] = phones;
  await startBluff(host);
  ada.ws.send({ t: 'ready' });
  bob.ws.send({ t: 'ready' });
  await readyState(host, (s) => s?.ready.length === 2, 'two ready');
  cem.ws.close();
  await host.game('write', () => true, 2000, 'write once the last one left');
  for (const p of phones) p.ws.close();
  host.close();
});

test('intro: a pause holds it – it goes on when the game does', async () => {
  const { host, phones } = await setupTable(srv, ['Eva', 'Fin']);
  await startBluff(host);
  phones[0].ws.send({ t: 'ready' });
  await readyState(host, (s) => s?.ready.length === 1, 'Eva ready');
  host.send({ t: 'pause' });
  await host.wait((m) => m.t === 'room' && m.paused, 3000, 'paused');
  // pressed during the pause: not taken (the phones show the pause screen)
  phones[1].ws.send({ t: 'ready' });
  await sleep(200);
  host.send({ t: 'resume' });
  await host.wait((m) => m.t === 'room' && !m.paused, 3000, 'resumed');
  await sleep(300);
  assert.ok(
    !host.msgs.some((m) => m.t === 'view' && m.view?.data?.screen === 'write'),
    'still the intro: Fin did not press it in the game',
  );
  phones[1].ws.send({ t: 'ready' });
  await host.game('write', () => true, 2000, 'write after the pause');
  for (const p of phones) p.ws.close();
  host.close();
});
