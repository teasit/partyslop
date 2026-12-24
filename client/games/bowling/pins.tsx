// (a file of its own: the phone shows the pins, too, and does not need PixiJS for that)
/** The pin triangle (head pin at the bottom, as seen from the approach). */
export function Pins({ standing }: { standing: boolean[] }) {
  const rows = [[6, 7, 8, 9], [3, 4, 5], [1, 2], [0]];
  return (
    <div class="bw-pins">
      {rows.map((r) => (
        <div class="bw-pinrow">
          {r.map((i) => (
            <span class={standing[i] ? 'bw-pin' : 'bw-pin down'} />
          ))}
        </div>
      ))}
    </div>
  );
}
