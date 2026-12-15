# Chromecast: stream the lobby from the phone

A VIP who hosts on the phone can **stream the lobby's TV screen to a Chromecast**. The TV gets the
normal widescreen host screen (`/tv/<CODE>`), the phone is the remote. The TV's built-in browser is
not needed.

1. On the phone: start page → **HOSTEN** → pick your VIP profile (PIN).
2. The lobby is open. The phone offers **Nur auf Handys spielen** (_Play on phones only_),
   **Auf TV streamen** (_Stream to TV_) and **Lobby verlassen** (_Exit lobby_).
3. **Auf TV streamen** → pick the Chromecast. The TV loads the lobby, and the phone joins it with
   the same VIP profile (no second PIN). The 🎮 remote then runs everything.
   **Nur auf Handys spielen** joins right away, without a TV (as without `CAST_APP_ID`).

After that the Chromecast doesn't need the phone. It is a host screen of the lobby's VIP, so the
lobby stays open while the TV runs, even when the phone is locked, leaves or loses its connection.

## Requirements

- **HTTPS with a trusted certificate** on the player port (reverse proxy, `PUBLIC_URL=https://…`,
  `TRUST_PROXY=1`). Chromecasts don't accept the self-signed certificate of `HTTPS_PORT`, and
  Chrome only casts from secure pages.
- **Chrome on Android** on the VIP phone (iOS and Firefox can't cast web pages). Without it the
  phone shows the address of the TV screen (`/tv/<CODE>`) for the TV's browser instead.
- Phone and Chromecast in the same network.
- A **Cast app id** (`CAST_APP_ID`), see below. Without it, a phone that hosts goes straight into
  the lobby (see [VIPs: hosting and remote control](features.md#vips-hosting-and-remote-control)).

## Registering the receiver (once)

1. Sign up at the [Google Cast SDK Developer Console](https://cast.google.com/publish) (one-time
   fee of US$5).
2. **Add new application → Custom Receiver**. Name: e.g. _Party Slop_. Receiver application URL:
   `https://<your-domain>/cast`.
3. Copy the **Application ID** into `CAST_APP_ID` and restart partyslop.
4. Until the app is **published**, it only runs on Chromecasts registered in the console
   (**Add new device** → serial number from the Chromecast's settings or its packaging). Reboot
   the Chromecast once after registering it. Publishing in the console removes this limit; the
   receiver URL stays your own server.

## How it works

- The phone opens the lobby as usual (`POST /api/host/lobby`). The answer has `castAppId`; with it
  set and on a phone, the phone shows the menu above instead of joining right away.
- When the user has picked a Chromecast, the phone gets a **one-time token** (`POST /api/host/cast`,
  only for the lobby's VIP, valid for 2 minutes) and sends it to the receiver over the Cast channel
  `urn:x-cast:partyslop` (`client/js/player/cast.ts`).
- The receiver (`/cast`, `client/js/cast/main.ts`) trades the token for its own host login of that
  VIP (`POST /api/host/cast/claim`). It then shows `/tv/<CODE>?cast=1` in a full-screen frame:
  with the VIP's login, `GET /api/tv` makes it the host screen. `?cast=1` drops PRESS START (a
  Chromecast plays sound without a click), and its closed screen says to cast again from the phone.
  If the lobby has closed in the meantime, the claim opens it again with the same code.
- The receiver runs with `disableIdleTimeout`, so it keeps going without any phone connected. Its
  host screen sends the lobby's heartbeats like any TV.
- The phone then joins as in phone hosting: `POST /api/profile/vip` without a PIN, its host login is
  the proof.
- **Lobby verlassen** closes the lobby (`POST /api/host/lobby/close`, only the lobby's VIP).
- Casting again from a VIP phone (e.g. after the lobby was closed) loads the new lobby on the
  receiver that is already running.
