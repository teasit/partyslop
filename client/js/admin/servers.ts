import { h, clear } from '../common/dom.js';
import { t } from '../common/i18n.js';
import type { AdminOverview } from '/shared/protocol.js';

type Call = (
  method: string,
  url: string,
  body?: unknown,
) => Promise<{ ok: boolean; error?: string }>;

/** The servers whose characters bring their gold and achievements along (server/transfer.ts). */
export function renderServers(
  el: HTMLElement,
  list: AdminOverview['servers'],
  call: Call,
  confirmBtn: (cls: string, label: string, fn: () => void) => HTMLElement,
  done: () => void,
) {
  // somebody is typing an address: the next poll draws it
  if (el.querySelector<HTMLInputElement>('input')?.value) return;
  const input = h('input.input', {
    type: 'text',
    inputmode: 'url',
    autocomplete: 'off',
    placeholder: 'https://party.example.com',
    'aria-label': t('admin.servers.address'),
  });
  const err = h('div.err');
  clear(el).append(
    h('div.muted.admin-hint', t('admin.servers.hint')),
    ...list.map((s) =>
      h(
        'div.row.admin-server',
        h('b.grow', s.url),
        confirmBtn('btn.ghost.small', t('admin.servers.remove'), async () => {
          await call('DELETE', `/api/admin/servers/${s.key}`);
          done();
        }),
      ),
    ),
    list.length ? '' : h('div.muted', t('admin.servers.none')),
    h(
      'form.row.wrap',
      {
        onsubmit: async (e: Event) => {
          e.preventDefault();
          err.textContent = '';
          const typed = input.value.trim();
          const url = /^https?:\/\//i.test(typed) ? typed : `https://${typed}`;
          const r = await call('POST', '/api/admin/servers', { url });
          if (!r.ok) {
            const known = ['bad_url', 'unreachable', 'no_server', 'self'].includes(r.error ?? '');
            err.textContent = t(known ? `admin.servers.errors.${r.error}` : 'admin.error');
            return;
          }
          input.value = '';
          done();
        },
      },
      input,
      h('button.btn.small.yellow', { type: 'submit' }, t('admin.servers.add')),
    ),
    err,
  );
}
