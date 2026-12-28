/**
 * The lobby's controls, for every screen that has them: the TV lobby (js/host/lobby.tsx) and the
 * owner's remote on the phone (js/player/remote.tsx). A new lobby option is added here, once.
 * `send` takes the lobby command (the remote wraps it, the TV clicks).
 *
 * Components, so a room message changes the buttons in place: a button that is replaced between
 * pointerdown and pointerup swallows the click.
 */
import { render, type ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { clear, h } from '../common/dom.js';
import { t } from '../common/i18n.js';
import { initialValues, settingsForm, settingsValid } from '../common/settings.js';
import { confirmBtn } from '../common/ui.js';
import { Emoji } from './components.js';
import {
  nextRating,
  RATING_EMOJI,
  type HostRoomMsg,
  type HostToServer,
  type ModeratorInfo,
  type ModeratorPrefs,
  type RoomPlayer,
  type SchemaField,
  type Settings,
  type SettingsMsg,
} from '/shared/protocol.js';

export type LobbySend = (cmd: HostToServer) => void;
/** What the controls show: the TV's room message has it, the remote's in `vip`. */
export type LobbyState = Pick<
  HostRoomMsg,
  'rating' | 'ratingFloor' | 'newProfiles' | 'locked' | 'discord' | 'moderator' | 'partySetup'
>;

// ---------------------------------------------------------------- switches

/** Icon + label (it says what the button is), the colour says the state, the title explains it. */
function Switch({
  icon,
  label,
  title,
  look = 'ghost',
  pressed,
  onClick,
}: {
  icon: string;
  label: string;
  title?: string;
  look?: 'ghost' | 'cyan' | 'yellow';
  pressed?: boolean;
  onClick: () => void;
}) {
  return (
    <button class={`btn small ${look}`} title={title} aria-pressed={pressed} onClick={onClick}>
      <Emoji e={icon} size={20} />
      <span class="lobby-action-label">{label}</span>
    </button>
  );
}

/**
 * The lobby's options: new code (and what the screen adds), Discord, AI moderator, rating, new
 * profiles, lock, Slop-Party.
 */
export function LobbySwitches({
  lobby,
  send,
  onModerator,
  children,
}: {
  lobby: LobbyState;
  send: LobbySend;
  onModerator: () => void;
  children?: ComponentChildren;
}) {
  const { rating, ratingFloor, discord, newProfiles } = lobby;
  const party = lobby.partySetup.on;
  // 18+ (default) → SFW → kids; a VIP the admin limited to SFW only switches between the last two
  const next = nextRating(rating, ratingFloor);
  return (
    <>
      <Switch icon="🔀" label={t('lobby.newCode')} onClick={() => send({ t: 'newCode' })} />
      {children}
      {discord && (
        <Switch
          icon="📣"
          label={t('lobby.discordShow')}
          title={t(discord.hidden ? 'lobby.discordOff' : 'lobby.discordOn')}
          look={discord.hidden ? 'ghost' : 'cyan'}
          pressed={!discord.hidden}
          onClick={() => send({ t: 'discord', hidden: !discord.hidden })}
        />
      )}
      <ModeratorSwitch info={lobby.moderator} label={t('lobby.moderator')} onClick={onModerator} />
      {/* a VIP marked as a kid: always kids */}
      {ratingFloor !== 'kids' && (
        <Switch
          icon={RATING_EMOJI[rating]}
          label={t(`lobby.ratingMode.${rating}`)}
          title={`${t(`lobby.rating.${rating}`)} – ${t('lobby.rating.tapFor', {
            name: t(`lobby.ratingName.${next}`),
          })}`}
          look={({ adult: 'cyan', sfw: 'ghost', kids: 'yellow' } as const)[rating]}
          onClick={() => send({ t: 'rating', rating: next })}
        />
      )}
      {/* off (default): existing profiles and guests only */}
      <Switch
        icon="🆕"
        label={t('lobby.newProfiles')}
        title={t(newProfiles ? 'lobby.newProfilesOn' : 'lobby.newProfilesOff')}
        look={newProfiles ? 'cyan' : 'ghost'}
        pressed={newProfiles}
        onClick={() => send({ t: 'newProfiles', on: !newProfiles })}
      />
      <LockSwitch locked={lobby.locked} send={send} />
      {/* several games in a row (./party.tsx) */}
      <Switch
        icon="🏆"
        label={t('party.mode')}
        title={t(party ? 'party.modeOn' : 'party.modeOff')}
        look={party ? 'cyan' : 'ghost'}
        pressed={party}
        onClick={() => send({ t: 'party', a: 'setup', on: !party })}
      />
    </>
  );
}

/** 🔒 nobody new may join. The remote has it during a game, too. */
export function LockSwitch({ locked, send }: { locked: boolean; send: LobbySend }) {
  return (
    <Switch
      icon="🔒"
      label={t('lobby.lock')}
      title={t(locked ? 'lobby.lockOn' : 'lobby.lockOff')}
      look={locked ? 'yellow' : 'ghost'}
      pressed={locked}
      onClick={() => send({ t: 'lock', on: !locked })}
    />
  );
}

/** A switch of one screen only (the TV: copy the link). */
export const ExtraSwitch = Switch;

/** 🎙️ opens the moderator's settings (nothing without a server that has one). */
export function ModeratorSwitch({
  info,
  label = t('moderator.title'),
  onClick,
}: {
  info: ModeratorInfo | undefined;
  label?: string;
  onClick: () => void;
}) {
  if (!info) return null;
  return (
    <Switch
      icon="🎙️"
      label={label}
      title={t('moderator.title')}
      look={info.prefs.on ? 'cyan' : 'ghost'}
      pressed={info.prefs.on}
      onClick={onClick}
    />
  );
}

// ------------------------------------------------------------ AI moderator

/** One setting: its label and the choices, the current one lit. */
function Choices<T>({
  label,
  now,
  options,
  onPick,
}: {
  label: string;
  now: T;
  options: [T, string][];
  onPick: (v: T) => void;
}) {
  return (
    <div class="mod-row">
      <div class="mod-label">{label}</div>
      <div class="row wrap">
        {options.map(([v, name]) => (
          <button class={`btn small ${v === now ? 'cyan' : 'ghost'}`} onClick={() => onPick(v)}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The AI moderator's settings (a modal on the TV, a submenu of the remote). */
export function ModeratorPanel({ info, send }: { info: ModeratorInfo; send: LobbySend }) {
  const p = info.prefs;
  const set = (prefs: Partial<ModeratorPrefs>) => send({ t: 'moderator', prefs });
  const style = useRef<HTMLTextAreaElement>(null);
  const saved = useRef(p.style);
  saved.current = p.style;
  // another screen changed the wish: show it – unless it is being typed right now
  useEffect(() => {
    const el = style.current!;
    if (document.activeElement !== el) el.value = p.style;
  }, [p.style]);
  // closed with a wish typed but not confirmed yet: it is kept
  useEffect(() => {
    const el = style.current!;
    return () => {
      if (el.value !== saved.current) set({ style: el.value });
    };
  }, []);
  const onOff: [boolean, string][] = [
    [true, t('moderator.on')],
    [false, t('moderator.off')],
  ];
  return (
    <>
      <div class="muted">{t('moderator.intro')}</div>
      {info.limited && <div class="warn">{t('moderator.limited')}</div>}
      <Choices
        label={t('moderator.title')}
        now={p.on}
        options={onOff}
        onPick={(on) => set({ on })}
      />
      <Choices
        label={t('moderator.mood')}
        now={p.mood}
        options={info.moods.map((m) => [m.id, m.name])}
        onPick={(mood) => set({ mood })}
      />
      <Choices
        label={t('moderator.talk')}
        now={p.talk}
        options={[1, 2, 3].map((n) => [n, t(`moderator.talkLevels.${n}`)])}
        onPick={(talk) => set({ talk })}
      />
      {info.voices ? (
        <Choices
          label={t('moderator.voice')}
          now={p.voice}
          options={info.voices.map((v) => [v, v])}
          onPick={(voice) => set({ voice })}
        />
      ) : (
        info.speech !== 'local' && (
          <div class="muted">
            {t(info.speech === 'browser' ? 'moderator.browserVoice' : 'moderator.noVoice')}
          </div>
        )
      )}
      {info.localVoices.length > 0 && (
        <Choices
          label={t('moderator.localVoices')}
          now={p.voice}
          options={info.localVoices.map((c) => [c.id, c.name])}
          onPick={(voice) => set({ voice })}
        />
      )}
      {/* without any voice the bubble is all there is – no switch then */}
      {info.speech !== 'off' && (
        <Choices
          label={t('moderator.subtitles')}
          now={p.subtitles}
          options={onOff}
          onPick={(subtitles) => set({ subtitles })}
        />
      )}
      {info.speech === 'browser' && !p.subtitles && (
        <div class="warn">{t('moderator.subtitlesHint')}</div>
      )}
      <div class="mod-row">
        <div class="mod-label">{t('moderator.style')}</div>
        <textarea
          class="input mod-style"
          ref={style}
          maxLength={300}
          rows={2}
          placeholder={t('moderator.stylePlaceholder')}
          spellcheck
          onChange={(e) => set({ style: e.currentTarget.value })}
        />
      </div>
      <button
        class="btn yellow mod-test"
        disabled={!p.on || info.limited}
        onClick={() => {
          set({ style: style.current!.value });
          send({ t: 'moderatorTest' });
        }}
      >
        <Emoji e="🎙️" size={20} /> {t('moderator.test')}
      </button>
    </>
  );
}

// ------------------------------------------------------------------- teams

/** Teams or free-for-all (games that offer both), how many teams, shuffle. */
export function TeamTools({ teams, send }: { teams: HostRoomMsg['teams']; send: LobbySend }) {
  if (!teams) return null;
  const count = (d: number, sign: string, end: number) => (
    <button
      class="btn ghost icon small"
      disabled={teams.count === end}
      onClick={() => send({ t: 'teamCount', n: teams.count + d })}
    >
      {sign}
    </button>
  );
  return (
    <>
      {teams.optional && (
        <div class="stepper wrap">
          {[false, true].map((on) => (
            <button
              class={`btn small ${teams.enabled === on ? 'selected' : 'ghost'}`}
              onClick={() => send({ t: 'teamMode', on })}
            >
              {t(on ? 'lobby.modeTeams' : 'lobby.modeFfa')}
            </button>
          ))}
        </div>
      )}
      {teams.enabled && teams.min !== teams.max && (
        <div class="stepper">
          {count(-1, '−', teams.min)}
          <span class="val">{t('lobby.teamCount', { n: teams.count })}</span>
          {count(1, '+', teams.max)}
        </div>
      )}
      {teams.enabled && (
        <button class="btn ghost small" onClick={() => send({ t: 'shuffleTeams' })}>
          <Emoji e="🎲" size={18} /> {t('lobby.shuffleTeams')}
        </button>
      )}
    </>
  );
}

// ----------------------------------------------------------------- players

/**
 * The ✕ in the players' rows: a bot goes at once, a person is signed out after a second click. One
 * button per player, also when the row is drawn anew between the two clicks – a new button would
 * ask "Sicher?" again.
 */
export function kickButtons(send: LobbySend): (p: RoomPlayer) => HTMLElement {
  const buttons = new Map<string, HTMLElement>();
  return (p) => {
    let b = buttons.get(p.id);
    if (!b) {
      b = p.bot
        ? h(
            'button.btn.ghost.small.kick',
            { onclick: () => send({ t: 'removeBot', id: p.id }) },
            '✕',
          )
        : confirmBtn('btn.ghost.small.kick', '✕', () => send({ t: 'kick', id: p.id }));
      buttons.set(p.id, b);
    }
    b.title = t('lobby.kickPlayer', { name: p.name });
    b.setAttribute('aria-label', b.title);
    return b;
  };
}

// ---------------------------------------------------------- game settings

/** Draws a control of this file into an element of an imperative screen (again: updates it). */
export const draw = (el: HTMLElement, node: ComponentChildren) => render(node, el);

/**
 * The settings of the games as the room has them. A change goes to the room at once, which keeps it
 * and shows it on the other screens ({ t: 'setValues' }) – whoever starts the game starts it with
 * what all of them show.
 */
export function gameSettings(send: LobbySend, { click }: { click?: () => void } = {}) {
  const known = new Map<string, { schema: SchemaField[]; values: Settings }>();
  const ask = (gameId: string) => send({ t: 'settings', gameId });
  return {
    values: (gameId: string): Settings | undefined => known.get(gameId)?.values,
    /** can the game start with them? */
    valid(gameId: string) {
      const s = known.get(gameId);
      return !!s && settingsValid(s.schema, s.values);
    },
    /** Draws the form (asks the room first, `onSettings` brings it); `onChange`: may it start now? */
    form(el: HTMLElement, gameId: string, onChange: () => void) {
      const s = known.get(gameId);
      if (!s) {
        ask(gameId);
        clear(el).append(h('div.muted.blink', t('common.loading')));
        return;
      }
      settingsForm(el, gameId, s.schema, s.values, {
        click,
        onChange: () => {
          send({ t: 'setValues', gameId, values: s.values });
          onChange();
        },
      });
    },
    /** the room's settings arrived (asked for, or changed on another screen) */
    onSettings(m: Omit<SettingsMsg, 't'>) {
      known.set(m.gameId, { schema: m.schema, values: initialValues(m.schema, m.values) });
    },
    /** other content is offered now (a download, another rating): ask again when it is needed */
    changed(gameId: string, shown: boolean) {
      if (shown) ask(gameId);
      else known.delete(gameId);
    },
    /** another rating: every game offers and selects other content */
    forget: () => known.clear(),
  };
}
