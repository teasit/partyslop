// Accounts (ACCOUNTS, server/accounts.ts): a guest keeps their profile with an e-mail address and a
// password, signs in with it on another phone, and gets a new password by mail or from the admin.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import {
  Client,
  startServer,
  openHost,
  newDevice,
  req,
  adminReq,
  type TestServer,
  type Msg,
} from './helpers.ts';
import { emailOf, passwordOf } from '../server/accounts.ts';

const servers: TestServer[] = [];
const mailboxes: net.Server[] = [];
after(async () => {
  for (const s of servers) await s.stop();
  for (const m of mailboxes) m.close();
});

/** A mail server that takes everything: the mails as they were sent. */
async function mailbox() {
  const mails: string[] = [];
  const waiting: ((m: string) => void)[] = [];
  const srv = net.createServer((c) => {
    let data: string | null = null;
    let buf = '';
    c.write('220 test\r\n');
    c.on('error', () => {});
    c.on('data', (d) => {
      buf += d;
      for (let i; (i = buf.indexOf('\r\n')) >= 0;) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (data !== null) {
          if (line === '.') {
            // quoted-printable: soft line breaks, "=3D"
            const mail = data.replace(/=\n/g, '').replace(/=3D/g, '=');
            data = null;
            c.write('250 ok\r\n');
            const next = waiting.shift();
            if (next) next(mail);
            else mails.push(mail);
          } else data += `${line}\n`;
        } else if (line === 'DATA') {
          data = '';
          c.write('354 go\r\n');
        } else if (line === 'QUIT') c.end('221 bye\r\n');
        else c.write('250 ok\r\n');
      }
    });
  });
  mailboxes.push(srv);
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  return {
    mails,
    url: `smtp://127.0.0.1:${(srv.address() as net.AddressInfo).port}`,
    next: () =>
      new Promise<string>((r) => {
        const m = mails.shift();
        if (m !== undefined) r(m);
        else waiting.push(r);
      }),
  };
}

const PASS = 'correct horse';

/** A server with accounts, an open lobby and calls as one of its phones. */
async function party(env: Record<string, string> = {}) {
  const srv = await startServer({ env: { ACCOUNTS: '1', NEW_PROFILES: '0', ...env } });
  servers.push(srv);
  const host = await openHost(srv);
  const { code } = await host.wait((m) => m.t === 'room');
  const api = (method: string, cookie: string | undefined, url: string, body?: object) =>
    req(method, `${srv.P}/api${url}`, { cookie, body });
  const post = (cookie: string | undefined, url: string, body: object = {}) =>
    api('POST', cookie, url, body);
  return {
    srv,
    host,
    code: code as string,
    api,
    post,
    device: () => newDevice(srv, code),
    login: (cookie: string, email: string, password: string) =>
      post(cookie, '/account/login', { email, password }),
    details: async (cookie: string): Promise<Msg> =>
      (await api('GET', cookie, '/profile/details')).json,
    /** a guest on a phone of their own */
    guest: async (name: string) => {
      const cookie = await newDevice(srv, code);
      const r = await post(cookie, '/profiles', { name, guest: true });
      assert.equal(r.status, 200, r.text);
      return { cookie, id: r.json.profile.id as string };
    },
  };
}

test('addresses and passwords', () => {
  assert.equal(emailOf('  Anna@Example.COM '), 'anna@example.com');
  for (const bad of [
    '',
    'anna',
    'a@b',
    'a@b@c.de',
    'a b@c.de',
    'a@c.de, x@y.de',
    'A <a@c.de>',
    'a@c.de\nBcc: x@y.de',
    null,
    ['a@c.de'],
  ])
    assert.equal(emailOf(bad), null, String(bad));
  assert.equal(passwordOf('short'), null);
  assert.equal(passwordOf('x'.repeat(201)), null);
  assert.equal(passwordOf(12345678), null);
  // the same letter, typed on another keyboard
  assert.equal(passwordOf('pa\u0308sswort'), passwordOf('p\u00e4sswort'));
});

test('a guest becomes an account, keeps everything and signs in on another phone', async () => {
  const p = await party();
  const anna = await p.guest('Anna');
  assert.equal((await p.api('GET', anna.cookie, '/me')).json.accounts, 'admin');
  const phone = new Client(`ws://127.0.0.1:${p.srv.PP}/ws?room=${p.code}`, anna.cookie);
  await phone.wait((m) => m.t === 'room');
  const { gold } = await p.details(anna.cookie);
  assert.ok(gold > 0);

  const register = (cookie: string, email: string, password = PASS, more = {}) =>
    p.post(cookie, '/account/register', { email, password, ...more });
  assert.equal((await register(anna.cookie, 'anna')).json.error, 'bad_email');
  assert.equal((await register(anna.cookie, 'anna@example.com', 'x')).json.error, 'bad_password');
  const r = await register(anna.cookie, 'Anna@example.com');
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.profile.id, anna.id);
  assert.equal(r.json.profile.guest, undefined);
  assert.ok(!r.text.includes('example.com'), 'the address is in no public profile');
  assert.equal((await register(anna.cookie, 'x@example.com')).json.error, 'has_account');
  assert.equal((await p.details(anna.cookie)).email, 'anna@example.com');
  assert.equal((await p.post(anna.cookie, '/profile/pin', { pin: '1234' })).status, 409);

  // one account per address
  const bert = await p.guest('Bert');
  assert.equal((await register(bert.cookie, 'ANNA@example.com')).json.error, 'email_taken');

  // nobody else sees or takes it without the password
  const other = await p.device();
  assert.equal((await p.login(other, 'anna@example.com', 'wrong password')).status, 403);
  assert.equal((await p.login(other, 'nobody@example.com', PASS)).json.error, 'bad_login');
  assert.equal((await p.post(other, '/account/login', {})).json.error, 'bad_login');
  const on = await p.login(other, 'anna@Example.com ', PASS);
  assert.equal(on.status, 200, on.text);
  assert.equal(on.json.profile.id, anna.id);
  // the phone that was playing is out, but it stays Anna's
  assert.equal(await phone.closed, 4001);
  assert.equal((await p.details(other)).gold, gold);
  assert.equal((await p.post(other, '/profile/release')).status, 200);
  const free = await p.api('GET', bert.cookie, '/profiles/free');
  assert.ok(!free.json.profiles.some((x: Msg) => x.id === anna.id));
  assert.equal((await p.post(bert.cookie, '/profile/claim', { id: anna.id })).json.error, 'owned');
  assert.equal((await p.post(anna.cookie, '/profile/claim', { id: anna.id })).status, 200);

  // the lobby closes: Bert is gone, Anna isn't
  p.host.send({ t: 'closeLobby' });
  await p.host.closed;
  const all = (await adminReq(p.srv, 'GET', '/api/admin/overview')).json.profiles as Msg[];
  assert.equal(all.find((x) => x.id === anna.id)?.email, 'anna@example.com');
  assert.ok(!all.some((x) => x.id === bert.id));
});

test('a stranger with the same name is in nobody’s way; two in one lobby are', async () => {
  const p = await party();
  const tom = await p.guest('Tom');
  const taken = await p.post(await p.device(), '/profiles', { name: 'tom', guest: true });
  assert.equal(taken.json.error, 'name_taken');
  await p.post(tom.cookie, '/account/register', { email: 'tom@example.com', password: PASS });
  await p.post(tom.cookie, '/profile/release');
  await p.guest('Tom');
});

test('a profile with a PIN needs it for an account; the password takes its place', async () => {
  const p = await party({ NEW_PROFILES: '1' });
  const cookie = await p.device();
  await p.post(cookie, '/profiles', { name: 'Paula' });
  await p.post(cookie, '/profile/pin', { pin: '1234' });
  const body = { email: 'paula@example.com', password: PASS };
  assert.equal((await p.post(cookie, '/account/register', body)).json.error, 'bad_pin');
  const r = await p.post(cookie, '/account/register', { ...body, pin: '1234' });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.profile.pin, undefined);
});

test('wrong passwords lock the address, also when they come all at once', async () => {
  const p = await party();
  const anna = await p.guest('Anna');
  await p.post(anna.cookie, '/account/register', { email: 'anna@example.com', password: PASS });
  const other = await p.device();
  const tries = await Promise.all(
    Array.from({ length: 14 }, () => p.login(other, 'anna@example.com', 'wrong password')),
  );
  assert.equal(tries.filter((r) => r.status === 403).length, 10);
  assert.equal(tries.filter((r) => r.status === 429).length, 4);
  assert.equal((await p.login(other, 'anna@example.com', PASS)).status, 429);
});

test('another address and password, with the current one', async () => {
  const p = await party();
  const anna = await p.guest('Anna');
  await p.post(anna.cookie, '/account/register', { email: 'anna@example.com', password: PASS });
  const second = await p.device();
  assert.equal((await p.login(second, 'anna@example.com', PASS)).status, 200);
  const change = (body: object) => p.api('PATCH', second, '/account', body);
  assert.equal((await change({ email: 'a@example.com' })).json.error, 'bad_login');
  const to = { email: 'a@example.com', password: 'battery staple' };
  assert.equal((await change({ current: PASS, ...to })).status, 200);
  // the other phone needs the new password
  await p.post(second, '/profile/release');
  assert.equal((await p.post(anna.cookie, '/profile/claim', { id: anna.id })).status, 403);
  assert.equal((await p.login(anna.cookie, 'anna@example.com', PASS)).status, 403);
  assert.equal((await p.login(anna.cookie, 'a@example.com', 'battery staple')).status, 200);
});

test('a forgotten password: a link by mail that works once', async () => {
  const box = await mailbox();
  const p = await party({
    SMTP_URL: box.url,
    MAIL_FROM: 'Partyslop <party@example.com>',
    PUBLIC_URL: 'https://party.example.com',
  });
  const anna = await p.guest('Anna');
  assert.equal((await p.api('GET', anna.cookie, '/me')).json.accounts, 'mail');
  await p.post(anna.cookie, '/account/register', { email: 'anna@example.com', password: PASS });

  // (no lobby needed, and no word about whether there is such an account)
  const nobody = await p.post(undefined, '/account/forgot', { email: 'nobody@example.com' });
  const known = await p.post(undefined, '/account/forgot', { email: 'anna@example.com' });
  assert.deepEqual([nobody.status, nobody.text], [known.status, known.text]);
  const mail = await box.next();
  assert.match(mail, /^To: anna@example\.com$/m);
  const token = mail.match(/https:\/\/party\.example\.com\/#reset=([\w-]+)/)?.[1];
  assert.ok(token, mail);
  assert.equal(box.mails.length, 0, 'no mail to an unknown address');

  const reset = (t: string, password: string) =>
    p.post(undefined, '/account/reset', { token: t, password });
  assert.equal((await reset(token, 'x')).json.error, 'bad_password');
  assert.equal((await reset('nope', 'battery staple')).json.error, 'expired');
  assert.equal((await reset(token, 'battery staple')).status, 200);
  assert.equal((await reset(token, 'something else')).json.error, 'expired');
  // the phones it was on are signed out – and it isn't anybody's to pick either
  assert.equal((await p.api('GET', anna.cookie, '/me')).json.profile, null);
  assert.equal((await p.post(anna.cookie, '/profile/claim', { id: anna.id })).status, 403);
  assert.equal((await p.login(anna.cookie, 'anna@example.com', PASS)).status, 403);
  assert.equal((await p.login(anna.cookie, 'anna@example.com', 'battery staple')).status, 200);

  // three mails an hour to one address
  for (let i = 0; i < 4; i++)
    await p.post(undefined, '/account/forgot', { email: 'anna@example.com' });
  await box.next();
  const last = (await box.next()).match(/#reset=([\w-]+)/)?.[1];
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(box.mails.length, 0);
  // the account moved to another address: a link in the old mailbox is worth nothing
  const move = { current: 'battery staple', email: 'new@example.com' };
  assert.equal((await p.api('PATCH', anna.cookie, '/account', move)).status, 200);
  assert.equal((await reset(last!, 'something else')).json.error, 'expired');
});

test('without a mail account the admin gives out a new password', async () => {
  const p = await party();
  const anna = await p.guest('Anna');
  await p.post(anna.cookie, '/account/register', { email: 'anna@example.com', password: PASS });
  assert.equal((await p.post(undefined, '/account/forgot', { email: 'a@b.de' })).status, 401);
  const admin = (id: string, what: string) =>
    adminReq(p.srv, 'POST', `/api/admin/profiles/${id}/${what}`);
  assert.equal((await admin(anna.id, 'release')).json.error, 'account');
  const r = await admin(anna.id, 'password');
  assert.match(r.json.password, /^[a-z]{4}-[a-z]{4}-[a-z]{4}$/);
  assert.equal((await admin((await p.guest('Bert')).id, 'password')).status, 404);
  assert.equal((await p.login(anna.cookie, 'anna@example.com', r.json.password)).status, 200);
});

test('accounts are off on a private server; the password is hashed on the disk', async () => {
  const off = await party({ ACCOUNTS: '' });
  const g = await off.guest('Anna');
  assert.equal((await off.api('GET', g.cookie, '/me')).json.accounts, 'off');
  const body = { email: 'anna@example.com', password: PASS };
  assert.equal((await off.post(g.cookie, '/account/register', body)).status, 404);

  const p = await party({ ACCOUNTS: '', PUBLIC_SERVER: '1' });
  const anna = await p.guest('Anna');
  assert.equal((await p.post(anna.cookie, '/account/register', body)).status, 200);
  const db = path.join(p.srv.tmp, 'data', 'db.json');
  const t0 = Date.now();
  let text = '';
  while (!text.includes('anna@example.com') && Date.now() - t0 < 10_000) {
    await new Promise((r) => setTimeout(r, 100));
    text = fs.existsSync(db) ? fs.readFileSync(db, 'utf8') : '';
  }
  const saved = Object.values(JSON.parse(text).profiles as Record<string, Msg>);
  const pass = saved.find((x) => x.id === anna.id)?.account.pass;
  assert.deepEqual([pass.N, pass.r, pass.p], [32768, 8, 3]);
  assert.ok(!text.includes(PASS));
});
