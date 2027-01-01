import { useLayoutEffect, useRef } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { AGES, LAST_AGE, PINGS, ROLES, type Me, type Role } from '/shared/games/epochen.js';
import { canvas, turretPix, unitPix, type Pix } from './sprites.js';
import { barStyle } from '/js/ui/time.js';
import { ROLE_ICON } from './roles.js';
import { PING_ICON, Refill } from './player.js';
import type { PlayerApi } from '/js/common/api.js';

type T = PlayerApi['t'];

/** A troop or turret as it stands on the battlefield, in my team's colour. */
export function Art({ id, make, color }: { id: string; make: () => Pix; color: string }) {
  const box = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => box.current!.replaceChildren(canvas(make(), color)), [id, color]);
  return <span class="ep-art" ref={box} />;
}

/** One command: its picture, name and price, the key in the corner. */
function Card({
  n,
  cls = '',
  off,
  art,
  name,
  cost,
  title,
  act,
  children,
}: {
  /** its place on the bar, 0-based (key 1 …) */
  n: number;
  cls?: string;
  off: boolean;
  art?: ComponentChildren;
  name: string;
  cost?: ComponentChildren;
  title?: string;
  act: (i: number) => void;
  children?: ComponentChildren;
}) {
  return (
    <button
      class={`btn tile ep-btn ep-card ${cls}`}
      disabled={off}
      title={title}
      onClick={() => act(n)}
    >
      <kbd class="ep-key">{n + 1}</kbd>
      {art}
      <span class="ep-card-name">{name}</span>
      {cost != null && <span class="ep-cost">{cost}</span>}
      {children}
    </button>
  );
}

/** The PC's bar during the intro: pick a role (1–4). */
export function RoleDock({
  role,
  taken,
  pick,
  t,
}: {
  role: Role | null;
  taken: Role[];
  pick: (r: Role) => void;
  t: T;
}) {
  return (
    <div class="ep-dock roles">
      <div class="ep-roles-title">{t('epochen.intro.pickRole')}</div>
      {ROLES.map((r, i) => (
        <Card
          key={r}
          n={i}
          cls={role === r ? 'role on selected' : 'role'}
          off={taken.includes(r)}
          art={<span class="ep-art">{ROLE_ICON[r]}</span>}
          name={t(`epochen.role.${r}`)}
          cost={t(`epochen.role.${r}Desc`)}
          act={() => pick(r)}
        />
      ))}
    </div>
  );
}

/**
 * The PC's command bar under the battlefield, left to right: gold and stacks, the troops (1–3), the
 * upgrades (4 troops, 5 turret), the next age (6), the pings (7–9). `act(i)` runs the command with
 * that place, the same one as its key.
 */
export function Dock({
  me,
  color,
  specialWait,
  specialReady,
  askWait,
  act,
  sell,
  t,
}: {
  me: Me;
  color: string;
  /** whole seconds, 0: over */
  specialWait: number;
  specialReady: boolean;
  askWait: number;
  act: (i: number) => void;
  sell: () => void;
  t: T;
}) {
  const age = AGES[me.age];
  const unit = (kind: number) => (
    <Art id={`${me.age}:${kind}`} make={() => unitPix(me.age, kind)} color={color} />
  );
  const price = (p: number | null) => (p === null ? t('epochen.player.max') : `🪙 ${p}`);
  const full = me.gold >= me.cap;
  const turretAge = me.turret?.age ?? me.age;
  return (
    <div class="ep-dock">
      <div class="ep-purse">
        <div
          class={full ? 'ep-purse-gold full' : 'ep-purse-gold'}
          title={full ? t('epochen.player.cap') : undefined}
        >
          🪙 {me.gold}
          <small> / {me.cap}</small>
        </div>
        <div class="ep-stacks">
          {Array.from({ length: me.maxStacks }, (_, i) => (
            <span class={i < me.stacks ? 'ep-stack on' : 'ep-stack'} />
          ))}
        </div>
        <Refill at={me.refillAt} ms={me.refillMs} />
      </div>
      <div class="ep-group troops">
        {(['melee', 'ranged'] as const).map((kind, i) => (
          <Card
            key={kind}
            n={i}
            cls={me.last === kind ? `${kind} last` : kind}
            off={me.stacks <= 0}
            art={unit(i)}
            name={t(`epochen.unit.${age}.${kind}`)}
            title={me.last === kind ? t('epochen.player.again') : undefined}
            act={act}
          />
        ))}
        <Card
          n={2}
          cls="special"
          off={!specialReady}
          art={unit(2)}
          name={t(`epochen.unit.${age}.special`)}
          cost={specialWait > 0 ? `${specialWait} s` : price(me.specialPrice)}
          act={act}
        />
      </div>
      <div class="ep-group">
        <Card
          n={3}
          cls="upgrade"
          off={me.upgradeCost === null || me.gold < me.upgradeCost}
          art={<span class="ep-art">⚔️</span>}
          name={`${t('epochen.player.troops')} ${t('epochen.player.level', { n: me.upgrade })}`}
          cost={price(me.upgradeCost)}
          act={act}
        />
        <div class="ep-slot">
          <Card
            n={4}
            cls="tur"
            off={me.turretCost === null || me.gold < me.turretCost}
            art={<Art id={`t${turretAge}`} make={() => turretPix(turretAge)} color={color} />}
            name={
              me.turret
                ? `${t('epochen.player.turret')} ${me.turret.level + 1}`
                : t('epochen.player.turret')
            }
            cost={price(me.turretCost)}
            title={me.turret ? t('epochen.player.upgradeTurret') : t('epochen.player.buy')}
            act={act}
          />
          {me.turret && (
            <button class="btn tile ep-btn sell" onClick={sell}>
              {t('epochen.player.sell', { n: me.turretSell })}
            </button>
          )}
        </div>
      </div>
      {me.age < LAST_AGE && (
        <Card
          n={5}
          cls="yellow ageup"
          off={!me.canAsk}
          name={`⏫ ${t(`epochen.age.${AGES[me.age + 1]}`)}`}
          cost={
            askWait > 0
              ? t('epochen.player.ageupWait', { s: askWait })
              : t('epochen.player.ageupAsk')
          }
          act={act}
        >
          <div class="ep-bar gold">
            <div style={barStyle(me.teamGold / me.ageUpPrice)} />
            <span>{t('epochen.player.teamGold', { n: me.teamGold, p: me.ageUpPrice })}</span>
          </div>
        </Card>
      )}
      <div class="ep-pings">
        {PINGS.map((p, i) => (
          <button
            key={p}
            class="btn tile ep-ping"
            title={t(`epochen.ping.${p}`)}
            onClick={() => act(6 + i)}
          >
            <kbd class="ep-key">{7 + i}</kbd>
            {PING_ICON[p]}
            <span>{t(`epochen.ping.${p}`)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
