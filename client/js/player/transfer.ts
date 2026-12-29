/**
 * A character on several servers (server/transfer.ts), both sides of it:
 *
 *   fetchCharacter – here: opens the other server in a window and hands on what it answers
 *   giveCharacter  – there: the page of that window (/transfer). This phone's characters; after a
 *                    tap the server signs one for the address that asked, and nobody else gets it.
 */
import type { ApiCall } from '../common/api.js';
import { h, clear, type Child } from '../common/dom.js';
import { t } from '../common/i18n.js';
import { emojiImg, faceEl } from '../common/pixel.js';
import type { PublicProfile } from '/shared/protocol.js';

/** What the window answers with; `signed` is only for the server. */
interface Answer {
  partyslopTransfer: unknown;
}

const hostOf = (origin: string) => origin.replace(/^https?:\/\//, '');

/** The address somebody typed as an origin: http in the own network, https everywhere else. */
export function addressOf(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  const local = /^(localhost|[\d.]+|\[.*\]|[^./:]+|[^/:]+\.(local|lan|home|box))(:\d+)?(\/|$)/i;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `${local.test(s) ? 'http' : 'https'}://${s}`);
    return /^https?:$/.test(u.protocol) ? u.origin : null;
  } catch {
    return null;
  }
}

/**
 * The form that fetches a character: the servers the admin trusts as buttons, any other by its
 * address. `into`: a new profile (or the one it was fetched to before), or the one that plays here.
 */
export function fetchCharacter({
  call,
  into,
  done,
}: {
  call: ApiCall;
  into: 'new' | 'mine';
  done: (profile: PublicProfile, trusted: boolean) => void;
}): HTMLElement {
  const box = h('div.col.transfer');
  const err = h('div.err', { role: 'alert' });
  let nonce = '';
  let stop: (() => void) | null = null;

  const fail = (r: { error?: string; name?: string; retry?: number }) => {
    const known = [
      'refused',
      'linked',
      'owned',
      'vip',
      'new_profiles_off',
      'lobby_locked',
      'too_many',
    ].includes(r.error ?? '');
    err.textContent = known
      ? t(`player.transfer.errors.${r.error}`, { name: r.name ?? '' })
      : t('errors.generic');
  };

  /** Sends it to this server – again with another name, when the character's is taken here. */
  const take = async (signed: unknown, name?: string) => {
    err.textContent = '';
    const r = await call('POST', '/api/transfer/take', { signed, into, name });
    if (r.ok) return done(r.profile, !!r.trusted);
    if (r.error === 'name_taken' || r.error === 'name_empty') return askName(signed, r.name ?? '');
    await load();
    fail(r);
  };

  const askName = (signed: unknown, taken: string) => {
    const input = h('input.input', { maxlength: '16', autocomplete: 'off', value: taken });
    clear(box).append(
      h('div', t('player.transfer.nameTaken', { name: taken })),
      h(
        'form.col',
        {
          onsubmit: (e: Event) => {
            e.preventDefault();
            void take(signed, input.value);
          },
        },
        input,
        h('button.btn.block.yellow', { type: 'submit' }, t('player.transfer.useName')),
      ),
      err,
    );
    input.select();
  };

  const open = (origin: string) => {
    err.textContent = '';
    if (origin === location.origin) {
      err.textContent = t('player.transfer.errors.self');
      return;
    }
    stop?.();
    const q = new URLSearchParams({ to: location.origin, nonce });
    // (right in the tap, or the browser blocks the window)
    const win = window.open(`${origin}/transfer?${q}`, '_blank');
    if (!win) {
      err.textContent = t('player.transfer.errors.blocked');
      return;
    }
    const onMessage = (e: MessageEvent) => {
      if (e.source !== win || e.origin !== origin) return;
      const signed = (e.data as Answer | null)?.partyslopTransfer;
      if (!signed) return;
      stop?.();
      void take(signed);
    };
    window.addEventListener('message', onMessage);
    stop = () => {
      window.removeEventListener('message', onMessage);
      stop = null;
    };
    clear(box).append(
      h('div.blink', t('player.transfer.waiting', { server: hostOf(origin) })),
      h('div.muted.small-hint', t('player.transfer.waitingHint')),
      h(
        'button.btn.block.ghost',
        {
          onclick: () => {
            stop?.();
            void load();
          },
        },
        t('common.cancel'),
      ),
    );
  };

  /** The servers to pick from, with a fresh one-time number. */
  async function load() {
    const r = await call('POST', '/api/transfer/start', { origin: location.origin });
    if (!r.ok) {
      clear(box).append(
        r.error === 'address'
          ? h('div.muted', t('player.transfer.errors.address', { url: r.url }))
          : h('div.err', t('errors.generic')),
      );
      return;
    }
    nonce = r.nonce;
    const input = h('input.input', {
      type: 'text',
      inputmode: 'url',
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      placeholder: 'party.example.com',
      'aria-label': t('player.transfer.address'),
    });
    const others = (r.servers as string[]).filter((s) => s !== location.origin);
    clear(box).append(
      h('div.muted', t(into === 'new' ? 'player.transfer.hint' : 'player.transfer.hintMine')),
      ...others.map((s) =>
        h('button.btn.block.ghost', { onclick: () => open(s) }, emojiImg('🚀', 18), hostOf(s)),
      ),
      h(
        'form.col',
        {
          onsubmit: (e: Event) => {
            e.preventDefault();
            const origin = addressOf(input.value);
            if (origin) open(origin);
            else err.textContent = t('player.transfer.errors.badAddress');
          },
        },
        h('label.lbl', t('player.transfer.address')),
        input,
        h('button.btn.block.yellow', { type: 'submit' }, t('player.transfer.open')),
      ),
      others.length ? h('div.muted.small-hint', t('player.transfer.looksOnly')) : '',
      err,
    );
  }
  void load();
  return box;
}

/** The page /transfer: which character goes to the server that opened it. */
export async function giveCharacter({
  call,
  show,
  pinField,
  pinError,
}: {
  call: ApiCall;
  show: (...children: Node[]) => void;
  pinField: () => HTMLInputElement;
  pinError: (r: { error?: string; retry?: number }) => string;
}): Promise<void> {
  const params = new URLSearchParams(location.search);
  const to = addressOf(params.get('to') ?? '');
  const nonce = params.get('nonce') ?? '';
  const opener = window.opener as Window | null;
  const page = (...children: Child[]) =>
    show(
      h('div.col', h('h2', emojiImg('🚀', 22), ` ${t('player.transfer.giveTitle')}`), ...children),
    );
  if (!to || !nonce || !opener) return page(h('div.err', t('player.transfer.errors.noOpener')));

  const r = await call('GET', '/api/transfer/mine');
  const mine = (r.profiles ?? []) as PublicProfile[];
  if (!mine.length)
    return page(h('div', t('player.transfer.none')), h('div.muted', t('player.transfer.noneHint')));

  const pick = () =>
    page(
      h('div.muted', t('player.transfer.pick', { server: hostOf(to) })),
      h(
        'div.profile-list',
        ...mine.map((p) =>
          h(
            'button.card.profile-item',
            { onclick: () => confirm(p) },
            faceEl(p, 44),
            h('span', p.name),
          ),
        ),
      ),
    );

  const confirm = (p: PublicProfile) => {
    const err = h('div.err', { role: 'alert' });
    // a VIP is only given away with the PIN
    const pin = p.vip ? pinField() : null;
    page(
      h('div.vip-who', faceEl(p, 56), h('b', p.name)),
      h('div', t('player.transfer.confirm', { name: p.name })),
      h('b.transfer-server', hostOf(to)),
      h('div.muted.small-hint', t('player.transfer.confirmHint')),
      h(
        'form.col',
        {
          onsubmit: async (e: Event) => {
            e.preventDefault();
            err.textContent = '';
            const a = await call('POST', '/api/transfer/give', {
              id: p.id,
              to,
              nonce,
              pin: pin?.value,
            });
            if (!a.ok) {
              err.textContent = pin ? pinError(a) : t('errors.generic');
              return;
            }
            const { data, sig, key } = a;
            // only the page at this address can read it
            opener.postMessage({ partyslopTransfer: { data, sig, key } } satisfies Answer, to);
            page(h('div', t('player.transfer.given', { name: p.name, server: hostOf(to) })));
            setTimeout(() => window.close(), 600);
          },
        },
        ...(pin ? [h('label.lbl', t('player.pin')), pin] : []),
        err,
        h('button.btn.block.yellow', { type: 'submit' }, t('player.transfer.give')),
        h(
          'button.btn.block.ghost',
          { type: 'button', onclick: mine.length > 1 ? pick : () => window.close() },
          t(mine.length > 1 ? 'common.back' : 'common.cancel'),
        ),
      ),
    );
  };
  if (mine.length > 1) pick();
  else confirm(mine[0]);
}
