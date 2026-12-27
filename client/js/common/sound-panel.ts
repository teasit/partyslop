import { h, clear } from './dom.js';
import { t } from './i18n.js';
import { emojiImg } from './pixel.js';
import { trackName } from './ui.js';
import type { Chip } from './audio.js';
import { dismissOutside } from './popover.js';
import type { VolumeState } from '/shared/protocol.js';
import { MUSIC_GENRES, type MusicGenre } from '/shared/music-genres.js';

export interface SoundPanelOptions {
  /** classes of the 🔊 button (the TV's top bar and the phone's header style it differently) */
  buttonClass?: string;
  /** size of the button's icon */
  size?: number;
  /** show the playing track */
  track?: boolean;
  /** ⏮ ⏭ next to the track: skip through the playlist (only where the music comes from) */
  skip?: boolean;
  /** ⏮ ⏭ only while this says so (a PC that plays: while it picks the tracks itself) */
  canSkip?: () => boolean;
  /** the genres of the menu music, while this says so (only where the music comes from) */
  genres?: () => boolean;
  /** a line under the sliders (the phone: where the sound comes from) */
  note?: string;
  /** after every change the player made (the TV tells the VIP remotes) */
  onChange?: () => void;
}

export interface SoundPanel {
  /** the button with its popover */
  el: HTMLElement;
  /** shows the engine's state again (a game or the remote changed the volume) */
  update(): void;
  close(): void;
}

export type SoundKind = 'music' | 'sfx';

/** What a sound row does: switched by its button, set by its slider (0–100, zero mutes). */
export interface SoundControl {
  toggle(): void;
  setVolume(vol: number): void;
}

/**
 * The music or the sound effects of this screen's engine. A volume of zero mutes; unmuting at
 * zero would stay silent, so it brings the volume back to half.
 */
export function chipSound(audio: Chip, kind: SoundKind): SoundControl & { state(): VolumeState } {
  const music = kind === 'music';
  const muted = () => (music ? audio.musicMuted : audio.sfxMuted);
  const level = () => (music ? audio.musicLevel : audio.sfxLevel);
  const setMuted = (m: boolean) => (music ? audio.setMusicMuted(m) : audio.setSfxMuted(m));
  const setLevel = (v: number) => (music ? audio.setMusicLevel(v) : audio.setSfxLevel(v));
  return {
    state: () => ({ vol: muted() ? 0 : Math.round(level() * 100), muted: muted() }),
    toggle() {
      if (muted() && level() === 0) setLevel(0.5);
      setMuted(!muted());
    },
    setVolume(vol) {
      setLevel(vol / 100);
      if (muted() !== (vol === 0)) setMuted(vol === 0);
    },
  };
}

/**
 * One row of sound settings: label, mute switch, slider and percentage – in the 🔊 popover and,
 * for the TV's sound, in the VIP remote. `show(null)`: nothing to control, the row is disabled.
 */
export function soundRow(kind: SoundKind, ctl: SoundControl) {
  const mute = h('button.btn.ghost.icon.small', {
    type: 'button',
    onclick: () => ctl.toggle(),
  }) as HTMLButtonElement;
  const slider = h('input.music-slider', {
    type: 'range',
    min: '0',
    max: '100',
    step: '10',
    'aria-label': t(`sound.${kind}Volume`),
    oninput: () => {
      const vol = Number(slider.value);
      show({ vol, muted: vol === 0 });
      ctl.setVolume(vol);
    },
  }) as HTMLInputElement;
  const pct = h('span.sound-pct');
  const el = h(
    'div.sound-row',
    h('div.sound-label', emojiImg(kind === 'music' ? '🎵' : '🔔', 16), t(`sound.${kind}`)),
    h('div.sound-ctl', mute, slider, pct),
  );
  function show(s: VolumeState | null) {
    const { vol, muted } = s ?? { vol: 0, muted: true };
    el.classList.toggle('disabled', !s);
    mute.disabled = slider.disabled = !s;
    clear(mute).append(emojiImg(muted ? '🔇' : '🔊', 18));
    mute.title = t(`sound.${kind}${muted ? 'Unmute' : 'Mute'}`);
    mute.setAttribute('aria-label', mute.title);
    slider.value = String(vol);
    slider.style.setProperty('--fill', `${vol}%`);
    pct.textContent = s ? `${vol}%` : '–';
  }
  return { el, slider, show };
}

/**
 * The genres of the menu music, each with a tick – in the 🔊 popover and, for the TV's music, in the
 * VIP remote. The last one ticked can't be unticked (for silence there is the mute switch).
 * `show(null)`: nothing to control, the picker is hidden.
 */
export function genrePicker(onPick: (genre: MusicGenre, on: boolean) => void) {
  let ticked: readonly MusicGenre[] = [];
  const boxes = MUSIC_GENRES.map((genre) => {
    const el = h(
      'button.check.sound-genre',
      {
        type: 'button',
        role: 'checkbox',
        'data-genre': genre,
        onclick: () => {
          const on = !ticked.includes(genre);
          show(on ? [...ticked, genre] : ticked.filter((g) => g !== genre));
          onPick(genre, on);
        },
      },
      h('span.box'),
      h('span', t(`music.genres.${genre}`)),
    ) as HTMLButtonElement;
    return { genre, el };
  });
  const el = h(
    'div.sound-genres.hidden',
    { role: 'group', 'aria-label': t('music.menuGenres') },
    h('div.sound-label', emojiImg('🎶', 16), t('music.menuGenres')),
    h('div.sound-genre-grid', ...boxes.map((b) => b.el)),
  );
  function show(genres: readonly MusicGenre[] | null) {
    el.classList.toggle('hidden', !genres);
    ticked = genres ?? [];
    for (const { genre, el: box } of boxes) {
      const on = ticked.includes(genre);
      box.classList.toggle('on', on);
      box.setAttribute('aria-checked', String(on));
      box.disabled = on && ticked.length === 1;
    }
  }
  return { el, show };
}

/**
 * The one 🔊 button of a screen: a popover with a slider for the music and one for the sound
 * effects, each with its mute switch – the same on the TV and on the phone. A slider at zero
 * mutes; unmuting a slider at zero brings it back to half.
 *
 * The popover is fixed to the window and placed next to the button when it opens, so it also
 * fits a phone's sideways header (a column that scrolls).
 */
export function soundButton(audio: Chip, o: SoundPanelOptions = {}): SoundPanel {
  const size = o.size ?? 28;
  const changed = () => {
    update();
    o.onChange?.();
  };

  const row = (kind: SoundKind) => {
    const ctl = chipSound(audio, kind);
    const r = soundRow(kind, {
      toggle: () => {
        audio.unlock();
        ctl.toggle();
        changed();
      },
      setVolume: (vol) => {
        audio.unlock();
        ctl.setVolume(vol);
        changed();
      },
    });
    return { el: r.el, show: () => r.show(ctl.state()) };
  };

  const music = row('music');
  const sfx = row('sfx');
  const genres = genrePicker((genre, on) => {
    audio.unlock();
    audio.setGenre(genre, on);
    changed();
  });

  const trackEl = h('span.sound-track-name');
  const skipBtn = (dir: 1 | -1, emoji: string, label: string) =>
    h(
      'button.btn.ghost.icon.small',
      {
        type: 'button',
        title: label,
        'aria-label': label,
        onclick: () => {
          audio.unlock();
          audio.skipTrack(dir);
        },
      },
      emojiImg(emoji, 18),
    );
  const prev = o.skip ? skipBtn(-1, '⏮', t('music.prev')) : null;
  const next = o.skip ? skipBtn(1, '⏭', t('music.next')) : null;
  const skipRow = prev && next ? h('div.sound-skip', prev, next) : null;
  const trackRow = o.track
    ? h(
        'div.sound-track',
        emojiImg('🎶', 18),
        h('div.sound-track-text', h('div.sound-track-label', t('music.nowPlaying')), trackEl),
        skipRow,
      )
    : null;

  const pop = h(
    'div.panel.sound-pop.hidden',
    { role: 'dialog', 'aria-label': t('sound.title') },
    trackRow,
    music.el,
    sfx.el,
    genres.el,
    o.note ? h('div.sound-note', o.note) : null,
  );
  const button = h(`button.sound-btn${o.buttonClass ? `.${o.buttonClass}` : ''}`, {
    type: 'button',
    'aria-haspopup': 'dialog',
    'aria-expanded': 'false',
    onclick: () => {
      audio.unlock();
      toggle();
    },
  });
  const el = h('div.sound-wrap', button, pop);

  function place() {
    const r = button.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const gap = 8;
    const w = pop.offsetWidth;
    const ph = pop.offsetHeight;
    // below the button, its right edge at the button's – a sideways phone's header is a column on
    // the left: there it opens to the right of the button
    const beside = r.right < vw / 3 && r.bottom + ph + gap > vh;
    let left = beside ? r.right + gap : r.right - w;
    let top = beside ? r.top : r.bottom + gap;
    left = Math.max(gap, Math.min(vw - w - gap, left));
    top = Math.max(gap, Math.min(vh - ph - gap, top));
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  }

  function toggle(open = pop.classList.contains('hidden')) {
    pop.classList.toggle('hidden', !open);
    setOpen(open);
    button.setAttribute('aria-expanded', String(open));
    if (open) {
      update();
      place();
    }
  }

  // the icon is only swapped when it changes: a new <img> under the pointer between pointerdown
  // and pointerup swallows the click (the first click unlocks audio, which starts the music)
  let shownOff: boolean | null = null;
  function update() {
    const off = audio.musicMuted && audio.sfxMuted;
    if (off !== shownOff) clear(button).append(emojiImg(off ? '🔇' : '🔊', size));
    shownOff = off;
    button.classList.toggle('off', off);
    button.title = t(off ? 'sound.titleOff' : 'sound.title');
    button.setAttribute('aria-label', button.title);
    music.show();
    sfx.show();
    genres.show(o.genres?.() ? audio.genres : null);
    skipRow?.classList.toggle('hidden', !!o.canSkip && !o.canSkip());
    trackEl.textContent = trackName(audio.currentTrack);
    if (prev && next) prev.disabled = next.disabled = !audio.canSkip;
  }

  // a click anywhere else (the host screen's iframe too) or Escape closes it; the window changing
  // size moves it along
  const setOpen = dismissOutside([el], () => toggle(false));
  window.addEventListener('resize', () => {
    if (!pop.classList.contains('hidden')) place();
  });
  audio.onVolumeChange(update);
  audio.onTrackChange(update);
  update();

  return { el, update, close: () => toggle(false) };
}
