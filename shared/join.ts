/** Lobby codes in join links: what the phone's QR scanner reads from the TV (client/js/player/qrscan.ts). */

/**
 * The lobby code in the text of a QR code, upper case: the TV's join link (<joinUrl>/join/ABCDE),
 * the old address (<joinUrl>/ABCDE), ?k=ABCDE or the bare code. null: no lobby code in it (a QR
 * code of something else). Any host is fine – the TV's join URL may be the public address while
 * the phone opened the LAN one.
 */
export function lobbyCodeOf(text: string): string | null {
  const s = text.trim();
  const code = (c: string | null | undefined) =>
    c && /^[A-Za-z]{5}$/.test(c) ? c.toUpperCase() : null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) return code(s);
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol)) return null;
  const path = url.pathname;
  return (
    code(path.match(/\/join\/([A-Za-z]{5})\/?$/)?.[1]) ??
    code(path.match(/^\/([A-Za-z]{5})\/?$/)?.[1]) ??
    code(url.searchParams.get('k'))
  );
}
