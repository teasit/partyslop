/**
 * The menu of the admin page: one view per section, one tap between them – a sidebar on the PC, a
 * bar at the bottom on the phone. Long sections are split into tabs. The address says what is open
 * (`#music/songs`), so reload and the browser's back button stay in the right place.
 */
import { h, clear, type Child } from '../common/dom.js';
import { emojiImg } from '../common/pixel.js';

export interface Tab {
  id: string;
  label: string;
  body: HTMLElement;
}

export interface Section {
  id: string;
  icon: string;
  /** in the sidebar */
  name: string;
  /** under the icon in the phone's bar */
  short: string;
  /** heading of the section */
  title: string;
  /** what stands above the section's panel */
  above?: HTMLElement;
  body?: Child;
  tabs?: Tab[];
}

export interface Group {
  name: string;
  sections: Section[];
}

export interface Route {
  section: string;
  tab: string | null;
}

/** `#section/tab` → what to show; unknown names fall back to the first section / first tab. */
function parseRoute(hash: string, sections: Pick<Section, 'id' | 'tabs'>[]): Route {
  const [id, tabId] = hash.replace(/^#/, '').split('/');
  const s = sections.find((x) => x.id === id) ?? sections[0];
  const tab = s.tabs?.find((x) => x.id === tabId) ?? s.tabs?.[0];
  return { section: s.id, tab: tab?.id ?? null };
}

export interface AdminNav {
  menu: HTMLElement;
  views: HTMLElement;
  route(): Route;
  /** the number next to a section: `bad` = something is wrong there, `live` = something is going on */
  badge(section: string, n: number, kind: 'bad' | 'live'): void;
}

/** Builds the menu and the views; `onOpen` runs after every change of section or tab. */
export function adminNav(groups: Group[], onOpen: (r: Route) => void): AdminNav {
  const sections = groups.flatMap((g) => g.sections);
  const links = new Map<string, HTMLAnchorElement>();
  const badges = new Map<string, HTMLElement>();
  const views = new Map<string, HTMLElement>();
  const tabLinks = new Map<string, HTMLAnchorElement>();

  for (const s of sections) {
    const badge = h('span.admin-nav-badge', { hidden: true });
    badges.set(s.id, badge);
    links.set(
      s.id,
      h(
        'a.admin-nav-link',
        { href: `#${s.id}`, 'data-section': s.id },
        emojiImg(s.icon, 24),
        h('span.admin-nav-name', s.name),
        h('span.admin-nav-short', s.short),
        badge,
      ),
    );
    for (const tab of s.tabs ?? []) {
      const key = `${s.id}/${tab.id}`;
      tabLinks.set(key, h('a.btn.small', { href: `#${key}` }, tab.label));
    }
    views.set(
      s.id,
      h(
        'div.admin-view',
        { 'data-view': s.id },
        s.above,
        h(
          'section.panel',
          { 'data-anchor': `panel:${s.id}` },
          h('h2', emojiImg(s.icon, 22), ` ${s.title}`),
          s.tabs
            ? [
                h(
                  'nav.admin-tabs',
                  { 'aria-label': s.title },
                  s.tabs.map((x) => tabLinks.get(`${s.id}/${x.id}`)),
                ),
                s.tabs.map((x) => x.body),
              ]
            : s.body,
        ),
      ),
    );
  }

  let now: Route = parseRoute(location.hash, sections);
  const show = () => {
    for (const [id, el] of views) el.hidden = id !== now.section;
    for (const [id, a] of links) mark(a, id === now.section);
    const open = `${now.section}/${now.tab}`;
    for (const [key, a] of tabLinks) {
      const on = key === open;
      mark(a, on);
      a.classList.toggle('selected', on);
      a.classList.toggle('ghost', !on);
    }
    for (const s of sections)
      for (const tab of s.tabs ?? [])
        tab.body.hidden = tab.id !== (s.id === now.section ? now.tab : s.tabs![0].id);
  };
  const mark = (a: HTMLElement, on: boolean) => {
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  };
  window.addEventListener('hashchange', () => {
    now = parseRoute(location.hash, sections);
    show();
    window.scrollTo(0, 0);
    onOpen(now);
  });
  show();

  return {
    menu: h(
      'nav.admin-nav',
      groups.map((g) =>
        h(
          'div.admin-nav-group',
          h('div.admin-nav-title', g.name),
          g.sections.map((s) => links.get(s.id)),
        ),
      ),
    ),
    views: h('main.admin-views', [...views.values()]),
    route: () => now,
    badge(section, n, kind) {
      const el = badges.get(section);
      if (!el) return;
      el.hidden = n <= 0;
      el.classList.toggle('live', kind === 'live');
      clear(el).append(n > 99 ? '99+' : String(n));
    },
  };
}
