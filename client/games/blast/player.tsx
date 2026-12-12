import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useSignal } from '@preact/signals';
import { wheelScrollsX } from '/js/common/dom.js';
import { useCss, screenRouter } from '/js/common/ui.js';
import { joystick, padButton } from '/js/common/controller/index.js';
import { pingMeter } from '/js/common/ping.js';
import { screen, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, Face, IconText, PlayerIntro, useMount, useWidget } from '/js/ui/components.js';
import { useController, useListener, usePadSession } from '/js/ui/pad.js';
import type { BlastPlayerEvent, BlastPlayerView, BlastTypes, Kit } from '/shared/games/blast.js';
import { ItemIcon } from './host.js';
import { itemCanvas } from './sprites.js';
import type { PlayerApi } from '/js/common/api.js';
import { fmtClock } from '/shared/clock.js';

type Api = PlayerApi<BlastTypes>;
type View = BlastPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/blast/blast.css');

/**
 * Phone of Bombenstimmung: a game pad (stick, bomb, detonator) – the arena is on the TV. The phone
 * shows the own kit and the ping, buzzes on explosions nearby, sends emotes (shown over the own
 * head on the TV) and turns into the ghost pad once its player is out. ⚙: the size of the pad
 * and which hand holds the stick (kept on the phone).
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, BlastPlayerEvent>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play), watch: screen(Watch), break: screen(Break) },
    { cls: 'blast-p' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <PlayerIntro
      game="blast"
      rules={[1, 2, ...(d.ghosts ? [5] : [])].map((n) => t(`blast.intro.rule${n}`))}
      landscape
    />
  );
}

function KitChips({ kit }: { kit: Kit }) {
  return (
    <>
      <span class="chip bl-kit">
        <ItemIcon kind="bomb" />
        {`×${kit.bombs}`}
      </span>
      <span class="chip bl-kit">
        <ItemIcon kind="range" />
        {`×${kit.range}`}
      </span>
      {kit.speed > 0 && (
        <span class="chip bl-kit">
          <ItemIcon kind="speed" />
          {`×${kit.speed}`}
        </span>
      )}
      {(['boots', 'fuse', 'pierce', 'bubble'] as const).map(
        (k) =>
          kit[k] && (
            <span class="chip bl-kit">
              <ItemIcon kind={k} />
            </span>
          ),
      )}
    </>
  );
}

// ------------------------------------------------------------------ pad settings

type Size = 's' | 'm' | 'l';
interface PadPrefs {
  size: Size;
  lefty: boolean;
}
const PREFS_KEY = 'blast.pad';
/** the emote cooldown of the game (server/games/blast emoteCooldown) */
const EMOTE_CD = 5000;

function loadPrefs(): PadPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    return { size: ['s', 'm', 'l'].includes(p.size) ? p.size : 'm', lefty: !!p.lefty };
  } catch {
    return { size: 'm', lefty: false };
  }
}

function savePrefs(p: PadPrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    /* private mode */
  }
}

/** The ⚙ panel: three sizes and the hand for the stick. */
function Settings({
  api,
  prefs,
  set,
  open,
  close,
}: {
  api: Api;
  prefs: PadPrefs;
  set: (p: PadPrefs) => void;
  open: boolean;
  close: () => void;
}) {
  const { t } = api;
  const opt = (on: boolean, label: string, next: PadPrefs) => (
    <button
      class={on ? 'bl-opt on' : 'bl-opt'}
      onClick={(e) => {
        e.stopPropagation();
        savePrefs(next);
        set(next);
      }}
    >
      {label}
    </button>
  );
  return (
    <div class={open ? 'bl-settings' : 'bl-settings hidden'}>
      <div class="bl-set-title">{t('blast.player.settings')}</div>
      <div class="bl-set-label">{t('blast.player.size')}</div>
      <div class="bl-set-row">
        {(['s', 'm', 'l'] as const).map((z) =>
          opt(prefs.size === z, t(`blast.player.size_${z}`), { ...prefs, size: z }),
        )}
      </div>
      <div class="bl-set-label">{t('blast.player.hand')}</div>
      <div class="bl-set-row">
        {opt(!prefs.lefty, t('blast.player.righty'), { ...prefs, lefty: false })}
        {opt(prefs.lefty, t('blast.player.lefty'), { ...prefs, lefty: true })}
      </div>
      <button class="bl-opt bl-set-close" onClick={close}>
        {t('blast.player.close')}
      </button>
    </div>
  );
}

function EmoteBtn({ node, onClick }: { node: HTMLElement; onClick: () => void }) {
  const [el] = useState(node);
  return <button class="bl-emote-btn" onClick={onClick} ref={useMount<HTMLButtonElement>(el)} />;
}

/** The emotes of the server at the bottom of the pad; after one, all wait out the cooldown. */
function EmoteStrip({ api }: { api: Api }) {
  const list = api.emotes();
  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => wheelScrollsX(strip.current!), []);
  const until = useRef(0);
  // a new number restarts the cooldown animation (a new element)
  const [cool, setCool] = useState(0);
  useEffect(() => {
    if (!cool) return;
    const id = setTimeout(() => setCool(0), EMOTE_CD);
    return () => clearTimeout(id);
  }, [cool]);
  return (
    <div
      key={cool}
      class={`bl-emotes${list.length ? '' : ' hidden'}${cool ? ' cool' : ''}`}
      ref={strip}
    >
      {list.map((e) => (
        <EmoteBtn
          node={api.emoteImg(e, 32)}
          onClick={() => {
            const now = Date.now();
            if (now < until.current) return;
            until.current = now + EMOTE_CD;
            api.emote(e.id);
            api.vibrate(8);
            setCool((n) => n + 1);
          }}
        />
      ))}
    </div>
  );
}

function Play({ data: x, api }: Props<'play'>) {
  const { t, vibrate } = api;
  const [prefs, setPrefs] = useState(loadPrefs);
  const [open, setOpen] = useState(false);
  const stick = useWidget(() => joystick({ label: t('blast.player.stick') }));
  const bomb = useWidget(() =>
    padButton({ label: t('blast.player.bomb'), class: 'bl-bomb' }, api.emojiImg('💣', 52)),
  );
  const fuse = useWidget(() =>
    padButton({ label: t('blast.player.fuse'), class: 'bl-fuse' }, itemIcon('fuse', 3)),
  );
  const ping = useWidget(
    () => pingMeter(api),
    (m) => m.stop(),
  );
  const pad = useRef<HTMLDivElement>(null);
  const left = useMount<HTMLDivElement>(stick);
  const right = useRef<HTMLDivElement>(null);
  const hudRow = useMount<HTMLDivElement>(ping.el, true);
  useLayoutEffect(() => {
    right.current!.append(fuse, bomb);
  }, []);
  usePadSession(pad);
  useListener(bomb, 'press', () => vibrate(12));
  useListener(fuse, 'press', () => vibrate(12));
  useController(() => ({
    send: (s) => api.send({ a: 'pad', ...s }),
    stick,
    buttons: [
      { el: bomb, bit: 0, key: ' ' },
      { el: fuse, bit: 1, key: 'f' },
    ],
  }));
  useLayoutEffect(() => {
    stick.setAttribute('radius', String({ s: 56, m: 66, l: 78 }[prefs.size]));
  }, [prefs.size]);

  // the bomb button: a gift for a ghost (once), nothing for players who are out
  const ghostPad = !x.alive && x.ghost;
  useLayoutEffect(() => {
    bomb.replaceChildren(ghostPad ? api.emojiImg('🎁', 48) : api.emojiImg('💣', 52));
    bomb.setAttribute('label', ghostPad ? t('blast.player.gift') : t('blast.player.bomb'));
  }, [ghostPad]);
  // nothing to press once the arena is decided
  useLayoutEffect(() => {
    bomb.classList.toggle('hidden', x.over || (!x.alive && !(ghostPad && x.gift)));
    fuse.classList.toggle('hidden', x.over || !x.alive || !x.kit.fuse);
  }, [x]);

  // the countdown, the clock and the curse (signals: no re-render every 200 ms)
  const count = useSignal<string | null>(null);
  const clock = useSignal('');
  const hot = useSignal(false);
  const curse = useSignal<string | null>(null);
  const cur = useRef(x);
  cur.current = x;
  useLayoutEffect(() => {
    const step = () => {
      const c = cur.current;
      const now = api.serverNow();
      const toGo = c.goAt - now;
      count.value = toGo > 0 ? String(Math.ceil(toGo / 1000)) : null;
      clock.value = fmtClock(Math.max(0, c.endsAt - now));
      hot.value = now >= c.suddenAt;
      const cLeft = Math.ceil((c.curseUntil - now) / 1000);
      curse.value =
        c.curse && cLeft > 0 && c.alive ? `${t(`blast.curse.${c.curse}`)} ${cLeft}s` : null;
    };
    const loop = setInterval(step, 200);
    return () => clearInterval(loop);
  }, []);

  const [toast, setToast] = useState<{ text: string; cls: string; on: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const say = (text: string, cls = '') => {
    setToast({ text, cls, on: true });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast((o) => o && { ...o, on: false }), 1800);
  };
  useGameEvent<BlastPlayerEvent>((e) => {
    // (the ticks are for bots – the arena is on the TV)
    if (e.e === 'near') vibrate(30);
    else if (e.e === 'out') {
      vibrate([220, 80, 220]);
      say(
        e.by
          ? t('blast.player.outBy', { name: api.player(e.by).name })
          : e.how === 'wall'
            ? t('blast.player.outWall')
            : e.how === 'sleep'
              ? t('blast.player.outSleep')
              : t('blast.player.outSelf'),
        'bad',
      );
    } else if (e.e === 'kill') {
      vibrate([40, 40, 40]);
      say(t('blast.player.kill', { name: api.player(e.pid).name }), 'good');
    } else if (e.e === 'pickup') {
      vibrate(20);
      say(
        e.curse ? t(`blast.curse.${e.curse}`) : t(`blast.item.${e.kind}`),
        e.curse ? 'bad' : 'good',
      );
    } else if (e.e === 'pop') {
      vibrate(120);
      say(t('blast.player.pop'), 'bad');
    }
  });

  let msg = '';
  if (x.over && x.place === 1) msg = t('blast.player.won');
  else if (!x.alive) {
    const why = x.by ? t('blast.player.outBy', { name: api.player(x.by).name }) : '';
    msg = [
      why || t('blast.player.out'),
      x.place ? t('blast.player.place', { n: x.place }) : '',
      ghostPad && !x.over ? t(x.gift ? 'blast.player.ghost' : 'blast.player.ghostUsed') : '',
    ]
      .filter(Boolean)
      .join(' · ');
  } else if (x.over) msg = x.place ? t('blast.player.place', { n: x.place }) : '';
  const padCls = `bl-pad size-${prefs.size}${prefs.lefty ? ' lefty' : ''}${ghostPad ? ' ghost' : ''}${x.alive ? '' : ' out'}`;
  return (
    <div class={padCls} ref={pad}>
      <div class="bl-hud">
        <div class="bl-hud-l">
          <span class="chip bl-badge" style={{ '--tc': x.team?.color || 'transparent' }}>
            <IconText
              text={
                x.arenas > 1
                  ? t('blast.player.arena', { name: x.arenaName })
                  : x.final
                    ? '🏆'
                    : `${x.round}/${x.rounds}`
              }
            />
          </span>
        </div>
        <div class="bl-hud-c">
          <div class="bl-hud-row" ref={hudRow}>
            <span class={hot.value ? 'chip bl-pclock hot' : 'chip bl-pclock'}>
              <Emoji e="⏱" size={14} cls="inline" /> <span>{clock}</span>
            </span>
          </div>
          <div class="bl-kitbox">{x.alive && <KitChips kit={x.kit} />}</div>
          <span class={curse.value ? 'chip bl-curse' : 'chip bl-curse hidden'}>
            {curse.value ?? ''}
          </span>
        </div>
        <div class="bl-hud-r">
          <button
            class="chip bl-gear"
            aria-label={t('blast.player.settings')}
            onClick={() => setOpen((o) => !o)}
          >
            <Emoji e="⚙️" size={22} />
          </button>
          <Face p={api.player(x.me)} size={30} />
        </div>
      </div>
      <div class={msg ? `bl-status${x.over && x.place === 1 ? ' won' : ''}` : 'bl-status hidden'}>
        <IconText text={msg} />
      </div>
      <div class="bl-left" ref={left} />
      <div class="bl-right" ref={right} />
      <EmoteStrip api={api} />
      <div class={count.value ? 'bl-pcount' : 'bl-pcount hidden'}>{count.value ?? ''}</div>
      <div class={toast ? `bl-toast${toast.on ? ' show' : ''} ${toast.cls}` : 'bl-toast'}>
        {toast && <IconText text={toast.text} />}
      </div>
      <Settings api={api} prefs={prefs} set={setPrefs} open={open} close={() => setOpen(false)} />
      {matchMedia('(pointer: fine)').matches && <div class="bl-keys">{t('blast.player.keys')}</div>}
    </div>
  );
}

/** An item tile for a pad button (made once, outside of rendering). */
function itemIcon(kind: Parameters<typeof itemCanvas>[0], k = 2): HTMLCanvasElement {
  const c = itemCanvas(kind, k);
  c.className = 'bl-icon';
  return c;
}

function Watch({ data: d, api }: Props<'watch'>) {
  const { t } = api;
  return (
    <div class="p-center bl-pwatch">
      <Emoji e="📺" size={72} />
      <div class="qp-big">
        {t(d.reason === 'final' ? 'blast.player.watchFinal' : 'blast.player.watchLate')}
      </div>
    </div>
  );
}

function Break({ data: d, api }: Props<'break'>) {
  const { t } = api;
  return (
    <div class="p-center bl-pbreak">
      {d.place != null && d.place > 0 && (
        <>
          <div class="qp-big">
            {d.place === 1 ? (
              <Emoji e="🏆" size={16} cls="inline" />
            ) : (
              t('blast.player.place', { n: d.place })
            )}
          </div>
          <div class="big bl-ppts">{t('blast.player.pts', { n: d.pts })}</div>
        </>
      )}
      <div class="muted">{t('blast.player.total', { n: d.total, rank: d.rank })}</div>
      {d.move === 'up' && <div class="bl-pmove up">{t('blast.player.up')}</div>}
      {d.move === 'down' && <div class="bl-pmove down">{t('blast.player.down')}</div>}
      {d.next === 'final' && (
        <div class="bl-pmove">
          <IconText text={t(d.finalist ? 'blast.player.finalist' : 'blast.player.notFinalist')} />
        </div>
      )}
      {d.next === 'end' && <div class="muted">{t('blast.player.end')}</div>}
    </div>
  );
}
