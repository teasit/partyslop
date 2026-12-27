/**
 * The looks of the app: the colours of its panels, buttons and backgrounds (THEME, see
 * docs/configuration.md#look). The server writes the chosen one into every page (server/web.ts) as the
 * custom properties of public/css/pixel.css, whose own :root values are those of DEFAULT_THEME.
 *
 * Only surfaces and the three brand accents differ. Colours with a meaning (green, red, orange), the
 * players' and the teams' are the same everywhere, and a game's drawn world keeps its own.
 */
export interface Theme {
  /** page background, and its pattern */
  bg: string;
  bg2: string;
  /** boxes, what stands on them (tiles, plain buttons), and its edges and selection */
  panel: string;
  panel2: string;
  panel3: string;
  /** outlines, sunken fields, the text on bright buttons */
  line: string;
  text: string;
  muted: string;
  /** the main button, the current selection, headings */
  yellow: string;
  /** switched on, progress, hints */
  cyan: string;
  /** the wordmark's shadow, the round badge */
  pink: string;
  /** a button without a colour of its own: white text has to be readable on it */
  btn: string;
  pattern: keyof typeof PATTERNS;
}

/** Backgrounds in the theme's own surfaces: [background-image, background-size]. */
const PATTERNS = {
  grid: [
    'linear-gradient(var(--bg2) 2px, transparent 2px), linear-gradient(90deg, var(--bg2) 2px, transparent 2px)',
    '32px 32px',
  ],
  /** the lines of a picture tube */
  lines: ['linear-gradient(var(--bg2) 4px, transparent 4px)', '12px 12px'],
  /** single pixels, two patterns that rarely meet */
  stars: [
    'conic-gradient(at 4px 4px, transparent 75%, var(--panel2) 0), conic-gradient(at 4px 4px, transparent 75%, var(--panel) 0)',
    '224px 160px, 96px 128px',
  ],
  checks: ['repeating-conic-gradient(var(--bg2) 0 25%, transparent 0 50%)', '16px 16px'],
} as const;

export const THEMES = {
  /** the TV buddy's own colours: its screen and its case */
  bildroehre: {
    bg: '#0a2125',
    bg2: '#0e2b30',
    panel: '#12363c',
    panel2: '#1c525a',
    panel3: '#37898f',
    line: '#031012',
    text: '#f4fbf3',
    muted: '#a4cfca',
    yellow: '#ffcf3a',
    cyan: '#62efd9',
    pink: '#ff6f59',
    btn: '#c93f2b',
    pattern: 'lines',
  },
  nachtblau: {
    bg: '#0b1424',
    bg2: '#111e36',
    panel: '#172845',
    panel2: '#24426f',
    panel3: '#4272b8',
    line: '#040a14',
    text: '#f1f6ff',
    muted: '#a9bedf',
    yellow: '#ffd23f',
    cyan: '#5ad7ff',
    pink: '#ff5d7d',
    btn: '#cf2a70',
    pattern: 'stars',
  },
  violett: {
    bg: '#13111c',
    bg2: '#1b1828',
    panel: '#242033',
    panel2: '#3a3159',
    panel3: '#6a55b8',
    line: '#08070d',
    text: '#f6f3ff',
    muted: '#b8b0d0',
    yellow: '#ffd23f',
    cyan: '#3ee0d0',
    pink: '#ff4f9a',
    btn: '#cf2a70',
    pattern: 'grid',
  },
  kohle: {
    bg: '#131315',
    bg2: '#1a1a1d',
    panel: '#222226',
    panel2: '#34343a',
    panel3: '#62626d',
    line: '#070708',
    text: '#f7f5f0',
    muted: '#b7b4ad',
    yellow: '#ffd23f',
    cyan: '#3ee0d0',
    pink: '#ff4f9a',
    btn: '#cf2a70',
    pattern: 'checks',
  },
} satisfies Record<string, Theme>;

export type ThemeId = keyof typeof THEMES;
export const DEFAULT_THEME: ThemeId = 'bildroehre';

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** `a` with the share `t` (0–1) of `b` mixed in. */
function mix(a: string, b: string, t: number): string {
  const to = channels(b);
  return `#${channels(a)
    .map((v, i) =>
      Math.round(v + (to[i] - v) * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/** The WCAG contrast of two colours, 1–21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [a, b]
    .map((hex) => {
      const [r, g, bl] = channels(hex).map((v) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    })
    .sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Small text needs this much (WCAG AA). */
export const READABLE = 4.5;

/** Text on a surface, pair by pair, that has to be readable in every theme. */
export const textPairs = (t: Theme): [string, string][] => [
  [t.text, t.panel2],
  [t.muted, t.panel2],
  [t.yellow, t.panel2],
  [t.cyan, t.panel2],
  [t.line, t.yellow],
  [t.line, t.cyan],
  ['#ffffff', t.btn],
];

const readable = (t: Theme) => textPairs(t).every(([a, b]) => contrast(a, b) >= READABLE);

/** All surfaces from the colour of the boxes. */
const surfaces = (panel: string): Partial<Theme> => ({
  bg: mix(panel, '#000000', 0.4),
  bg2: mix(panel, '#000000', 0.2),
  panel,
  panel2: mix(panel, '#ffffff', 0.13),
  panel3: mix(panel, '#ffffff', 0.36),
  line: mix(panel, '#000000', 0.8),
  text: mix(panel, '#ffffff', 0.96),
  muted: mix(panel, '#ffffff', 0.72),
});

/**
 * The look an instance asks for (THEME, THEME_BASE, THEME_PRIMARY, THEME_ACCENT). What can't be used –
 * an unknown name, no #rrggbb, text nobody could read – is told to `warn` and left out.
 */
export function themeFrom(
  env: Record<string, string | undefined>,
  warn: (message: string) => void = () => {},
): Theme {
  const name = (env.THEME || '').trim().toLowerCase();
  const known = Object.hasOwn(THEMES, name);
  if (name && !known)
    warn(
      `THEME=${name} gibt es nicht (${Object.keys(THEMES).join(', ')}) – verwende ${DEFAULT_THEME}`,
    );
  let theme: Theme = THEMES[known ? (name as ThemeId) : DEFAULT_THEME];
  const colours: [string, (c: string) => Partial<Theme>][] = [
    ['THEME_BASE', surfaces],
    ['THEME_PRIMARY', (yellow) => ({ yellow })],
    ['THEME_ACCENT', (cyan) => ({ cyan })],
  ];
  for (const [key, change] of colours) {
    const value = (env[key] || '').trim().toLowerCase();
    if (!value) continue;
    if (!/^#[0-9a-f]{6}$/.test(value)) {
      warn(`${key}=${value} ist keine Farbe wie #12363c und wird ignoriert`);
      continue;
    }
    const next = { ...theme, ...change(value) };
    if (readable(next)) theme = next;
    else warn(`${key}=${value} wird ignoriert: Schrift wäre damit zu schlecht lesbar`);
  }
  return theme;
}

/** The custom properties of public/css/pixel.css for a theme. */
export function themeVars(t: Theme): Record<string, string> {
  const { pattern, ...colours } = t;
  return {
    ...Object.fromEntries(Object.entries(colours).map(([k, v]) => [`--${k}`, v])),
    // for rgba(): the oldest TVs know no color-mix() (docs/dev/old-tvs.md)
    '--line-rgb': channels(t.line).join(', '),
    '--panel-rgb': channels(t.panel).join(', '),
    '--pattern': PATTERNS[pattern][0],
    '--pattern-size': PATTERNS[pattern][1],
  };
}

/** … as a rule that beats the :root of pixel.css, wherever a page loads that. */
export const themeCss = (t: Theme) =>
  `html:root{${Object.entries(themeVars(t))
    .map(([k, v]) => `${k}:${v}`)
    .join(';')}}`;
