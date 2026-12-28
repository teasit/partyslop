import { useEffect, useState } from 'preact/hooks';
import type { ApiCall } from '../common/api.js';
import { h, toast } from '../common/dom.js';
import { fmt, t } from '../common/i18n.js';
import { emojiImg } from '../common/pixel.js';
import { draw } from '../ui/lobby.js';
import { OWN_LIMITS, OWN_MODELS, type OwnKey, type OwnKeysInfo } from '/shared/protocol.js';

/** Where a key is made. */
const LINKS: Record<OwnKey, string> = {
  anthropic: 'https://platform.claude.com/settings/keys',
  openai: 'https://platform.openai.com/api-keys',
  google: 'https://console.cloud.google.com/google/maps-apis/credentials',
};

/** One key: typed in, or its last characters with a button that removes it. */
function KeyRow({
  which,
  hint,
  call,
  onInfo,
}: {
  which: OwnKey;
  hint: string | null;
  call: ApiCall;
  onInfo: (i: OwnKeysInfo) => void;
}) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async (method: 'PUT' | 'DELETE') => {
    setBusy(true);
    setError('');
    const r = await call(
      method,
      `/api/host/keys/${which}`,
      method === 'PUT' ? { key: key.trim() } : undefined,
    );
    setBusy(false);
    if (!r.ok) {
      const known = ['format', 'rejected', 'unreachable', 'too_many'].includes(r.error ?? '');
      return setError(t(known ? `player.keys.errors.${r.error}` : 'errors.generic'));
    }
    setKey('');
    toast(t(method === 'PUT' ? 'player.keys.saved' : 'player.keys.removed'), {
      icon: emojiImg('🔌', 18),
    });
    onInfo(r as unknown as OwnKeysInfo);
  };
  return (
    <form
      class="own-key"
      autocomplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        void send('PUT');
      }}
    >
      <label class="lbl" for={`own-key-${which}`}>
        {t(`player.keys.${which}`)}
      </label>
      {hint ? (
        <div class="row">
          <code class="grow">{hint}</code>
          <button
            type="button"
            class="btn small ghost"
            disabled={busy}
            onClick={() => void send('DELETE')}
          >
            {t('player.keys.remove')}
          </button>
        </div>
      ) : (
        <>
          <div class="row">
            <input
              id={`own-key-${which}`}
              class="input grow"
              type="password"
              autocomplete="off"
              spellcheck={false}
              value={key}
              onInput={(e) => setKey(e.currentTarget.value)}
            />
            <button class="btn small yellow" disabled={busy || !key.trim()}>
              {t(busy ? 'player.keys.checking' : 'player.keys.save')}
            </button>
          </div>
          <a class="muted small-hint" href={LINKS[which]} target="_blank" rel="noreferrer">
            {t('player.keys.get')}
          </a>
        </>
      )}
      <div class="err" role="alert">
        {error}
      </div>
    </form>
  );
}

/** The keys, what they may be used for and what they were used for. */
function OwnKeys({
  call,
  info,
  onInfo,
}: {
  call: ApiCall;
  info: OwnKeysInfo;
  onInfo: (i: OwnKeysInfo) => void;
}) {
  const { keys, limits, used } = info;
  const ai = keys.anthropic.needed;
  const set = async (body: object) => {
    const r = await call('PATCH', '/api/host/keys', body);
    if (r.ok) onInfo(r as unknown as OwnKeysInfo);
    else toast(t('player.keys.errors.value'), { cls: 'err' });
  };
  const limit = (k: keyof typeof OWN_LIMITS) => (
    <label class="row own-limit">
      <span class="grow">{t(`player.keys.limits.${k}`)}</span>
      <input
        class="input"
        type="number"
        inputMode="numeric"
        min={1}
        max={OWN_LIMITS[k].max}
        value={limits[k]}
        onChange={(e) => void set({ limits: { [k]: Number(e.currentTarget.value) } })}
      />
    </label>
  );
  const row = (k: OwnKey) => (
    <KeyRow key={k} which={k} hint={keys[k].hint} call={call} onInfo={onInfo} />
  );
  return (
    <>
      <div class="muted">{t('player.keys.intro')}</div>
      {ai && (
        <>
          <h4>{t('moderator.title')}</h4>
          {row('anthropic')}
          {row('openai')}
          {keys.anthropic.hint && (
            <div class="row wrap">
              {OWN_MODELS.map((m) => (
                <button
                  class={`btn small ${m === info.model ? 'cyan' : 'ghost'}`}
                  aria-pressed={m === info.model}
                  onClick={() => void set({ model: m })}
                >
                  {t(`player.keys.models.${m}`)}
                </button>
              ))}
            </div>
          )}
          {(keys.anthropic.hint || keys.openai.hint) && (
            <>
              {limit('perHour')}
              {limit('perDay')}
              <div class="muted">
                {t('player.keys.used', {
                  n: fmt(used.today),
                  usd: used.costUsd30.toFixed(2),
                })}
              </div>
              {info.lastError && (
                <div class="err">{t('player.keys.lastError', { error: info.lastError })}</div>
              )}
            </>
          )}
        </>
      )}
      {keys.google.needed && (
        <>
          <h4>{t('player.keys.streetView')}</h4>
          <div class="muted">{t('player.keys.googleHint', { url: `${location.origin}/*` })}</div>
          {row('google')}
          {keys.google.hint && (
            <>
              {limit('panoramas')}
              <div class="muted">{t('player.keys.usedMaps', { n: fmt(used.panoramas) })}</div>
            </>
          )}
        </>
      )}
    </>
  );
}

function Loaded({ call, first }: { call: ApiCall; first: OwnKeysInfo }) {
  const [info, setInfo] = useState(first);
  // (the sheet was opened again: the numbers of now)
  useEffect(() => setInfo(first), [first]);
  return <OwnKeys call={call} info={info} onInfo={setInfo} />;
}

/** Profile sheet of a VIP: their own API keys – hidden while the server has keys for everything. */
export function ownKeysSection(call: ApiCall): HTMLElement {
  const body = h('div.own-keys');
  const el = h(
    'details.game-group.pin-change.hidden',
    h('summary', emojiImg('🔌', 20), h('span.grow', t('player.keys.title'))),
    body,
  );
  void call('GET', '/api/host/keys').then((r) => {
    if (!r.ok) return;
    const info = r as unknown as OwnKeysInfo;
    if (!Object.values(info.keys).some((k) => k.needed)) return;
    draw(body, <Loaded call={call} first={info} />);
    el.classList.remove('hidden');
  });
  return el;
}
