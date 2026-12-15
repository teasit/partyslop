import { h, clear } from './dom.js';
import { t } from './i18n.js';
import { emojiImg } from './pixel.js';
import { trackName } from './ui.js';
import type { Chip } from './audio.js';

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

  const row = (kind: 'music' | 'sfx') => {
    const muted = () => (kind === 'music' ? audio.musicMuted : audio.sfxMuted);
    const level = () => (kind === 'music' ? audio.musicLevel : audio.sfxLevel);
    const setMuted = (m: boolean) =>
      kind === 'music' ? audio.setMusicMuted(m) : audio.setSfxMuted(m);
    const setLevel = (v: number) =>
      kind === 'music' ? audio.setMusicLevel(v) : audio.setSfxLevel(v);
    const mute = h('button.btn.ghost.icon.small', {
      type: 'button',
      onclick: () => {
        audio.unlock();
        // unmuting with the slider at zero would stay silent: bring the volume back up
        if (muted() && level() === 0) setLevel(0.5);
        setMuted(!muted());
        changed();
      },
    });
    const slider = h('input.music-slider', {
      type: 'range',
      min: '0',
      max: '100',
      step: '10',
      'aria-label': t(`sound.${kind}Volume`),
      oninput: () => {
        audio.unlock();
        const v = Number(slider.value);
        setLevel(v / 100);
        if (muted() !== (v === 0)) setMuted(v === 0);
        changed();
      },
    }) as HTMLInputElement;
    const pct = h('span.sound-pct');
    const el = h(
      'div.sound-row',
      h('div.sound-label', emojiImg(kind === 'music' ? '🎵' : '🔔', 16), t(`sound.${kind}`)),
      h('div.sound-ctl', mute, slider, pct),
    );
    const show = () => {
      const p = muted() ? 0 : Math.round(level() * 100);
      clear(mute).append(emojiImg(muted() ? '🔇' : '🔊', 18));
      mute.title = t(`sound.${kind}${muted() ? 'Unmute' : 'Mute'}`);
      mute.setAttribute('aria-label', mute.title);
      slider.value = String(p);
      slider.style.setProperty('--fill', `${p}%`);
      pct.textContent = `${p}%`;
    };
    return { el, show };
  };

  const music = row('music');
  const sfx = row('sfx');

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
    skipRow?.classList.toggle('hidden', !!o.canSkip && !o.canSkip());
    trackEl.textContent = trackName(audio.currentTrack);
    if (prev && next) prev.disabled = next.disabled = !audio.canSkip;
  }

  // a click anywhere else or Escape closes it; the window changing size moves it along
  document.addEventListener('pointerdown', (e) => {
    if (!el.contains(e.target as Node)) toggle(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') toggle(false);
  });
  window.addEventListener('resize', () => {
    if (!pop.classList.contains('hidden')) place();
  });
  audio.onVolumeChange(update);
  audio.onTrackChange(update);
  update();

  return { el, update, close: () => toggle(false) };
}
