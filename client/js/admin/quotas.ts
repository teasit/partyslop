import { h, clear } from '../common/dom.js';
import { t, locale } from '../common/i18n.js';
import { bar } from './moderator.js';
import type { AdminQuota } from '/shared/protocol.js';

type Call = (
  method: string,
  url: string,
  body?: unknown,
) => Promise<{ ok: boolean; error?: string }>;

const num = (n: number) => n.toLocaleString(locale());
const monthName = (m: string) =>
  new Date(`${m}-15T12:00:00Z`).toLocaleDateString(locale(), { month: 'long', year: 'numeric' });

/**
 * The paid web services of the games (GameDef.quota): used this month, the limit – to be changed
 * here – and the months before. `done`: a new limit was saved.
 */
export function renderQuotas(el: HTMLElement, list: AdminQuota[], call: Call, done: () => void) {
  // somebody is typing a limit: the next poll draws it
  const typing = el.querySelector<HTMLInputElement>('input[data-dirty]');
  if (typing) return;
  clear(el).append(h('div.muted.admin-hint', t('admin.quotas.hint')));
  for (const q of list) {
    const save = async (limit: number | null) => {
      delete input.dataset.dirty;
      const r = await call('PUT', `/api/admin/quotas/${q.id}`, { limit });
      if (!r.ok) error.textContent = t('admin.quotas.invalid');
      else done();
    };
    const input = h('input.input', {
      type: 'number',
      min: '0',
      step: '1',
      value: String(q.limit),
      'aria-label': t('admin.quotas.limit'),
      oninput: () => (input.dataset.dirty = '1'),
    }) as HTMLInputElement;
    const error = h('div.err');
    el.append(
      h(
        'div.admin-moderator.admin-quota',
        { 'data-game': q.id },
        h('h3', `${q.service} · ${t(`${q.id}.name`)}`),
        q.configured ? null : h('div.muted', t('admin.quotas.off')),
        h(
          'div.row.wrap.admin-mod-limit',
          h('span.admin-mod-label', monthName(q.month)),
          q.limit > 0 ? bar(q.used, q.limit, q.reached ? '.full' : '') : null,
          h(
            'span.admin-quota-used',
            q.limit > 0
              ? `${num(q.used)} / ${num(q.limit)}`
              : `${num(q.used)} (${t('moderator.admin.noLimit')})`,
          ),
        ),
        q.reached ? h('div.err', t('admin.quotas.reached')) : null,
        h(
          'form.row.wrap.admin-mod-limit',
          {
            onsubmit: (e: Event) => {
              e.preventDefault();
              void save(input.value.trim() === '' ? null : Number(input.value));
            },
          },
          h('span.admin-mod-label', t('admin.quotas.limit')),
          input,
          h('button.btn.small.yellow', { type: 'submit' }, t('common.save')),
          q.own
            ? h(
                'button.btn.small.ghost',
                { type: 'button', onclick: () => void save(null) },
                t('admin.quotas.default', { n: num(q.defaultLimit) }),
              )
            : null,
        ),
        error,
        h('div.muted', t('admin.quotas.env', { env: q.env })),
        q.before.length
          ? h(
              'table.admin-table',
              q.before.map((m) => h('tr', h('td', monthName(m.month)), h('td', num(m.used)))),
            )
          : null,
      ),
    );
  }
}
