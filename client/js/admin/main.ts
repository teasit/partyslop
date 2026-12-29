import { h, clear, toast } from '../common/dom.js';
import { loadI18n, t } from '../common/i18n.js';
import { loadEmojiFont } from '../common/emoji-font.js';
import { faceEl, emojiImg } from '../common/pixel.js';
import { confirmBtn } from '../common/ui.js';
import { renderModerator } from './moderator.js';
import { renderQuotas } from './quotas.js';
import { renderServers } from './servers.js';
import { emotesPanel } from './emotes.js';
import { itemsPanel } from './items.js';
import { renderMusic, showFailedSongs } from './music.js';
import { adminNav } from './nav.js';
import { needsYou } from './needs.js';
import { keepScroll } from './scroll.js';
import {
  nextRating,
  RATING_EMOJI,
  type AdminContent,
  type AdminDiscord,
  type AdminEmotes,
  type AdminLobby,
  type AdminMusic,
  type AdminOverview,
  type AdminProfile,
  type AdminTrainingGame,
  type Rating,
} from '/shared/protocol.js';
import { wordmark } from '../common/brand.js';

/**
 * The admin page (admin port, LAN only): open lobbies and games (end them), profiles (VIP on/off,
 * delete, new VIP), custom emotes (see emotes.ts), the shop items and their prices (items.tsx) and
 * the running version – one view per section (nav.ts), what needs the admin on top (needs.ts).
 * Polls GET /api/admin/overview every few seconds, and what else the open section shows.
 */
await Promise.all([loadI18n(), loadEmojiFont()]);

const POLL_MS = 3000;
/** the song list is long: while another section is open it is only asked for the menu's red number */
const MUSIC_POLL_MS = 30_000;
const app = document.getElementById('app')!;

async function call(
  method: string,
  url: string,
  body?: unknown,
): Promise<{ ok: boolean; error?: string; [k: string]: unknown }> {
  const res = await fetch(url, {
    method,
    headers: body !== undefined || method !== 'GET' ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    /* empty */
  }
  return { ok: res.ok, ...data };
}

const versionEl = h('div.admin-version');
const statusEl = h('div.err');
const lobbiesEl = h('div.admin-lobbies');
const profilesEl = h('div.admin-profiles');
const discordEl = h('div.admin-discord');
const trainingEl = h('div.admin-training-box');

// ------------------------------------------------------------- new VIP
const nameIn = h('input.input', {
  maxlength: '20',
  placeholder: t('admin.name'),
  autocomplete: 'off',
});
const pinIn = h('input.input.pin-input', {
  inputmode: 'numeric',
  maxlength: '8',
  placeholder: t('admin.pin'),
  autocomplete: 'off',
});
pinIn.addEventListener('input', () => {
  pinIn.value = pinIn.value.replace(/\D/g, '');
});
const createErr = h('div.err');
async function createVip() {
  createErr.textContent = '';
  if (!/^\d{4,8}$/.test(pinIn.value)) {
    createErr.textContent = t('admin.badPin');
    return;
  }
  const r = await call('POST', '/api/admin/profiles', { name: nameIn.value, pin: pinIn.value });
  if (!r.ok) {
    createErr.textContent = t(
      r.error === 'name_taken'
        ? 'admin.nameTaken'
        : r.error === 'name_empty'
          ? 'admin.nameEmpty'
          : r.error === 'bad_pin'
            ? 'admin.badPin'
            : 'admin.error',
    );
    return;
  }
  nameIn.value = '';
  pinIn.value = '';
  newVipEl.hidden = true;
  refresh();
}

// the form for a new VIP stays folded behind its button
const newVipEl = h(
  'div.admin-new',
  { hidden: true },
  h('div.muted.admin-hint', emojiImg('⭐', 16), ` ${t('admin.vipHint')}`),
  h(
    'div.row.wrap',
    h('b', t('admin.newVip')),
    nameIn,
    pinIn,
    h(
      'button.btn.small.yellow',
      { onclick: createVip },
      emojiImg('⭐', 16),
      ` ${t('admin.create')}`,
    ),
    createErr,
  ),
);

// ------------------------------------------------------------- finding a profile
type ProfileFilter = 'all' | 'vip' | 'online';
const PROFILE_FILTERS: Record<ProfileFilter, (p: AdminProfile) => boolean> = {
  all: () => true,
  vip: (p) => p.vip,
  online: (p) => p.online,
};
let profileFilter: ProfileFilter = 'all';
let lastProfiles: AdminProfile[] = [];
const filtersEl = h('div.row.wrap.admin-find-filters');
const searchIn = h('input.input', {
  type: 'search',
  placeholder: t('admin.find.search'),
  'aria-label': t('admin.find.search'),
  autocomplete: 'off',
  oninput: () => renderProfiles(lastProfiles),
});
const findEl = h(
  'div.admin-find',
  h(
    'div.row',
    searchIn,
    h(
      'button.btn.small.yellow',
      {
        onclick: () => {
          newVipEl.hidden = !newVipEl.hidden;
          if (!newVipEl.hidden) nameIn.focus();
        },
      },
      `+ ${t('admin.vipMake')}`,
    ),
  ),
  filtersEl,
);

// ------------------------------------------------------------- the sections
const pane = (cls = 'admin-pane') => h(`div.${cls}`);
const musicPanes = {
  status: pane('admin-music'),
  songs: pane('admin-music'),
  cookies: pane('admin-music'),
};
const moderatorPanes = {
  status: pane('admin-moderator'),
  usage: pane('admin-moderator'),
  comments: pane('admin-moderator'),
};
const quotasEl = h('div');
const serversEl = h('div');
const needsEl = h('div.admin-needs', { hidden: true });
let emotes: AdminEmotes | null = null;
const items = itemsPanel(call);
const section = (id: string, icon: string, title: string) => ({
  id,
  icon,
  title,
  name: t(`admin.nav.${id}`),
  short: t(`admin.nav.short.${id}`),
});
const tabs = (id: string, bodies: Record<string, HTMLElement>) =>
  Object.entries(bodies).map(([tab, body]) => ({
    id: tab,
    label: t(`admin.nav.tabs.${id}.${tab}`),
    body,
  }));
const nav = adminNav(
  [
    {
      name: t('admin.nav.groups.now'),
      sections: [
        { ...section('lobbies', '📺', t('admin.lobbies')), above: needsEl, body: lobbiesEl },
        { ...section('discord', '📣', t('discord.admin.title')), body: discordEl },
      ],
    },
    {
      name: t('admin.nav.groups.people'),
      sections: [
        {
          ...section('profiles', '👥', t('admin.profiles')),
          body: [findEl, newVipEl, profilesEl],
        },
        { ...section('servers', '🚀', t('admin.servers.title')), body: serversEl },
      ],
    },
    {
      name: t('admin.nav.groups.content'),
      sections: [
        { ...section('music', '🎵', t('admin.music.title')), tabs: tabs('music', musicPanes) },
        {
          ...section('items', '🎩', t('admin.items.title')),
          tabs: tabs('items', { gallery: items.gallery, prices: items.prices }),
        },
        {
          ...section('emotes', '😂', t('admin.emotes.title')),
          // loads itself (not part of the overview polling – it would close the editor)
          body: emotesPanel(call, (d) => {
            emotes = d;
            renderNeeds();
          }),
        },
      ],
    },
    {
      name: t('admin.nav.groups.system'),
      sections: [
        {
          ...section('moderator', '🎙️', t('moderator.title')),
          tabs: tabs('moderator', moderatorPanes),
        },
        { ...section('quotas', '🪙', t('admin.quotas.title')), body: quotasEl },
        { ...section('training', '🧪', t('admin.training.title')), body: trainingEl },
      ],
    },
  ],
  () => {
    if (nav.route().section === 'items') items.load();
    refresh();
  },
);

app.append(
  h('aside.admin-side', h('header.admin-head', wordmark('logo'), versionEl), nav.menu),
  h('div.admin-main', statusEl, nav.views),
);

// ------------------------------------------------------------- render
function since(ts: number): string {
  const min = Math.floor((Date.now() - ts) / 60000);
  if (min < 60) return `${min} min`;
  const hrs = Math.floor(min / 60);
  return hrs < 48 ? `${hrs} h ${min % 60} min` : `${Math.floor(hrs / 24)} d`;
}

/** The red box above the lobbies and the numbers in the menu. */
let overview: AdminOverview | null = null;
let music: AdminMusic | null = null;
function renderNeeds() {
  const needs = needsYou(overview, music, emotes, Date.now());
  needsEl.hidden = !needs.length;
  clear(needsEl).append(
    h('b', t('admin.needs.title')),
    ...needs.map((n) =>
      h(
        'a.admin-need',
        {
          href: `#${n.section}${n.tab ? `/${n.tab}` : ''}`,
          onclick: n.key === 'songs' ? showFailedSongs : null,
        },
        h('span.grow', `${t(`admin.nav.${n.section}`)}: ${t(`admin.needs.${n.key}`, n.vars)}`),
        h('span', { 'aria-hidden': 'true' }, '›'),
      ),
    ),
  );
  for (const id of ['discord', 'music', 'emotes', 'moderator'] as const)
    nav.badge(
      id,
      needs.reduce((sum, n) => sum + (n.section === id ? n.n : 0), 0),
      'bad',
    );
  nav.badge('lobbies', overview?.lobbies.length ?? 0, 'live');
}

function renderLobbies(list: AdminLobby[]) {
  const el = clear(lobbiesEl);
  if (!list.length) return void el.append(h('div.muted', t('admin.noLobbies')));
  for (const l of list) {
    const game = t(`${l.gameId || l.selectedGame}.name`);
    el.append(
      h(
        'div.admin-lobby',
        { 'data-anchor': `lobby:${l.code}` },
        h(
          'div.admin-lobby-head',
          h('div.admin-code', l.code),
          confirmBtn('btn.red.small', t('admin.kill'), async () => {
            const r = await call('POST', `/api/admin/lobbies/${l.code}/close`);
            if (!r.ok) toast(t('admin.error'), { cls: 'err' });
            refresh();
          }),
        ),
        h(
          'div',
          `${t(`admin.phases.${l.phase}`)}${l.phase === 'lobby' ? '' : ` – ${game}`} · ${since(l.createdAt)}`,
        ),
        h(
          'div.muted',
          `${t('admin.host')} ${l.owner?.name ?? '–'} · ${l.hosts ? t('admin.screens', { n: l.hosts }) : t('admin.noScreen')}`,
          l.discord ? ` · ${t('discord.admin.inChannels', { n: l.discord })}` : '',
        ),
        h(
          'div.admin-players',
          h('b', `${t('admin.players')} (${l.players.filter((p) => p.online).length})`),
          l.players.map((p) =>
            h(
              `span.admin-player${p.online ? '' : '.off'}`,
              p.name,
              p.playing ? [' ', emojiImg('🎮', 14)] : '',
            ),
          ),
        ),
      ),
    );
  }
}

/** The Discord bot: status, invite link and the channels it posts to (✕ = like /leave there). */
function renderDiscord(d: AdminDiscord | null) {
  const el = clear(discordEl);
  if (!d) return void el.append(h('div.muted', t('discord.admin.off')));
  const state =
    d.state === 'online'
      ? t('discord.admin.online', { user: d.user ?? '?' })
      : d.state === 'error'
        ? t('discord.admin.error', { error: d.error ?? '?' })
        : t('discord.admin.connecting');
  el.append(
    h(
      'div.row.wrap.admin-discord-head',
      h('span', h('span', { class: `dot${d.state === 'online' ? ' on' : ''}` }), state),
      d.inviteUrl
        ? h(
            'a.btn.small.yellow',
            { href: d.inviteUrl, target: '_blank', rel: 'noopener' },
            emojiImg('➕', 14),
            ` ${t('discord.admin.invite')}`,
          )
        : '',
    ),
  );
  if (d.publicUrlMissing) el.append(h('div.err', t('discord.admin.publicUrl')));
  if (d.guilds.length)
    el.append(
      h('div', h('b', `${t('discord.admin.guilds')}: `), d.guilds.map((g) => g.name).join(', ')),
    );
  el.append(h('div', h('b', `${t('discord.admin.channels')}:`)));
  if (!d.channels.length) el.append(h('div.muted', t('discord.admin.noChannels')));
  for (const c of d.channels) {
    el.append(
      h(
        'div.row.admin-discord-channel',
        { 'data-anchor': `discord:${c.id}` },
        h(
          'span.grow',
          h('b', `#${c.channelName}`),
          h(
            'span.muted',
            ` · ${c.guildName} · ${t('discord.admin.addedBy', { name: c.addedBy })} · ${since(c.addedAt)}`,
          ),
        ),
        confirmBtn('btn.ghost.small', t('discord.admin.remove'), async () => {
          const r = await call('POST', '/api/admin/discord/unsubscribe', { channelId: c.id });
          if (!r.ok) toast(t('admin.error'), { cls: 'err' });
          refresh();
        }),
      ),
    );
  }
}

/** VIP: a PIN protects the profile; VIPs host lobbies and remote-control the game from their phone. */
function vipControls(p: AdminProfile) {
  if (p.vip) {
    // what the VIP's lobbies may show, tap for the next: 🔞 18+ allowed (the host picks) →
    // 🧸 SFW only (never 18+) → 🧒 a kid (always kids lobbies, no switch there)
    const floor: Rating = p.kid ? 'kids' : p.sfwOnly ? 'sfw' : 'adult';
    const sfw = h(
      `button.btn.small${{ adult: '.ghost', sfw: '.cyan', kids: '.yellow' }[floor]}`,
      {
        title: t('admin.ratingHint'),
        onclick: () => setRatingFloor(p.id, nextRating(floor)),
      },
      emojiImg(RATING_EMOJI[floor], 14),
      ` ${t(`admin.rating.${floor}`)}`,
    );
    return h(
      'div.row.vip-ctl',
      sfw,
      confirmBtn('btn.ghost.small', t('admin.vipRemove'), () => setVip(p.id, null)),
    );
  }
  const pin = h('input.input.pin-input', {
    inputmode: 'numeric',
    maxlength: '8',
    placeholder: t('admin.pin'),
    autocomplete: 'off',
  });
  pin.addEventListener('input', () => {
    pin.value = pin.value.replace(/\D/g, '');
  });
  // typing a PIN pauses the refresh (it would clear the field)
  pin.addEventListener('focus', () => {
    editing = true;
  });
  pin.addEventListener('blur', () => {
    editing = false;
  });
  return h(
    'div.row.vip-ctl',
    pin,
    h(
      'button.btn.small.yellow',
      {
        onclick: () => {
          if (!/^\d{4,8}$/.test(pin.value)) {
            pin.classList.add('shake');
            setTimeout(() => pin.classList.remove('shake'), 400);
            return toast(t('admin.badPin'), { cls: 'err' });
          }
          editing = false;
          setVip(p.id, pin.value);
        },
      },
      emojiImg('⭐', 14),
      t('admin.vipMake'),
    ),
  );
}

async function setVip(id: string, pin: string | null) {
  const r = await call('POST', '/api/admin/vip', { id, pin });
  if (!r.ok) toast(t(r.error === 'bad_pin' ? 'admin.badPin' : 'admin.error'), { cls: 'err' });
  refresh();
}

async function setRatingFloor(id: string, rating: Rating) {
  const r = await call('POST', '/api/admin/rating', { id, rating });
  if (!r.ok) toast(t('admin.error'), { cls: 'err' });
  refresh();
}

/** Content tracking of a VIP: how much of each game's content their lobbies have used. */
const openContent = new Set<string>();
async function resetTracking(id: string, ns?: string) {
  const r = await call('POST', '/api/admin/tracking/reset', { id, ns });
  if (!r.ok) toast(t('admin.error'), { cls: 'err' });
  refresh();
}

function contentPanel(p: AdminProfile, c: AdminContent | null) {
  const used = c ? c.games.reduce((n, g) => n + g.used, 0) : 0;
  const total = c ? c.games.reduce((n, g) => n + g.total, 0) : 0;
  const cycles = c ? c.games.reduce((n, g) => n + g.cycles, 0) : 0;
  const summary = h(
    'summary',
    emojiImg('📚', 14),
    ` ${t('admin.content.title')}: `,
    h(
      'b',
      t('admin.content.summary', {
        used,
        total,
        pct: total ? Math.round((used / total) * 100) : 0,
      }),
    ),
    h(
      'span.muted',
      ` · ${t('admin.content.cycles', { n: cycles })} · ${t('admin.content.adminResets', { n: c?.adminResets ?? 0 })}`,
    ),
  );
  const box = h('details.admin-content', summary);
  if (openContent.has(p.id)) box.open = true;
  box.addEventListener('toggle', () => {
    if (box.open) openContent.add(p.id);
    else openContent.delete(p.id);
  });
  if (!c || !c.games.length) box.append(h('div.muted', t('admin.content.none')));
  for (const g of c?.games ?? []) {
    const pct = g.total ? Math.min(100, Math.round((g.used / g.total) * 100)) : 0;
    box.append(
      h(
        'div.admin-content-row',
        h('div.admin-content-game', t(`${g.ns}.name`)),
        h('div.admin-bar', h('div', { style: { width: `${pct}%` } })),
        h('div.admin-content-num', t('admin.content.used', { used: g.used, total: g.total })),
        h('div.muted', t('admin.content.cycles', { n: g.cycles })),
        confirmBtn('btn.ghost.small', t('admin.content.resetGame'), () =>
          resetTracking(p.id, g.ns),
        ),
      ),
    );
  }
  box.append(
    h(
      'div.row.admin-content-foot',
      c?.lastAdminReset
        ? h('span.muted', t('admin.content.lastReset', { since: since(c.lastAdminReset) }))
        : '',
      confirmBtn('btn.red.small', t('admin.content.resetAll'), () => resetTracking(p.id)),
    ),
  );
  return box;
}

/** the profiles that are unfolded (kept across the polls) */
const openProfiles = new Set<string>();

function renderProfiles(list: AdminProfile[]) {
  lastProfiles = list;
  clear(filtersEl).append(
    ...(Object.keys(PROFILE_FILTERS) as ProfileFilter[]).map((f) =>
      h(
        `button.btn.small.${f === profileFilter ? 'selected' : 'ghost'}`,
        {
          'aria-pressed': String(f === profileFilter),
          onclick: () => {
            profileFilter = f;
            renderProfiles(lastProfiles);
          },
        },
        `${t(`admin.find.${f}`)} ${list.filter(PROFILE_FILTERS[f]).length}`,
      ),
    ),
  );
  const el = clear(profilesEl);
  if (!list.length) return void el.append(h('div.muted', t('admin.empty')));
  const q = searchIn.value.trim().toLowerCase();
  const shown = list
    .filter(
      (p) =>
        PROFILE_FILTERS[profileFilter](p) && `${p.name} ${p.email ?? ''}`.toLowerCase().includes(q),
    )
    .sort((a, b) => Number(!!b.vip) - Number(!!a.vip) || a.name.localeCompare(b.name));
  if (!shown.length) return void el.append(h('div.muted', t('admin.find.none')));
  for (const p of shown) el.append(profileRow(p));
}

/** New passwords the admin made: shown in the profile's row until the page is loaded again. */
const newPasswords = new Map<string, string>();

/** A profile: face, name and status; a tap unfolds its buttons and content tracking. */
function profileRow(p: AdminProfile): HTMLElement {
  const where = [
    p.lobby ? t('admin.inLobby', { code: p.lobby }) : null,
    p.hosting.length ? t('admin.hosting', { codes: p.hosting.join(', ') }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const open = openProfiles.has(p.id);
  return h(
    `div.profile-row${p.vip ? '.is-vip' : ''}`,
    { 'data-anchor': `profile:${p.id}` },
    h(
      'button.profile-head',
      {
        type: 'button',
        'aria-expanded': String(open),
        onclick: () => {
          if (open) openProfiles.delete(p.id);
          else openProfiles.add(p.id);
          // a PIN typed into the row that closes is gone with it
          editing = false;
          renderProfiles(lastProfiles);
        },
      },
      h('span.profile-face', faceEl(p, 40)),
      h(
        'span.profile-info',
        h('span.pname', p.name, p.vip ? h('span.chip.vip', emojiImg('⭐', 12), 'VIP') : ''),
        h(
          'span.profile-meta',
          h(
            'span',
            h('span', { class: `dot${p.online ? ' on' : ''}` }),
            p.online ? t('admin.online') : t('admin.offline'),
          ),
          h('span.muted', t('admin.games', { n: p.gamesPlayed })),
          p.email ? h('span.muted', p.email) : '',
          where ? h('span.muted', where) : '',
        ),
      ),
      h('span.profile-chevron', { 'aria-hidden': 'true' }, '›'),
    ),
    open
      ? h(
          'div.profile-more',
          h(
            'div.profile-actions',
            vipControls(p),
            // a lost phone or a forgotten PIN (a VIP gets a new PIN instead)
            p.owned && !p.vip && !p.email
              ? confirmBtn('btn.ghost.small', t('admin.releaseProfile'), async () => {
                  const r = await call(
                    'POST',
                    `/api/admin/profiles/${encodeURIComponent(p.id)}/release`,
                  );
                  if (!r.ok) toast(t('admin.error'), { cls: 'err' });
                  refresh();
                })
              : '',
            // a forgotten password, when no mail helps
            p.email
              ? confirmBtn('btn.ghost.small', t('admin.resetPassword'), async () => {
                  const id = encodeURIComponent(p.id);
                  const r = await call('POST', `/api/admin/profiles/${id}/password`);
                  if (!r.ok) return void toast(t('admin.error'), { cls: 'err' });
                  const text = t('admin.newPassword', {
                    name: p.name,
                    password: String(r.password),
                  });
                  newPasswords.set(p.id, text);
                  refresh();
                })
              : '',
            confirmBtn('btn.red.small', t('admin.delete'), async () => {
              const r = await call('DELETE', `/api/admin/profiles/${encodeURIComponent(p.id)}`);
              if (!r.ok) toast(t('admin.error'), { cls: 'err' });
              refresh();
            }),
          ),
          newPasswords.has(p.id)
            ? h('div.panel.new-password', { role: 'status' }, newPasswords.get(p.id))
            : '',
          p.vip || p.content ? contentPanel(p, p.content) : '',
        )
      : '',
  );
}

// ------------------------------------------------------------- polling
let editing = false;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Training data of the games with a training mode: how many, download all, the latest ones. */
async function renderTraining() {
  try {
    const res = await fetch('/api/admin/training', { cache: 'no-store' });
    if (!res.ok) return;
    const { games } = (await res.json()) as { games: AdminTrainingGame[] };
    keepScroll(() => drawTraining(games));
  } catch {
    // the server is gone – the overview says so
  }
}

function drawTraining(games: AdminTrainingGame[]) {
  const el = clear(trainingEl);
  el.append(h('div.muted.admin-hint', t('admin.training.hint')));
  for (const g of games) {
    const head = h(
      'div.row.wrap',
      h('b', emojiImg(g.icon, 18), ` ${t(`${g.id}.name`)}:`),
      g.count
        ? h(
            'b',
            t('admin.training.count', {
              n: g.count,
              labelled: g.rows.filter((x) => x.felt).length,
            }),
          )
        : h('span.muted', t('admin.training.none')),
      g.count
        ? h(
            'a.btn.small.yellow',
            { href: `/api/admin/training/${g.id}/export`, download: '' },
            emojiImg('💾', 16),
            ` ${t('admin.training.download')}`,
          )
        : null,
      g.count
        ? confirmBtn('btn.red.small', t('admin.training.deleteAll'), async () => {
            await call('DELETE', `/api/admin/training/${g.id}`);
            renderTraining();
          })
        : null,
    );
    el.append(h('div.admin-training-game', { 'data-game': g.id }, head));
    if (!g.rows.length) continue;
    const cols = Object.keys(g.rows[0].cols);
    el.append(
      h(
        'div.admin-scroll-x',
        h(
          'table.admin-training',
          h(
            'tr',
            h('th', t('admin.training.col.when')),
            h('th', t('admin.training.col.player')),
            cols.map((k) => h('th', t(`${g.id}.training.col.${k}`))),
            h('th', t('admin.training.col.felt')),
          ),
          g.rows.slice(0, 15).map((x) =>
            h(
              'tr',
              h('td', new Date(x.at).toLocaleString()),
              h('td', x.player),
              cols.map((k) => h('td', String(x.cols[k] ?? '–'))),
              h('td', x.felt || '–'),
            ),
          ),
        ),
      ),
    );
  }
}

/** Song Quiz downloads + YouTube cookies (404: no music library on this server). */
let musicAt = 0;
async function refreshMusic() {
  if (nav.route().section !== 'music' && Date.now() - musicAt < MUSIC_POLL_MS) return;
  musicAt = Date.now();
  try {
    const res = await fetch('/api/admin/music', { cache: 'no-store' });
    if (!res.ok && res.status !== 404) return;
    music = res.ok ? ((await res.json()) as AdminMusic) : null;
    keepScroll(() => {
      renderMusic(musicPanes, music, call, refresh);
      renderNeeds();
    });
  } catch {
    // the server is gone – the overview says so
  }
}

async function refresh() {
  clearTimeout(timer);
  if (nav.route().section === 'training') renderTraining();
  refreshMusic();
  try {
    const res = await fetch('/api/admin/overview', { cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    const o = (await res.json()) as AdminOverview;
    overview = o;
    statusEl.textContent = '';
    clear(versionEl).append(
      h('span', `${t('admin.version')} `, h('b', o.version)),
      h('span.muted', t('admin.uptime', { since: since(o.startedAt) })),
    );
    keepScroll(() => {
      renderNeeds();
      renderLobbies(o.lobbies);
      renderDiscord(o.discord);
      renderModerator(moderatorPanes, o.moderator, call);
      renderQuotas(quotasEl, o.quotas, call, refresh);
      renderServers(serversEl, o.servers, call, confirmBtn, refresh);
      if (!editing) renderProfiles(o.profiles);
    });
  } catch {
    statusEl.textContent = t('admin.offlineServer');
  }
  timer = setTimeout(refresh, POLL_MS);
}
if (nav.route().section === 'items') items.load();
refresh();
