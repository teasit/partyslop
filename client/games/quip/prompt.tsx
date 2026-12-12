/** The prompt with its gap highlighted (or filled with an answer). */
export function Prompt({
  text,
  fill = null,
  cls = 'qp-prompt',
}: {
  text: string;
  fill?: string | null;
  cls?: string;
}) {
  const parts = String(text).split('___');
  return (
    <div class={cls}>
      {parts.map((p, i) => (
        <>
          {p}
          {i < parts.length - 1 && (
            <span class={fill ? 'qp-gap filled' : 'qp-gap'}>{fill || '\u00a0'.repeat(6)}</span>
          )}
        </>
      ))}
    </div>
  );
}

export const LETTERS = 'ABCDEFGHIJKLMNOP';
