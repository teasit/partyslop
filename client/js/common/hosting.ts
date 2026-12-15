/**
 * This device plays in the lobby it hosts: it enters the code and takes the VIP profile of the
 * host login (that login is the proof, no second PIN), then opens the lobby page /<CODE>. Used by
 * HOSTEN (a phone, or "Hosten & Spielen" on a PC) and by 🎮 Mitspielen on the TV (/tv/<CODE>).
 * Without `vipId` the VIP of the current host login plays.
 */
export async function playAsVip(code: string, vipId?: string): Promise<void> {
  const post = (url: string, body: unknown) =>
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => null);
  let id = vipId;
  if (!id) {
    const r = await fetch('/api/host/vips')
      .then((x) => x.json())
      .catch(() => null);
    id = (r as { current?: string } | null)?.current;
  }
  const a = await post('/api/auth', { code });
  if (a?.ok && id) await post('/api/profile/vip', { id });
  location.href = `/${code}`;
}
