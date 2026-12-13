/**
 * A Tretstart slide, drawn the same on the TV, the presenter's phone and the investors' phones.
 * Sizes are in container units (cqw), so one slide scales to any box with a 16:9 frame.
 */
import { artUrl, type TsArt, type TsSlide } from '/shared/games/tretstart.js';

const Art = ({ deck, a, w }: { deck: string; a: TsArt; w?: string }) => (
  <img class="ts-art" src={artUrl(deck, a)} alt="" style={w ? { width: w } : undefined} />
);

function Bullets({ items }: { items?: string[] }) {
  if (!items?.length) return null;
  return (
    <ul class="ts-ul">
      {items.map((x) => (
        <li>{x}</li>
      ))}
    </ul>
  );
}

function Body({ s, deck }: { s: TsSlide; deck: string }) {
  switch (s.layout) {
    case 'title':
      return (
        <div class="ts-body ts-two ts-rev">
          <div>
            <div class="ts-name">{s.title}</div>
            <div class="ts-tag">{s.text}</div>
            <div class="ts-pill">{s.kicker}</div>
          </div>
          <div class="ts-artbox">
            <Art deck={deck} a={s.art[0]} w="70%" />
          </div>
        </div>
      );
    case 'art-left':
    case 'art-right':
      return (
        <div class={s.layout === 'art-right' ? 'ts-body ts-two ts-rev' : 'ts-body ts-two'}>
          <div class="ts-artbox">
            {s.art.map((a) => (
              <Art deck={deck} a={a} w={s.art.length > 1 ? '45%' : '80%'} />
            ))}
          </div>
          <div class="ts-col">
            {s.text && <p>{s.text}</p>}
            <Bullets items={s.bullets} />
          </div>
        </div>
      );
    case 'steps':
      return (
        <div class="ts-body">
          <div
            class="ts-steps"
            style={{ gridTemplateColumns: `repeat(${s.steps.length}, minmax(0, 1fr))` }}
          >
            {s.steps.map((x, i) => (
              <div>
                <img class="ts-art" src={artUrl(deck, x.art)} alt="" />
                <p>
                  <b>{i + 1}</b>
                  {x.text}
                </p>
              </div>
            ))}
          </div>
        </div>
      );
    case 'model':
      return (
        <div class="ts-body ts-center">
          <div
            class="ts-cards"
            style={{ gridTemplateColumns: `repeat(${s.cards.length}, minmax(0, 1fr))` }}
          >
            {s.cards.map((c) => (
              <div class="ts-card">
                <div class="ts-v">{c.value}</div>
                {c.label}
              </div>
            ))}
          </div>
          <div class="ts-calc">{s.text}</div>
        </div>
      );
    case 'bullets':
      return (
        <div class="ts-body ts-big">
          <Bullets items={s.bullets} />
        </div>
      );
    case 'timeline':
      return (
        <div class="ts-body">
          <div class="ts-tl">
            {s.items.map((x) => (
              <div>
                <span class="ts-d">{x.date}</span>
                <span>{x.text}</span>
              </div>
            ))}
          </div>
        </div>
      );
    case 'chart': {
      const max = Math.max(...s.bars.map((b) => b.value));
      return (
        <div class="ts-body ts-center">
          <div class="ts-bars">
            {s.bars.map((b) => (
              <div class="ts-bar">
                <span>{b.label}</span>
                <div>
                  <i style={{ width: `${(b.value / max) * 75}%` }} />
                  <span>{b.text}</span>
                </div>
              </div>
            ))}
          </div>
          <p class="ts-fn">{s.footnote}</p>
        </div>
      );
    }
  }
}

/** One slide in a 16:9 frame that fills the width of its parent. */
export function Slide({
  s,
  deck,
  name,
  index,
  count,
  cls = '',
}: {
  s: TsSlide;
  deck: string;
  name: string;
  index: number;
  count: number;
  cls?: string;
}) {
  return (
    <div class={`ts-frame ${cls}`}>
      <div class="ts-slide">
        {s.layout !== 'title' && <h2>{s.title}</h2>}
        <Body s={s} deck={deck} />
        <div class="ts-foot">
          <span>{name}</span>
          <span>
            {index + 1} / {count}
          </span>
        </div>
      </div>
    </div>
  );
}
