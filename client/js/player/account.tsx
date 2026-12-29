// Accounts on the phone (server/accounts.ts): a guest keeps their profile with an e-mail address and a
// password, signs in with it on another phone, asks for a new password. Nobody has to: the lobby only
// offers it now and then (accountBanner).
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import type { ApiCall, ApiResult } from '../common/api.js';
import { h, toast } from '../common/dom.js';
import { t } from '../common/i18n.js';
import { emojiImg } from '../common/pixel.js';
import { draw } from '../ui/lobby.js';
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  type AccountsMode,
  type PublicProfile,
} from '/shared/protocol.js';

function errorText(r: ApiResult, own: Record<string, string> = {}): string {
  const e = r.error ?? '';
  if (own[e]) return own[e];
  if (e === 'locked' || e === 'too_many')
    return t('player.pinLocked', { min: Math.max(1, Math.ceil((Number(r.retry) || 60) / 60)) });
  if (e === 'bad_pin') return t('player.badPin');
  if (e === 'lobby_locked') return t('player.lobbyLocked');
  const known = ['bad_email', 'bad_password', 'bad_login', 'email_taken', 'expired'];
  return known.includes(e)
    ? t(`player.account.errors.${e}`, { n: PASSWORD_MIN })
    : t('errors.generic');
}

/** One labelled input; `name` and `autocomplete` are what password managers go by. */
function Field(p: {
  label: string;
  name: string;
  type: 'email' | 'password';
  autocomplete: string;
  value: string;
  onValue: (v: string) => void;
  hint?: string;
  numeric?: boolean;
}) {
  const id = `account-${p.name}`;
  return (
    <>
      <label class="lbl" for={id}>
        {p.label}
      </label>
      <input
        id={id}
        class="input"
        name={p.name}
        // (the types want to know which of the two it is)
        type={p.type as 'password'}
        autocomplete={p.autocomplete}
        inputMode={p.numeric ? 'numeric' : undefined}
        autocapitalize="none"
        spellcheck={false}
        maxLength={p.type === 'password' ? PASSWORD_MAX : 254}
        value={p.value}
        onInput={(e) => p.onValue(e.currentTarget.value)}
      />
      {p.hint && <div class="muted small-hint">{p.hint}</div>}
    </>
  );
}

/** A form that sends once at a time and shows why it was refused. */
function Form(p: {
  send: () => Promise<string | null>;
  submit: string;
  disabled?: boolean;
  children: ComponentChildren;
  after?: ComponentChildren;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <form
      class="col account-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        setError('');
        void p
          .send()
          .then((err) => setError(err ?? ''))
          .finally(() => setBusy(false));
      }}
    >
      {p.children}
      <div class="err" role="alert">
        {error}
      </div>
      <button class="btn block yellow" disabled={busy || p.disabled}>
        {p.submit}
      </button>
      {p.after}
    </form>
  );
}

interface RegisterProps {
  call: ApiCall;
  /** the profile has a PIN: asked for once more */
  pin: boolean;
  done: (p: PublicProfile) => void;
  /** there is an account already */
  onLogin?: () => void;
}

function Register({ call, pin, done, onLogin }: RegisterProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  return (
    <Form
      submit={t('player.account.save')}
      disabled={!email.trim() || !password || (pin && !code)}
      send={async () => {
        const body = { email, password, ...(pin ? { pin: code } : {}) };
        const r = await call('POST', '/api/account/register', body);
        if (!r.ok) return errorText(r);
        toast(t('player.account.saved'), { icon: emojiImg('💾', 18) });
        done(r.profile as PublicProfile);
        return null;
      }}
      after={
        onLogin && (
          <button type="button" class="btn block ghost" onClick={onLogin}>
            {t('player.account.have')}
          </button>
        )
      }
    >
      <div class="muted small-hint">{t('player.account.saveHint')}</div>
      <Field
        label={t('player.account.email')}
        name="email"
        type="email"
        autocomplete="username"
        value={email}
        onValue={setEmail}
      />
      <Field
        label={t('player.account.password')}
        name="new-password"
        type="password"
        autocomplete="new-password"
        value={password}
        onValue={setPassword}
        hint={t('player.account.passwordHint', { n: PASSWORD_MIN })}
      />
      {pin && (
        <Field
          label={t('player.currentPin')}
          name="pin"
          type="password"
          autocomplete="off"
          numeric
          value={code}
          onValue={setCode}
        />
      )}
    </Form>
  );
}

function Change({ call, mail, done }: { call: ApiCall; mail: string; done: () => void }) {
  const [email, setEmail] = useState(mail);
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  return (
    <Form
      submit={t('player.account.change')}
      disabled={!current || (email.trim() === mail && !password)}
      send={async () => {
        const body = { current, email, ...(password ? { password } : {}) };
        const r = await call('PATCH', '/api/account', body);
        if (!r.ok) return errorText(r, { bad_login: t('player.account.errors.bad_current') });
        toast(t('player.account.changed'), { icon: emojiImg('💾', 18) });
        done();
        return null;
      }}
    >
      <Field
        label={t('player.account.email')}
        name="email"
        type="email"
        autocomplete="username"
        value={email}
        onValue={setEmail}
      />
      <Field
        label={t('player.account.newPassword')}
        name="new-password"
        type="password"
        autocomplete="new-password"
        value={password}
        onValue={setPassword}
        hint={t('player.account.keepPassword')}
      />
      <Field
        label={t('player.account.current')}
        name="password"
        type="password"
        autocomplete="current-password"
        value={current}
        onValue={setCurrent}
      />
    </Form>
  );
}

interface LoginProps {
  call: ApiCall;
  mode: AccountsMode;
  /** a guest plays on this phone: it stays behind */
  guest: boolean;
  done: (p: PublicProfile) => void;
  back: () => void;
}

function Login({ call, mode, guest, done, back }: LoginProps) {
  const [step, setStep] = useState<'login' | 'forgot' | 'sent'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const mailField = (
    <Field
      label={t('player.account.email')}
      name="email"
      type="email"
      autocomplete="username"
      value={email}
      onValue={setEmail}
    />
  );
  const backBtn = (to: () => void) => (
    <button type="button" class="btn block ghost" onClick={to}>
      {t('common.back')}
    </button>
  );
  if (step === 'sent')
    return (
      <div class="col">
        <h2>{t('player.account.forgotTitle')}</h2>
        <div>{t('player.account.forgotSent', { email: email.trim() })}</div>
        {backBtn(() => setStep('login'))}
      </div>
    );
  if (step === 'forgot')
    return (
      <Form
        key="forgot"
        submit={t('player.account.forgotSend')}
        disabled={!email.trim()}
        send={async () => {
          const r = await call('POST', '/api/account/forgot', { email });
          if (!r.ok) return errorText(r);
          setStep('sent');
          return null;
        }}
        after={backBtn(() => setStep('login'))}
      >
        <h2>{t('player.account.forgotTitle')}</h2>
        <div class="muted">{t('player.account.forgotHint')}</div>
        {mailField}
      </Form>
    );
  return (
    <Form
      key="login"
      submit={t('player.account.login')}
      disabled={!email.trim() || !password}
      send={async () => {
        const r = await call('POST', '/api/account/login', { email, password });
        if (!r.ok) return errorText(r);
        done(r.profile as PublicProfile);
        return null;
      }}
      after={
        <>
          {backBtn(back)}
          {mode === 'mail' ? (
            <button type="button" class="btn block ghost" onClick={() => setStep('forgot')}>
              {t('player.account.forgot')}
            </button>
          ) : (
            <div class="muted small-hint">{t('player.account.forgotAdmin')}</div>
          )}
        </>
      }
    >
      <h2>{t('player.account.loginTitle')}</h2>
      {guest && <div class="muted">{t('player.account.loginLeaves')}</div>}
      {mailField}
      <Field
        label={t('player.account.password')}
        name="password"
        type="password"
        autocomplete="current-password"
        value={password}
        onValue={setPassword}
      />
    </Form>
  );
}

function Reset({ call, token, done }: { call: ApiCall; token: string; done: () => void }) {
  const [password, setPassword] = useState('');
  return (
    <Form
      submit={t('player.account.resetSave')}
      disabled={!password}
      send={async () => {
        const r = await call('POST', '/api/account/reset', { token, password });
        if (!r.ok) return errorText(r);
        toast(t('player.account.resetDone'), { icon: emojiImg('🔑', 18), ms: 8000 });
        done();
        return null;
      }}
      after={
        <button type="button" class="btn block ghost" onClick={done}>
          {t('common.cancel')}
        </button>
      }
    >
      <h2>{t('player.account.resetTitle')}</h2>
      <div class="muted">{t('player.account.resetHint')}</div>
      <Field
        label={t('player.account.newPassword')}
        name="new-password"
        type="password"
        autocomplete="new-password"
        value={password}
        onValue={setPassword}
        hint={t('player.account.passwordHint', { n: PASSWORD_MIN })}
      />
    </Form>
  );
}

const mounted = (node: ComponentChildren) => {
  const el = h('div');
  draw(el, node);
  return el;
};

/** Signing in, with the way to a new password. */
export const loginScreen = (o: LoginProps) => mounted(<Login {...o} />);

/** The page of a mail's link (/#reset=…). */
export const resetScreen = (o: { call: ApiCall; token: string; done: () => void }) =>
  mounted(<Reset {...o} />);

/** Profile sheet: make an account – or change its address and password. `open`: unfolded. */
export function accountSection(
  o: RegisterProps & { mail: string | null; changed: () => void; open: boolean },
) {
  return h(
    'details.game-group.pin-change.account-section',
    { open: o.open },
    h(
      'summary',
      emojiImg(o.mail ? '🔑' : '💾', 20),
      h('span.grow', t(o.mail ? 'player.account.title' : 'player.account.saveTitle')),
    ),
    mounted(o.mail ? <Change call={o.call} mail={o.mail} done={o.changed} /> : <Register {...o} />),
  );
}

/** "Later" on the banner: it comes back after this many more games. */
const LATER_GAMES = 3;
const LATER_KEY = 'pp_account_later';

/**
 * The lobby offers a guest who has played to keep the profile – null: nothing to offer (not a guest,
 * nothing played yet, or put off).
 */
export function accountBanner(
  p: PublicProfile | null,
  played: number,
  o: { open: () => void; later: () => void },
): HTMLElement | null {
  if (!p?.guest || played < 1) return null;
  let later: { id?: string; until?: number } = {};
  try {
    later = JSON.parse(localStorage.getItem(LATER_KEY) || '{}');
  } catch {
    /* no storage: it is simply offered again */
  }
  if (later.id === p.id && played < (later.until ?? 0)) return null;
  return h(
    'div.panel.account-banner',
    emojiImg('💾', 28),
    h('b.grow', t('player.account.banner')),
    h('button.btn.small.yellow', { onclick: o.open }, t('player.account.bannerGo')),
    h(
      'button.btn.small.ghost',
      {
        'aria-label': t('player.account.later'),
        title: t('player.account.later'),
        onclick: () => {
          try {
            const until = played + LATER_GAMES;
            localStorage.setItem(LATER_KEY, JSON.stringify({ id: p.id, until }));
          } catch {
            /* see above */
          }
          o.later();
        },
      },
      '✕',
    ),
  );
}
