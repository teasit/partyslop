# Chromecast: host from the phone

A VIP can open a lobby on the phone and **stream the host screen to a Chromecast**. The TV gets the
normal widescreen host screen, the phone becomes the remote. The TV's built-in browser is not needed.

1. On the phone: start page → **HOSTEN** → pick your VIP profile (PIN).
2. The phone doesn't show the host screen. It offers **Auf TV streamen** (*Stream to TV*) and
   **Lobby verlassen** (*Exit lobby*).
3. **Auf TV streamen** → pick the Chromecast. The TV loads the lobby, and the phone joins it with
   the same VIP profile (no second PIN). The 🎮 remote then runs everything.

After that the Chromecast doesn't need the phone. The lobby stays on the TV when the phone is
locked, leaves or loses its connection.

## Requirements

- **HTTPS with a trusted certificate** on the player port (reverse proxy, `PUBLIC_URL=https://…`,
  `TRUST_PROXY=1`). Chromecasts don't accept the self-signed certificate of `HTTPS_PORT`, and
  Chrome only casts from secure pages.
- **Chrome on Android** on the VIP phone (iOS and Firefox can't cast web pages). Without it the
  phone shows the address of the host screen for the TV's browser instead.
- Phone and Chromecast in the same network.
- A **Cast app id** (`CAST_APP_ID`), see below. Without it, phones open the host screen as before.

## Registering the receiver (once)

1. Sign up at the [Google Cast SDK Developer Console](https://cast.google.com/publish) (one-time
   fee of US$5).
2. **Add new application → Custom Receiver**. Name: e.g. *Party Slop*. Receiver application URL:
   `https://<your-domain>/cast`.
3. Copy the **Application ID** into `CAST_APP_ID` and restart partyslop.
4. Until the app is **published**, it only runs on Chromecasts registered in the console
   (**Add new device** → serial number from the Chromecast's settings or its packaging). Reboot
   the Chromecast once after registering it. Publishing in the console removes this limit; the
   receiver URL stays your own server.

## How it works

- The phone opens the lobby as usual (`POST /api/host/lobby`). With `CAST_APP_ID` set and a touch
  screen, it shows the cast menu instead of going to `/host/<CODE>`.
- When the user has picked a Chromecast, the phone gets a **one-time token** (`POST /api/host/cast`,
  valid for 2 minutes) and sends it to the receiver over the Cast channel `urn:x-cast:partyslop`
  (`client/js/player/cast.ts`).
- The receiver (`/cast`, `client/js/cast/main.ts`) trades the token for its own host login
  (`POST /api/host/cast/claim`). It then shows `/host/<CODE>?cast=1` in a full-screen frame. That's
  the normal host screen, without PRESS START (a Chromecast plays sound without a click). If the
  lobby has closed in the meantime, the claim opens it again with the same code.
- The receiver runs with `disableIdleTimeout`, so it keeps going without any phone connected. The
  TV sends the lobby's heartbeats as usual.
- The phone joins with the VIP profile through `POST /api/profile/vip` without a PIN. Its host login
  from step 1 counts as proof.
- Casting again from a VIP phone (e.g. after the lobby was closed) loads the new lobby on the
  receiver that is already running.
