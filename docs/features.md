# Features

<img src="partyslop.svg" alt="PARTY SLOP feature overview" width="100%">

## Phones as controllers

Everyone joins by scanning the QR code on the TV (`/ABCDE`) – no app. The phone shows what
the current game needs: a keypad, a drawing pad, cards, a joystick, a microphone …

### The back gesture

Swiping back on the phone – easily done by accident – always ends in the lobby or its game: it
closes whatever is open (profile, shop, arcade, remote, the profile editor without saving) and never
leaves the page. Before joining it leads to the start page, or into the lobby this phone is still
in. Back twice in a row without a touch in between leaves the page.

### Picking a game

The TV lists the games as tiles with icon and name only, so that most of them fit on one screen. The
selected game's icon, name, tagline and number of players are shown beside **Weiter** (Next), which
leads to its settings.

## Profiles and pixel avatars

- **Profiles** with name, color and face: a selfie designed in the **sticker editor** (oval or lasso cut-out, eraser, text, stickers, outline – shared with the emotes). Profiles belong to the
  phones that played with them, see [Whose profile is it](#whose-profile-is-it).
- **Pixel avatars** in poses (idle, happy, laughing, proud, thinking, surprised, angry,
  disappointed, sad) with arm/body motion and a matching pixel face, a crown animation for the
  winner. Optionally an **own selfie per emotion**; without it the normal selfie is used, and
  without any selfie the pixel face.
- **Lined up selfies:** after cutting a selfie out, the player can (optional) drag three marks onto
  the eyes and the mouth. Glasses, hair and hats then move, scale and tilt to match that picture –
  every selfie has its own marks (from the side: one eye and the mouth). A tap on 📷 or 📁 where
  there already is a picture asks whether to edit it – that is also how older selfies get lined up.
- **Guests and new profiles:** by default a lobby doesn't let phones create new profiles – players
  pick an existing one or play as a **guest**. The VIP switches new profiles on per lobby with 🆕 on
  the TV (`NEW_PROFILES=1` makes that the default). A guest only enters a name and plays; look and
  selfie can be changed later in the profile.
- **Locked lobby:** 🔒 **Lobby sperren** (TV lobby and VIP remote, there during a game too) lets nobody
  new in, not even to watch: the code answers that the lobby is locked, the TV's QR code shows a lock and
  the Discord card has no buttons. Whoever was in the lobby before comes back with the same device,
  however long they were gone; somebody signed out with ✕ doesn't. The lobby's VIP, a paired TV, bots
  and the phone of a PC player (📱) still get in. For a new device the VIP opens the lobby for a moment.
  Signing everybody out opens it again.

## Whose profile is it

A profile belongs to the phone (or PC) that made it. In the picker a phone sees its own profiles first,
then those that are nobody's yet, and those with a PIN (🔑, VIPs ⭐). Somebody else's profile without a
PIN is not listed and can't be taken. There is no login before the first game: a new profile or a guest
only needs a name.

- **Another phone:** in the profile (tap your face) → _PIN festlegen_ (4–8 digits). The new phone picks
  the profile and enters the PIN; from then on it belongs to both. Wrong PINs are limited like a VIP's.
- **Phone lost, no PIN:** admin page → the profile → **Freigeben**. That removes its phones and its PIN,
  the next phone that picks it gets it. VIPs get a new PIN there instead.
- **Profiles from older versions** belong to the phone that is signed in with them; all others are
  nobody's until a phone picks them.
- **Guests** belong to their phone too, and are gone with the lobby – unless they make an
  [account](#accounts).
- `OPEN_PROFILES=1` turns this off for a private round: every phone can take every offline profile that
  has no PIN.

## Accounts

On a server with accounts (`PUBLIC_SERVER=1`, or `ACCOUNTS=1`) a guest can stay for good. Nobody is asked
before playing: once a guest has played a game, the phone's lobby shows a small banner **Fortschritt
behalten?** (put off with ✕, it comes back three games later). An e-mail address and a password turn the
guest into a saved profile, with all its gold, items, achievements and pictures. A saved profile gets its
account in the profile (tap your face); one with a PIN needs the PIN for it, and the password then takes
the place of a player's own PIN.

- **Another phone:** **Anmelden** in the picker. From then on the profile belongs to that phone too.
- **Names** only have to be unique within a lobby here, so no stranger's profile takes a guest's name.
- **Forgotten password:** with a [mail account](configuration.md#mails-for-forgotten-passwords) the player
  gets a link that works once, for one hour (and until the server restarts). Without one the admin does
  it: admin page → the profile → **Neues Passwort** shows a new one to pass on. Either way every phone is
  signed out of the profile.
- **The address is not checked.** Nothing is sent when an account is made, so a typo only shows when the
  password is forgotten. It can be changed in the profile, with the password. Other players never see it,
  the admin does.
- Passwords are stored as scrypt hashes. Ten wrong ones for an address lock its login for 15 minutes. A
  changed password signs out all other phones.
- An account counts on this server only, and doesn't come along to [another
  server](#a-character-on-several-servers).

## A character on several servers

A player who has played on another partyslop server (a beta server, a friend's) takes the character
along: in the picker **Charakter von anderem Server holen**, or in the profile (tap your face)
**Fortschritt von anderem Server holen** to add it to the profile that plays there.

1. Pick the other server, or type its address. It opens in a new window.
2. That server knows the phone and asks which character to give to which address. A VIP enters the PIN.
3. The window closes, the character is there. It also stays on the old server.

Both servers need this version or a newer one, and only the phone has to reach both. It has to be the
browser the player uses on the old server; guests can't come along. A new profile needs a lobby that
allows new profiles (🆕). Fetch again at any time to bring the progress up to date, in either direction.

**What comes along** depends on the server it is from:

|                                                        | Trusted server | Any other server |
| ------------------------------------------------------ | -------------- | ---------------- |
| Name, colour, pictures, outfit (new profiles only)     | yes            | yes              |
| Gold, items, achievements, stats, arcade scores        | yes            | no               |
| VIP status, PINs, API keys, a VIP's limits (SFW, kids) | never          | never            |

- **Trusted servers** are set on the admin page (**Vertraute Server**): enter the address, the server
  fetches the other one's key. The players then see it as a button. Trust only servers whose admin you
  know: whoever runs a server can give anybody there any amount of gold. Both servers have to trust each
  other for progress in both directions.
- **Nothing counts twice:** every server counts what was earned on it, the profile shows the sum. Records
  and arcade scores are not added up, the best one counts. Gold spent on two servers at once can leave
  a debt: the shop shows 0 until it is earned back.
- **Safety:** the old server signs the character (Ed25519, key in `/data/transfer.key`) for one address and
  one phone, once. Set [`PUBLIC_URL`](configuration.md#environment-variables): then that address is
  fixed. Without it the server goes by the address the phone uses, and the operator of a server that a
  player gave a character to could pass it on as their own.

## Accessory shop

A page of its own, opened with **Ausrüstung** (Gear) in the profile: hats (incl. halo, devil horns,
unicorn horn), hairstyles (afro, golden spikes, mohawk, mullet …), glasses, outfits (six-pack, knight
armour, fast-food uniform, pastor, straitjacket …), pants, arms (incl. huge inflatable muscle arms),
capes and boots.

- **The avatar** stands in the middle and can be turned and set walking. The tiles around it show what
  it wears – and are the categories.
- **The items** of a category are close-ups of the own avatar wearing them; what the player has comes
  first (✔). Animated items move right there, and ▶ lets the close-ups walk too. A tap only tries an
  item on; the button at the bottom buys it, puts it on or takes it off.
- **Alle / Meine / Kaufbar** shows everything, what the player has, or what their gold is enough for.
  **Filter** has the rest: for whom, price, rarity and the order. The number on the button says how many
  of them hide something.

Without a lined up selfie, the height of the glasses can be adjusted per profile (a slider in the
glasses category). Own pixel art: see [Own shop items](shares/shop-items.md). 18+ items are hidden in
[SFW lobbies](#18-and-sfw-lobbies).

**Character:** the profile editor asks for the character – ♂ male, ♀ female or ? (none). It sets the
default look (hairdo, eyes, mouth, face) and what the shop shows first: the items made for the
character and the ones for everybody; without a character everything is shown. The filter **Für wen**
switches ♂ / ♀ / ? on and off. It only sorts – anybody may buy and wear any item, and what you wear
always stays visible. A selfie or a hairstyle from the shop replaces the default face or hairdo.

## Gold

Every finished game with 2+ players pays out a prize pool of 25 gold per player, split by final
place (4 players: 36 / 29 / 21 / 14 – the last place always gets something, ties share). Common items
cost 30 gold, rare 100, epic 250 and legendary 500 – changeable in the admin panel (**Shop items**, which
also shows every item). One win ≈ one common item. `START_GOLD` gives new profiles a head start.

Gold also buys airtime: players can [have the AI moderator say something](ai-moderator.md#players-can-have-it-say-something)
on the TV (50 gold).

The shop shows 🪙 prices, ✔ bought items and 🏆 achievement rewards; rewards stay a secret „?“
until unlocked (the propeller hat: play your first game). Achievements that follow from the stats
(e.g. 10 games) are also granted when a phone connects – so new ones reach old profiles, with their
items.

## Stats and achievements

Per profile, defined by each game. Shown on the phone (profile icon top right) and after every
game. The achievements have a page of their own (**Erfolge** in the profile), an album with a row of
badges per game: open ones are grey shapes, secret ones a „?“. A tap on a badge says what it is for, and
an unlocked one can be worn as the **title** under the name.

## Arcade 🕹️

Next to the profile icon on the phone: single-player minigames for waiting times – between games
or while the others take their time.

- _Korbwurf_: flick the ball into a basket that swings faster the more you score; one miss resets
  the score. Bars at the screen edges show how strong each throw was.
- _Hüpfer_: jump from platform to platform, hold left/right to steer.
- _Hühnerschreck_: a 60-second shooting gallery – tap the chickens flying across a night sky (the
  smaller and farther, the more points; one shot downs every chicken under the crosshair, and
  every 8–15 seconds a golden one races across the screen for 5 points) with six shells; tap the
  red reload button at the bottom to reload.
- _Flattermaus_: tap to flap a bat through a cave, between stalactites and stalagmites; each
  pillar passed is a point. The cave speeds up and the gaps narrow, and from 15 points some gaps
  drift up and down. Touching rock, floor or ceiling ends the run.
- _Tauchente_: a duck races down a canal with three lanes at night. Swipe left/right to change the
  lane (barges), up to flutter over logs, down to dive under laundry (arrow keys on a keyboard).
  Every metre is a point, every firefly five; a bubble takes one crash. The canal gets faster and
  fuller up to 1,400 m, but every row can be passed.

They run on the phone only; the best score per game is kept in the profile, each has a hidden
achievement. When the party needs the player again (a new game screen), the arcade shows a
„Zum Spiel“ button. It pauses a running minigame instead of ending it: the run waits behind 🕹️
(a ⏸ on the button), frozen with its timer, and goes on with „Weiterspielen“. ✕ pauses the run
the same way; ◀ pauses it and shows the menu with the run waiting on top of the list. Only starting
another minigame ends a paused run.

## Emote spam

Players tap emotes that pop up on the host screen: emojis and custom pictures – animated GIFs
included, pixelated like the rest – in three sizes (bigger ones with a cooldown), 18+ ones only
outside SFW lobbies. All managed on the admin page, with a sticker editor for pictures (see
[Emotes](shares/emotes.md)). Emotes with an emotion make the sender's avatar act it out wherever it
is visible on the TV (lobby, podium, game screens) – one reaction at a time. In the lobby they
land anywhere, over the players and the game list too; in a game only in the free space around
what has to be read.

A phone's emote bar shows pages of five (swipe for more, pull it up for all). A PC (a big screen
with a mouse) has a **floating emote bar** instead, above every screen (lobby, game, podium) – it
never squeezes the page, and games don't draw emotes of their own on a PC. ⠿ drags it along the
bottom or the top edge, anywhere from left to right (default: bottom left); ▲ unfolds it into a
panel with every emote (★ favorites first) that scrolls with the wheel; unfolded, its right side,
its free edge and the corner between them resize it. Position and size are remembered on the
device. The keys of the **number pad** send the first emotes of the bar – 1 to 9, then 0, as the
buttons show. Favorites come first, so mark your favorites (hold an emote) and they have the keys.
The digits above the letters stay the games' own.

## 8-bit everything

Pixel fonts, pixel UI, and chiptune music and sound effects, all made by the game's own synth: the
sound effects live with WebAudio, the music rendered from the same synth into audio files at build
time (light on a slow TV box; it still speeds up and gets tenser with the game). The action games
(Bombenstimmung, Hordenalarm, Schlangengrube, Panzerschlacht) run on ten chiptune techno tracks that get harder with the action; they rotate in the lobby too.

The lobby's menu music has nine genres: chiptune, techno, synthwave, disco & funk, reggae & ska, latin,
jazz & café, lo-fi and ambient. Tick the ones you like in the 🔊 panel on the TV or in the VIP remote;
the TV remembers them (at first all but ambient). The podium has six victory tunes and four fanfares
that take turns.

Kart has its own music for every race track, from bluegrass on the farm to metal at the volcano,
and a relaxed set for the garage. It gets faster lap by lap.

Besiedeln gets ten
slow Nordic ambience tracks instead: drones, choir, chanting voices, flute, fiddle, horn, lyre,
waves and wind in a long hall – from a ritual by the runestone to a harvest dance. On Mars it plays
ten electric ambience tracks instead: analog pads, sequencers with an echo, a theremin, a synth lead,
pulse bass, telemetry beeps, radio static and dust wind – from a red dawn to the Earth rising.

One 🔊 button, on the TV and on the phone, opens the sound panel: a slider for the music and one
for the sound effects (zero mutes). On the TV it also shows the track and skips back and forward
(⏮ ⏭), and the genres of the menu music have their ticks there. On the phone it plays the TV's music and sound effects on the phone itself – for a group
that isn't in the room with the TV, e.g. in Besiedeln, which can be played without one. Phones start
muted; the TV sends its track and the names of its sound effects only to the phones whose sound is
on: every phone plays the same music files and makes the sound effects itself (nothing is
streamed). With the track it sends where the track is and how tense the music is: phones and PCs
play along with the TV, within a fraction of a second.

Without a TV (a lobby hosted on a phone), the owner's phone is the **speaker**: it runs the TV view
hidden in the background, and that view makes the game's music and sound effects (on the page's own
engine, so nothing plays twice) and passes them on as a TV would. The owner's sound starts on (unless they turned it off); the other phones can turn theirs
on. While nobody looks at that view, it gets 20 frames a second and WebGL draws nothing on
its canvas. Once a TV connects, it takes over. A PC (not a phone) has its sound on by default while no TV
is connected – it is where the game is seen.

## Teams and audience

- **Teams** for team games: once the host went on to the game's settings (**Weiter**), the
  players pick a team color on their phone (on a PC: a click on the team in the host screen's
  teams column, which takes the place of the player list); the host changes the number of teams,
  shuffles, or clicks a player to move them. Without a TV and without the owner on a PC there is
  no Weiter: the teams are picked right away.
- **Audience**: who comes into a running game (or back after the grace period), and everyone
  above a game's player limit, watches. Games can let the audience vote or guess along without
  points. Watching is no choice: back in the lobby everybody plays the next game.

## Slop-Party 🏆

Several games in a row with one table: only the place in each game counts – 3 points for the first,
2 for the second, 1 for the third, none for the others, however the game itself scores. The host
switches it on in the lobby (**Slop-Party**, on the TV, a PC or the remote); instead of one game to
pick, the lobby then shows:

- **Rounds** (3–15) and **teams for the whole party** (none, or 2–4). With teams there are two
  tables: team games count for the team only, all other games for the players themselves only. The
  players pick their team in the lobby on their phone; it stays for the whole party (the host can
  still move somebody).
- **The game pool:** the same cards as always, grey is what isn't drawn. A tap puts a game in or
  out, the chips on top a whole group (all, motion sensors, shared screen, teams only, beta). Beta
  games are out at first. A game of the pool that can't be played with who is there is grey, too,
  with a badge that says why (_Handy fehlt_, _Zu viele_, _Teams_ …).

A party has settings of its own: at first the usual ones, with some games made shorter
(`GameDef.party`), and in a party with teams every game that can be is played in teams. What the
host changes between two rounds holds for the parties of this lobby only.

**Party starten** draws the first game. Between two games the TV shows the table and the drawn game
– the host starts it, changes its settings (or teams / everybody
against everybody) or the pool, draws another one or ends the party – and
every phone its own place. A game that is broken off doesn't count, and another one is drawn. Who
comes later joins with 0 points. Bots only fill up a game that needs more people (or uneven teams);
they get no points.

A party played to its end has a **ceremony** of its own after the last game: a podium of the table,
in a party with teams also the winning team, and extra gold on top of that of the games – 100, 50
and 25 for the first three places (only with a point, a shared place gets the full amount), 50 for
each member of the winning team; who gets both keeps the higher amount. The winners get the
achievement _Partykanone_. A party that is ended early, or with one person alone, pays nothing.

## TV view

`/tv/<code>` is the lobby's shared screen. On a device with the host login of the lobby's VIP it is
the host screen (with controls). On any other device that entered the lobby code it shows the TV
picture read-only – a second screen in another room, or a phone that would rather watch the TV
picture (_Nur zuschauen (TV-Bild)_ on the profile picker; the lobby shows the link too). No
controls, only its own sound toggles; a viewer doesn't count as the lobby's TV. When a VIP takes
the lobby over, their read-only view reloads as the host screen.

**The TV picture on the player page:** a tablet held upright (from iPad mini width, 744 px) shows the
TV picture above the controls; sideways it has the layout of a PC, see _A PC or a tablet plays_ below. It is the
read-only TV view, scaled from 1280×720 and silent (the device's own sound settings apply), so a PC
or tablet needs no TV at all. The lobby owner has a 📺 button in the remote (in the lobby next to
the QR code): on an upright tablet it hides the picture (the choice is remembered), on a phone it opens it
full screen (✕ closes it; turn the phone sideways for a bigger picture). It lights up while a game
is selected that happens on the shared screen (`screen: 'shared'` in its definition). Other players
on a phone can watch at `/tv/<CODE>`.

## Pairing a TV

`/tv` turns any screen into a lobby's TV without a login on it – made for a box without mouse and
keyboard, handy on every other TV too.

1. The TV shows a lobby code and its QR code. The lobby doesn't exist yet: the code is only reserved,
   for as long as the TV is connected, and gives nobody any rights.
2. A VIP scans it. Logged in as a host on that phone, the lobby opens at once; otherwise
   _Ich bin der Host_ → VIP profile → PIN. It is always a new lobby. Somebody else who scans first
   waits and is in as soon as it opens.
3. The TV goes on to `/tv/<code>`: picture and sound of the lobby, no buttons. The VIP's phone is the
   remote. When the lobby closes, the TV shows a new code for the next host.

- **What the TV may do:** it counts as the lobby's TV (the remote controls its volume, it keeps the
  lobby open while the VIP's phone is locked), but the server takes no commands from it. After
  `PAIRED_TIMEOUT` (10 minutes) without the VIP, outside of a running game, another VIP in the lobby
  takes over or the lobby closes.
- **Switched off and on:** back into the lobby if it is still open and the browser kept its cookie.
  With a read-only disk it shows a new code.
- **Connection lost:** the TV tries until the server is back. A restarted server has no lobbies any
  more: a new code. Only the first load is the browser's own – a start script can wait for the
  server: `until curl -fs http://<server>:8080/healthz; do sleep 2; done`.

**Updates:** after an update of the server every TV screen (`/tv` and `/tv/<code>`) refreshes by
itself, never during a game. Should the update still be offered after that, it tries again after 1,
2, 4 … 60 minutes. Phones and PCs that play ask with a button.

## Typed answers are never lost

When the time runs out, text that was typed but not sent is sent automatically (Pointen Duell,
Lügenbaron, Wortsalat, Reimschlacht, and a typed number in Schätzomat and Preisfieber). Kritzeln
guesses stay manual.

## 18+ and SFW lobbies

Lobbies are **18+ by default**: every category, every shop item, uncensored player texts and an
[AI moderator](ai-moderator.md) that may swear. The rating button in the TV lobby (and on the VIP
remote) has three states – tap for the next: **🔞 18+** (cyan) → **🧸 SFW** (grey) →
**🧒 [Kids](#kids-lobbies)** (yellow) → 🔞 again. In an **SFW** lobby (kids lobbies included):

- categories marked `@nsfw: ja` (built-in _Ab 18_ sets of Schätzomat/Quiz Poker, Pointen Duell,
  Deine Mutter Battle, Wortverbot, Kritzeln, Wortsalat – and your own files with that header, see
  [Content files](shares/content.md#common-format)) are hidden in the game settings; in 18+ lobbies
  they carry a red **18+** chip,
- 18+ shop items are hidden completely; whoever wears one when they join (or when the lobby switches
  to SFW) has it taken off,
- offensive words in player answers are masked with ★ (18+ lobbies don't censor anything),
- achievements with a crude name (_Mutterficker_ of Deine Mutter Battle) show a censored one
  (_Mutter★★★★★_) – in toasts, on the podium, in the profile and as a title under the name,
- the AI moderator keeps it clean (no swear words, nothing suggestive).

### Kids lobbies

A kids lobby is SFW – everything above applies – and picks simpler content:

- categories marked `@kinder: ja` (simple questions and easy words: the built-in _Kinderquiz_ sets
  of Schätzomat/Quiz Poker, the _Kinder_ word lists of Kritzeln, and your own files with that
  header) are the **only ones selected** and listed first; the other categories (not the 18+ ones)
  can still be ticked by hand,
- a game without any kids category keeps its usual SFW selection, so every game stays playable,
- the AI moderator talks to children: short sentences, simple words, encouraging.

In 18+ and SFW lobbies the kids categories are offered but always **deselected** by default (with a
yellow **Kinder** chip). Switching the rating starts the selected categories over from the new
defaults; the other settings (rounds, times) stay.

On the admin page, the button next to a VIP limits that VIP's lobbies – tap for the next:
**🔞 Ab 18 erlaubt** (no limit) → **🧸 Nur jugendfrei** (never 18+: the switch only toggles SFW and
kids) → **🧒 Kind** (the VIP is a kid: always a kids lobby, no switch). Own shop items become 18+ in a
sub folder `ab18/`, see [Own shop items](shares/shop-items.md).

## VIPs: hosting and remote control

VIP profiles (made on the admin page, protected by a PIN stored as a salted scrypt hash) are the
only ones that can open a lobby (**HOSTEN** on the start page). VIP profiles show up in the profile
picker with a ⭐ but can only be taken with their PIN.

**No login twice:** a device that is still logged in as a VIP (host login, or its VIP player
profile) skips the VIP picker and the PIN – HOSTEN goes straight on; another VIP hosts after a
profile switch. Only a logged-out device picks a VIP and enters the PIN.

**Where HOSTEN leads:** on a TV, laptop or tablet (from iPad mini size) to the host screen
`/tv/<code>` – this screen is the TV. **🎮 Mitspielen** in its top bar joins the lobby on this
screen with the VIP profile (no second PIN): the lobby page `/<code>` in its PC layout, where the
host screen stays with all its buttons. **📺** in the top bar (lit while playing, _Nur hosten_)
goes back to only hosting (the profile leaves the players). The slim **›** tab in front of the
top bar folds it into the corner when its buttons cover the game – only **‹** stays, and a click
unfolds it again; the screen remembers it.

**A PC or a tablet plays:** no phone UI on a big screen (from 900 × 600 px: a PC, a tablet held
sideways). The only difference on a tablet: games with a touch pad (Bombenstimmung, Kart …) fill
its screen with the pad, without the top bar; the owner has the remote's button there. The lobby page `/<code>` shows
the host screen, and the host screen's own **top bar** hovers in the top right corner – with the
player's icons in front of its buttons: 📱 (a motion game is selected: the pairing QR in a popup),
📺 (the owner: only host again), 🕹️, 🚩 (the lobby's VIP), the profile, then the owner's ⏸/▶
(pause, resume), ⏩ (skip) and a red 🏠 (end the game) in a game, 🔊 last – icons only, all the
same height. The profile (its editor in the same place) and the 🕹️ arcade slide in from the
right over the page. In the lobby
the host screen fills the page (the owner's with its buttons, anybody else's read-only; in a team
game the player joins a team with a click on it in the teams column) and keeps clear of the bar
like on a TV. In a game the PC
stays on the page: a game with a PC layout (WideFrame) lays out its gameplay, its side panels
below the bar; any other game shows the TV picture on the left and its phone screen as a column
on the right. The emotes float above it all (see _Emote spam_).

On a phone the lobby opens without a TV: the phone joins it with the VIP profile
(no second PIN – the host login is the proof) and is the remote at `/<code>`; everybody else joins
with the code. A TV can come later (`/tv/<code>` with the VIP's login). `?tv` in the address forces
the big-screen behaviour on a phone. Games that need the big screen are up to the players.

**A PC and a phone with one profile:** motion games (Golf, Bowling) are played on a phone. In
their lobby a PC shows **📱 Handy verbinden** – a QR code with a one-time link (2 minutes) that
gives the phone the PC's profile. While the game runs the phone plays it and the PC shows the TV
picture; afterwards the PC plays on. The host can only start a motion game once every player has
a phone connected – the error names who hasn't.

**Two steps, like on the TV:** in the lobby the remote first shows the lobby and the game list;
**Weiter**, docked at the bottom of the phone, leads to the selected game's settings and teams,
where the docked row has **Zurück** and **Spiel starten**. The step is the room's: the TV and the
remote always show the same one, and in a team game the players pick their teams in the second.
When the game starts, the remote closes by itself; its button opens it again.

**Inviting without a TV:** in the lobby the VIP remote shows the lobby code, **Invite**
(the phone's share sheet – messenger, mail …; where there is none, the link is copied) and 🔳,
the QR code to hold up for the others. The link is `<address>/<code>`, the same as the TV's QR
code.

**Players from the remote:** the remote's lobby view lists the players. **🤖 Bot** adds a bot (up
to 8, to try games out), ✕ removes a bot at once and signs a person out after a second tap – like
the TV's players list. The VIP's own phone has no ✕.

**The TV's players list:** one row per player – the face (with the cosmetics, acting out emotes),
name and title, and ✕: a bot goes at once, a person is signed out after a second click. The
lobby's owner has no ✕. **🤖 +** adds a bot.

1. Admin page (`:8081`) → enter a 4–8 digit PIN next to a profile → **VIP** (or create a new VIP
   with name + PIN).
2. In the lobby that VIP opened, their phone has the remote, a round button that floats above the
   emotes (drag it anywhere, the place is remembered): game selection, settings, start,
   skip, abort, pause, _Nochmal_, sound on the TV, the lobby switches (_Ab 18_, Discord …) – so the
   TV browser needs no mouse. Only the VIP who opened the lobby has the remote: another VIP who
   joins it plays like everybody else. A paused real-time game (Kart, Hordenalarm …) counts down
   3 … 2 … 1 on every screen before it goes on; only Karaoke, Bowling, Golf and Kanu-Cup can't be
   paused.
3. To use the VIP profile on another phone: _Profil wechseln_ → tap the profile with the ⭐ →
   enter the PIN. The PIN screens are login forms with the VIP's name as user name, so the browser
   offers to save the PIN (the lobby code is kept out of the password manager).
4. **Change the PIN:** in the profile (tap your face) → _PIN ändern_ – needs the current PIN; wrong
   ones count like wrong logins. A forgotten PIN is reset on the admin page as before.
5. **Report problems:** the phone of the lobby's VIP has a 🚩 button in the header. Pick a category –
   _Darstellung_ (something looks wrong), _Fehler im Ablauf_ (something does not work) or _Inhalt_
   (question, figure, prompt …) – and a prefilled GitHub issue opens with the context (screen, game,
   device) or the content on screen, plus the running version; you only describe the problem. Content reports only work for
   content shipped with partyslop; for own sets the phone says to fix the own file. `REPORT_URL`
   sets the repository (empty = no button).
6. **Favorite games:** the ♥ in the top right of a game card marks it as a favorite; favorites come
   first in the game selection, sorted by name, the other games follow in their usual order. They
   are stored per VIP: the TV and the remote show the favorites of the VIP who opened the lobby.
7. **Sort the games:** the button above the game list (TV, PC and remote) sorts it by name, length
   or difficulty, in either direction; the cards then show the value. Lengths are rough: default
   settings, about five players. Every screen has its own order and starts with _Standard_ (the
   favorites first).

## AI moderator and Discord bot

- [AI moderator](ai-moderator.md): a voice that comments on the games (Claude or OpenAI).
- [Discord bot](discord-bot.md): posts open lobbies as live cards with a join and a watch (TV view) button.

## Demo mode

On the join page anybody can watch a 60-second demo of any game, played by four bots in an isolated
room (no room code, nothing is stored; `DEMO=0` switches it off).

## Security

- **Brute force protection** (bots guessing lobby codes or PINs): only failed attempts count, so a
  whole party behind one IP joins without trouble. Too many wrong codes lock the IP (1 min / 1 h),
  5 wrong PINs lock that profile's PIN login for 15 minutes (from any IP), too many wrong PINs lock
  the IP for an hour; every failed attempt is answered with a short delay, and new profiles per IP
  are limited.
- **Forgotten lobbies close:** the lobby's VIP keeps it open – their TV sends a heartbeat every 5
  seconds, or they play on a phone (without a TV that phone isn't taken out for being in the
  background). When neither was seen for `HOST_TIMEOUT` seconds, a random VIP still in the lobby
  takes it over (remote, host screen, their rating limit and AI moderator settings); without one the
  lobby ends. Other phones and read-only TV views don't keep it open; a [paired TV](#pairing-a-tv)
  does for `PAIRED_TIMEOUT` seconds.
- One Docker image, **two ports**: the app (start page, phones, host screens – internet OK) and the
  admin page (LAN only). See [Ports & security](../README.md#ports--security).
