/**
 * This device joins the lobby it hosts as a player: it enters the code and takes the VIP profile
 * of the host login (that login is the proof, no second PIN). Without `vipId` the VIP of the
 * current host login. Whether it worked.
 */
export async function joinAsVip(code: string, vipId?: string): Promise<boolean> {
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
  if (!a?.ok || !id) return false;
  return !!(await post('/api/profile/vip', { id }))?.ok;
}

/**
 * HOSTEN on a phone: it plays in the lobby with the VIP remote (/<CODE>). On a PC the host screen
 * turns into host & play with 🎮 Mitspielen (/tv/<CODE>?play) instead.
 */
export async function playAsVip(code: string, vipId?: string): Promise<void> {
  await joinAsVip(code, vipId);
  // in place of the page that led here: "back" must not find it, still loading
  location.replace(`/${code}`);
}
