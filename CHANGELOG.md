# Changelog

## [0.9.0](https://github.com/teasit/partyslop/compare/v0.8.0...v0.9.0) (2026-12-12)


### ⚠ BREAKING CHANGES

* **songs:** YTDLP_COOKIES and the /config mount are gone. If your cookies live in /config/youtube-cookies.txt, upload that file once on the admin page (Song Quiz – YouTube cookies), then remove the mount.

### Features

* **game:** make "Mühle" and "Deine Mutter Battle" released ([e479fcf](https://github.com/teasit/partyslop/commit/e479fcf3ecf0defdef260d62cef5f4f37de03dc5))
* **music:** techno for the action games, skip tracks on the TV ([#79](https://github.com/teasit/partyslop/issues/79)) ([5addb9d](https://github.com/teasit/partyslop/commit/5addb9dbb939d91fd16d0f7875bc996549c2f635))
* **songs:** YouTube cookies only via the admin page, drop the /config mount ([2ab0384](https://github.com/teasit/partyslop/commit/2ab0384e508a936b35f7103468fdd3549b390add))

## [0.8.0](https://github.com/teasit/partyslop/compare/v0.7.0...v0.8.0) (2026-12-12)


### Features

* **admin:** item gallery with the gold prices of common items and tiers ([08603da](https://github.com/teasit/partyslop/commit/08603da0ff89b55c44f9b69fbbd6509e200dda0c))
* **items:** built-in items as PNG + JSON files; one body width ([811335e](https://github.com/teasit/partyslop/commit/811335e1f34476549ed5e1a5da5ad12957760b41))
* **items:** own shop items as PNG + JSON; built-in items export as templates ([5f7a86e](https://github.com/teasit/partyslop/commit/5f7a86e814a2ffc4ff5a0994bbd40c6d6ca4f607))
* **latency:** fair timing for remote players, synced clocks, smooth ticks ([125d423](https://github.com/teasit/partyslop/commit/125d423cd7ca41bc0d4821cd1039ea4ba6643e89))
* **preview:** phone screens in the preview; countdowns as signals ([4b57480](https://github.com/teasit/partyslop/commit/4b5748097af468c0a7c79aca7ff310e657c57952))
* **ui:** Face keeps its node when the pose changes; width signal; GameIcon fallback ([21d363d](https://github.com/teasit/partyslop/commit/21d363d397b8672a2570cdad2464b1e8cf35a13e))
* **ui:** Preact screens for games – kit in client/js/ui, Zeitstrahl's TV as the first ([807f8bf](https://github.com/teasit/partyslop/commit/807f8bf5752b5981319b8085ca1b99c7d49e2013))


### Bug fixes

* **bowling:** phone swipe mode when the sensor probe settles before the effect ([a610373](https://github.com/teasit/partyslop/commit/a6103738389aa78f18e4979df8552d93e8d37946))
* item colors, game clocks, empty lobbies, realtime time steps ([bd480e5](https://github.com/teasit/partyslop/commit/bd480e5d479c5401df9fb428b9ff1cc359987263))
* **preview:** still mode stops the server clock; game events from the first render ([4595997](https://github.com/teasit/partyslop/commit/4595997b7cf3469b2b14b7c383fe7bf1dc16e98b))


### Performance

* **media:** emote pictures load in the background, each one as soon as it is ready ([a01f961](https://github.com/teasit/partyslop/commit/a01f961b6cad7931cd9106bdfcc2d4ab11aabc92))

## [0.7.0](https://github.com/teasit/partyslop/compare/v0.6.0...v0.7.0) (2026-12-12)


### Features

* **admin:** custom emotes panel with uploads, cropping and animated GIF emotes ([f4e996f](https://github.com/teasit/partyslop/commit/f4e996f171692d83460e13920927c22af37d667a))
* **admin:** manage Song Quiz YouTube downloads and Premium cookies ([de1ffd9](https://github.com/teasit/partyslop/commit/de1ffd939bb2f759d6ea5d64472a2db5159bcac0))
* **admin:** pick your browser for the YouTube cookie command ([ff373ad](https://github.com/teasit/partyslop/commit/ff373ad516ebff49873b6bb91382d9e4dfb81a1f))
* **admin:** test the YouTube login with an age-restricted song ([33b167a](https://github.com/teasit/partyslop/commit/33b167a2acad79684fd280a2cc1789fcb0cbe07b))
* **arcade:** Flattermaus – tap to flap a bat through a cave ([606c88d](https://github.com/teasit/partyslop/commit/606c88d4635f8a8237f4cd5554f8369e3d3f5fcb))
* **emotes:** bigger emotes get more pixels, not bigger pixels ([2d59754](https://github.com/teasit/partyslop/commit/2d59754d1f23a0b51654cd8866cf1805d4ba3a0c))
* **emotes:** emoji list editor, sticker editor, S/M/L sizes with cooldowns, 18+ and new TV animation ([99df24c](https://github.com/teasit/partyslop/commit/99df24cd2dad2dabb66d1bcd45f1f4c9e0777371))
* **emotes:** pop up in empty space only, never over the game ([c4d62d0](https://github.com/teasit/partyslop/commit/c4d62d08b182ad405ce24146bc3146a411cfc86e))
* **emotes:** still emotes rise in, favorites, pull-up emote panel ([79165e9](https://github.com/teasit/partyslop/commit/79165e9ddab13bab9d7bbeaf8d6f474cf9af77de))
* **game:** Deine Mutter Battle – yo-mama jokes, Pointen Duell style ([183330b](https://github.com/teasit/partyslop/commit/183330beb6c781f615ed46b736956ba12b9b2b9f))
* **game:** Panzerschlacht server – terrain, volley simulation, rounds, bots ([4952cf6](https://github.com/teasit/partyslop/commit/4952cf650f9f681d29c818e7bb1d7d869bb3c3de))
* **game:** Panzerschlacht TV, phone pad, preview, icon and docs ([875509b](https://github.com/teasit/partyslop/commit/875509bc57f8db9e14feb1e9f4d417ed0689a8ab))
* **game:** Schlangengrube – a snake arena for up to 16 players ([fdf28af](https://github.com/teasit/partyslop/commit/fdf28af2af49189662688c3a505cc56a5c015c7a))
* **music:** 10 suspense tracks that build up with the stakes – poker and quiz ([97acae2](https://github.com/teasit/partyslop/commit/97acae2bd4e1ac7c25a338abd4027f3804f0de56))
* **mutter:** clearer setting names, "Mischen" for sentence starters ([183330b](https://github.com/teasit/partyslop/commit/183330beb6c781f615ed46b736956ba12b9b2b9f))
* **mutter:** redesign Deine Mutter Battle as live 1v1 roast battles ([183330b](https://github.com/teasit/partyslop/commit/183330beb6c781f615ed46b736956ba12b9b2b9f))
* **mutter:** the TV reads the jokes out (optional AI voice) ([183330b](https://github.com/teasit/partyslop/commit/183330beb6c781f615ed46b736956ba12b9b2b9f))


### Bug fixes

* **admin:** keep the scroll position when the panels refresh ([ece1b40](https://github.com/teasit/partyslop/commit/ece1b403c0d678b01a685b173182864f2004c8a7))
* **bowling:** emotes on the TV, 3D pins, busy neighbour lanes, turn nudge without vibration ([334a1da](https://github.com/teasit/partyslop/commit/334a1da2cc8a61325f105c7f17e67afc8d315dc4))
* **mutter:** a round is one exchange – battles are best of X rounds ([183330b](https://github.com/teasit/partyslop/commit/183330beb6c781f615ed46b736956ba12b9b2b9f))
* **mutter:** knocked-out players don't write jokes in the top-ups ([183330b](https://github.com/teasit/partyslop/commit/183330beb6c781f615ed46b736956ba12b9b2b9f))
* **mutter:** restore what the rebase onto main dropped, Prettier format ([183330b](https://github.com/teasit/partyslop/commit/183330beb6c781f615ed46b736956ba12b9b2b9f))
* **songs:** clips follow the music volume, "Song Quiz" as the track, winner outline ([7b037ad](https://github.com/teasit/partyslop/commit/7b037adfedc248128ef445ec7c423a48727f536f))
* **songs:** crisper vinyl, smoother fade-out, name form below timeline ([eb6eb40](https://github.com/teasit/partyslop/commit/eb6eb40d21afde80c30c09f8adc7ad869c26cc6d))
* **songs:** give every yt-dlp run its own copy of the YouTube cookies ([f04c36e](https://github.com/teasit/partyslop/commit/f04c36e650fb92fe09e3f8618f298f42529f8768))
* **songs:** the "click to play" button could not be clicked with a mouse ([1ad0433](https://github.com/teasit/partyslop/commit/1ad0433f98d4cdbe0f5af1b95998db146f5333ab))
* **ui:** VIP remote button shows a TV remote instead of a gamepad ([2b5dde5](https://github.com/teasit/partyslop/commit/2b5dde535a9245de9fa6c2bec10737965345f451))

## [0.6.0](https://github.com/teasit/partyslop/compare/v0.5.0...v0.6.0) (2026-12-11)


### Features

* add Prettier configuration and formatting instructions ([21ddd14](https://github.com/teasit/partyslop/commit/21ddd14118bc2f517cb5a9a5adf0e0b27d2a25e8))
* **arcade:** Korbwurf – throw strength bars and a real-looking spinning basketball ([a19d61c](https://github.com/teasit/partyslop/commit/a19d61ce76f4fde7dc277d0cdfe68c4bb1f1eaa1))
* **lobby:** VIPs mark favorite games with a heart, listed first ([89a9f82](https://github.com/teasit/partyslop/commit/89a9f8265fd1950d400c8bd2b0ec36c1d8921ddf))
* **wimmel:** Wimmelbild – find the one wanted person in a crowded picture ([8b359d7](https://github.com/teasit/partyslop/commit/8b359d758511d762e057b024e8efb6da78048ea9))
* **zeitstrahl:** new game – sort historical events into your timeline ([4863b82](https://github.com/teasit/partyslop/commit/4863b82d0d38e49ecdd544e38aa914be8600ab18))


### Bug fixes

* keep the bot's version status on new sessions, keep a game bot's this in event ([d2c4155](https://github.com/teasit/partyslop/commit/d2c41557b7af5a8e305ac6c4891e8b34af78d5b4))
* **ui:** volume slider has step 10 instead of 1 for usability ([2b8a303](https://github.com/teasit/partyslop/commit/2b8a3035d7356200f242c4a262d3814b03349ef7))

## [0.5.0](https://github.com/teasit/partyslop/compare/v0.4.0...v0.5.0) (2026-12-10)

### Features

- **discord:** show the image version as the bot's status ([f373fc1](https://github.com/teasit/partyslop/commit/f373fc17afebe2ae1465e6510aa38628fd8a8316))
- **durak:** Schieben, reacting avatar heads on the TV, clown hat for the Dummkopf ([#35](https://github.com/teasit/partyslop/issues/35)) ([b122d9c](https://github.com/teasit/partyslop/commit/b122d9cfa5117de1c9680d6a7e8386fac236a09f))
- **game:** Pärchenjagd and Reimschlacht out of beta ([8691a22](https://github.com/teasit/partyslop/commit/8691a224438ead71482c7645fcb2753c8ef14925))
- **icons:** kick icon shows a foot mid-kick ([d49fda0](https://github.com/teasit/partyslop/commit/d49fda010fec68307461878822f3897e30444146))
- **rap:** own rhyme words by default, gendered setup lines, no ad-libs from the rap voice ([67ac843](https://github.com/teasit/partyslop/commit/67ac8438dbc07af447963cc656a638e91c74c621))
- **remote:** music volume slider and current track on the VIP phone remote ([b1cf5e2](https://github.com/teasit/partyslop/commit/b1cf5e20b5161f6f448e9dbf7afd02b6ce864deb))
- **shop:** premium skins – 5 legendary, 2 epic ([42eed9e](https://github.com/teasit/partyslop/commit/42eed9ebb6962594888a37b7c678bdc361b59a6d))
- **ui:** Improve mobile client and profile UI ([9b7b4b3](https://github.com/teasit/partyslop/commit/9b7b4b311f1632bf910bc757722b85d66856e9d8))
- **ui:** motto "Minispiele für den Fernseher", social preview with the new branding ([8810fa6](https://github.com/teasit/partyslop/commit/8810fa6051fa6a8bf6251a1376b2c81e1b23ce75))
- **ui:** music button opens a volume popover with the current track ([07b0a4d](https://github.com/teasit/partyslop/commit/07b0a4d3163588ff6ba976053c8c1a080a1fc36b))
- **ui:** replace interface emoji with custom pixel-art icons ([230fdc6](https://github.com/teasit/partyslop/commit/230fdc63d8fb9e758897e8dfb3f90ef0d6d617c2))
- **ui:** TV buddy logo, PARTY📺SLOP wordmark and PARTYSLOP tab titles ([#33](https://github.com/teasit/partyslop/issues/33)) ([12ee3dc](https://github.com/teasit/partyslop/commit/12ee3dc08f130c77e04f9e031c6ee9f64020189f))
- **vip:** save the VIP PIN in the browser and let VIPs change it ([7d0cc83](https://github.com/teasit/partyslop/commit/7d0cc83ae517bdeb4beebc66a08d44074cddb483))

### Bug fixes

- **lobby:** no red slash on the new-profiles toggle ([e0e33df](https://github.com/teasit/partyslop/commit/e0e33dfe7234324909133da51754c8f4775f116e))
- **memory:** no sad sound for a wrong pair, only when the time runs out ([0d746b3](https://github.com/teasit/partyslop/commit/0d746b3a382087050dd06740f36b2050970bbcca))
- **memory:** same card grid on the phone as on the TV, played sideways only ([6e467c5](https://github.com/teasit/partyslop/commit/6e467c5e6f3d34fd22c9f9515ece797fc2c40441))
- **social-preview:** count stable games only, so a new beta game doesn't change the image ([adaac61](https://github.com/teasit/partyslop/commit/adaac619c36989fa20eb3cb4fd8f654584acc3ea))
- **ui:** show "sign out all devices" on its own line in kick mode ([fed03c1](https://github.com/teasit/partyslop/commit/fed03c1652453f2cb4295404d3c80548644eaec6))

## [0.4.0](https://github.com/teasit/partyslop/compare/v0.3.0...v0.4.0) (2026-12-10)

### Features

- **arcade:** Hühnerschreck – multi-hits, reload button, golden speedster ([e3ee778](https://github.com/teasit/partyslop/commit/e3ee778dffa814988b3d60f69a82e72fed335115))
- **bots:** robot head as the default skin for bots ([1ebdad2](https://github.com/teasit/partyslop/commit/1ebdad2981bfea595d8f1a6a24d99f076f21b0e7))
- **game:** Bombenstimmung, a grid bomb arena game with up to 2×8 players ([#13](https://github.com/teasit/partyslop/issues/13)) ([0c678ee](https://github.com/teasit/partyslop/commit/0c678ee1c870d7016c74f92c9d2e75e1a84caaa8))
- **icons:** pixel-art SVG icons for every game ([#9](https://github.com/teasit/partyslop/issues/9)) ([7918163](https://github.com/teasit/partyslop/commit/7918163add2c870d57662c2bfa640ce789bfe0ca))
- **icons:** show the pixel-art game icons instead of emoji ([fb290ad](https://github.com/teasit/partyslop/commit/fb290ad53810d9375d43066ebb6ba6b47b3bbe35))
- **moderator:** remember players and know how they look ([#15](https://github.com/teasit/partyslop/issues/15)) ([bca2d19](https://github.com/teasit/partyslop/commit/bca2d19e70baf8d990eece54463a427c4735d058))

### Bug fixes

- **muehle:** don't replay the drop animation when another board moves ([8d9e972](https://github.com/teasit/partyslop/commit/8d9e972ebb0d5d4a9bc61fafd75fa555bcf9f8c1)), closes [#21](https://github.com/teasit/partyslop/issues/21)
- **remote:** edit the AI moderator settings from the phone remote ([2534271](https://github.com/teasit/partyslop/commit/25342719bfbe2fa1f790861b75f486e362c0f33d))
- **stats:** only show core and current-game stats after a game ([3eb2aa6](https://github.com/teasit/partyslop/commit/3eb2aa6fa0be47ddfd032c3775033f47af9cf5b7))
- **ui:** reserve space for player titles so avatars share one height ([2fbc8ae](https://github.com/teasit/partyslop/commit/2fbc8ae0be0631839ad4a850cce0f76b91cb0783))

## [0.3.0](https://github.com/teasit/partyslop/compare/v0.2.0...v0.3.0) (2026-12-07)

### Features

- **discord:** add watch button linking to the read-only TV view ([fab363e](https://github.com/teasit/partyslop/commit/fab363e460c8f527fd92b9791af641ebe6066457))
- **i18n:** English UI and per-language content infrastructure ([d22f0c5](https://github.com/teasit/partyslop/commit/d22f0c500b3a5c02dee57e1847ebf110ffa2de6f))

## [0.2.0](https://github.com/teasit/partyslop/compare/v0.1.0...v0.2.0) (2026-12-07)

### Features

- remove server-side avatars (clients must upload them themselves) for simplicity ([89ce0b7](https://github.com/teasit/partyslop/commit/89ce0b78f0c99a912b4e2eee04b60b57879c6b3c))

### Bug fixes

- **admin:** tidy profile rows layout ([989653a](https://github.com/teasit/partyslop/commit/989653ad6ba96c34cc91e206aeb51c5b026c625b))

## 0.1.0 (2026-12-07)

### Features

- release channels – :beta for every main commit, :latest only via release-please ([#1](https://github.com/teasit/partyslop/issues/1)) ([793f1be](https://github.com/teasit/partyslop/commit/793f1be5f04930294761a9de9cbd7f94746c395f))
