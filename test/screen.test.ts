// What a game needs from a shared screen (GameDef.screen): every game declares it, the TV's game
// list and the phones get it (the 📺 button lights up for `shared` games).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allGames } from '../server/games/index.ts';
import { startServer, setupTable } from './helpers.ts';

test('every game declares what it needs from a shared screen', () => {
  for (const g of allGames.values()) {
    assert.ok(['own', 'helps', 'shared'].includes(g.screen), `${g.id}: screen ${g.screen}`);
    // aiming with the phone's sensors: the throw is seen on the shared screen
    if (g.needs?.includes('motion')) assert.equal(g.screen, 'shared', `${g.id}: motion game`);
  }
});

test("the game list and the phones get the selected game's screen need", async () => {
  const srv = await startServer();
  try {
    const { host, phones } = await setupTable(srv, ['Ada']);
    const pick = async (id: string) => {
      host.send({ t: 'select', gameId: id });
      const r = await phones[0].ws.wait((m) => m.t === 'room' && m.selectedGame === id);
      return r.selectedScreen;
    };
    assert.equal(await pick('quiz'), 'own');
    const room = await host.wait((m) => m.t === 'room');
    for (const g of room.games) assert.equal(g.screen, allGames.get(g.id)!.screen, g.id);
    assert.equal(await pick('songs'), 'shared');
    host.close();
    for (const p of phones) p.ws.close();
  } finally {
    await srv.stop();
  }
});
