// The JSON database: saved soon, but not all the time; the newest state wins.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../server/store.ts';
import { sleep } from './helpers.ts';

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pp-store-'));
const read = (dir: string) => JSON.parse(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'));

test('store: a change is on the disk after a moment, a busy game does not write all the time', async () => {
  const dir = temp();
  const store = new Store(dir);
  store.gameData('x').n = 1;
  store.save();
  await sleep(700);
  assert.equal(read(dir).gameData.x.n, 1);
  // counting on: the next write waits, shutdown has everything
  for (let n = 2; n < 12; n++) {
    store.gameData('x').n = n;
    store.save();
    await sleep(60);
  }
  assert.equal(read(dir).gameData.x.n, 1, 'not written again yet');
  assert.ok(store.timer, 'but it will be');
  store.flush();
  assert.equal(read(dir).gameData.x.n, 11);
  assert.equal(store.timer, null);
  assert.deepEqual(new Store(dir).gameData('x'), { n: 11 }, 'read again after a restart');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('store: a write that a flush overtook never replaces the newer file', async () => {
  const dir = temp();
  const store = new Store(dir);
  store.gameData('x').n = 1;
  const slow = (store as unknown as { write(): Promise<void> }).write();
  store.gameData('x').n = 2;
  store.flush();
  await slow;
  assert.equal(read(dir).gameData.x.n, 2);
  assert.deepEqual(fs.readdirSync(dir), ['db.json']);
  fs.rmSync(dir, { recursive: true, force: true });
});
