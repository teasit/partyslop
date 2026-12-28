# Agent instructions

Many people work on partyslop through coding agents. These rules keep the games built the same
way, so that one game's fix or feature helps every other game. The details live in the linked
docs; read [Writing a game](server/games/README.md) before you add or change a game.

## Formatting

For changes to JavaScript, TypeScript, CSS, HTML, JSON, or JSONC files, run
`npm run format -- <files>` on the files you changed, then
`npm run format:check -- <files>`. Formatting is applied to whole files, so do not
reformat files containing unrelated user changes without permission. Do not
reformat unrelated files.

## House rules

1. **No new frameworks.** Screens are Preact, stages are PixiJS (2D, or 3D with `@pixi/3d`
   through [`/js/common/3d`](client/js/common/3d/README.md)), the server is plain Node with `ws`,
   bundles are esbuild. Don't add another UI framework, engine, state library or server framework.
   A new dependency of any kind needs a reason in the PR description.
2. **Use the kit first.** Before you write a timer, intro, standings, card hand, text entry, game
   pad, game loop or 3D scene, look in the [kit](server/games/README.md#kit-at-a-glance):
   `/js/ui`, `/js/common`, `server/kit`, `RoundGame`. Use what is there, even if it needs a small
   option added.
3. **Promote, don't copy.** When a second game needs something that one game has, move it into
   the kit (with a test and a row in the kit table) and use it from both games. Don't copy it
   into the second game.
4. **A game keeps to its own files.** Everything a game needs is a `GameDef` field or a file in
   its own folders; don't add it to shared lists
   ([Keep a new game in its own files](server/games/README.md#keep-a-new-game-in-its-own-files)).
5. **Changing shared code moves every caller.** If you change a kit or core API, update every
   game that uses it in the same PR. No second copy with the new behaviour, no games left on the
   old one.
6. **Tests are a contract.** Never delete, skip or loosen a test, or raise a timeout or limit,
   to make a change pass. If behaviour changes on purpose, change the test and say why in the PR
   description.
7. **The server is the authority.** Check every field of every phone message. For reaction times
   and deadlines use `ctx.elapsed`, `ctx.actedAt` and `ctx.grace`, not `Date.now()`
   ([`ctx` API](server/games/README.md#ctx-api-gamectxdrawingtypes)).
8. **Docs follow code.** A new or changed kit part gets its row in
   [Writing a game](server/games/README.md); a new game gets its page in `docs/games/`.

A pull request that changes shared code or an existing test is checked against these rules by
Claude (the required check **Core review**, see
[docs/development.md](docs/development.md#core-review)). Only the owner can overrule it.

## When a merged feature is redesigned

The release notes are made from the messages of merged commits. So if your change replaces, reverts
or redesigns a feature that is merged but **not released yet**, the notes would announce something
that no longer exists. Notice this yourself, without being asked:

1. Is the feature's commit newer than the last release (`CHANGELOG.md`, the latest tag)? If it is
   already released, leave its PR alone: your own PR title describes the change.
2. If not, add a `BEGIN_COMMIT_OVERRIDE` block to the description of the **old, merged PR**, just
   before your PR is merged. Never rewrite `main` for this. The format, the timing and the limits
   for PRs with several commits are in
   [Correcting the release notes](docs/development.md#correcting-the-release-notes).
3. Say in your PR description which PR you corrected and how. If you can't edit it, say that
   instead, with the block ready to paste.

## Before you open a PR

- Did you search the kit for what you built? Could another game use what you built?
- Did you delete, skip or loosen a test, or raise a limit? Then say why in the PR description.
- Did you change shared code? Then every game that uses it is updated, and the docs too.
- Did you add a dependency? Then the PR description says why the existing stack can't do it.
- Does it replace something merged since the last release? Then
  [correct the old PR's release note](#when-a-merged-feature-is-redesigned).
- Is the PR title a [Conventional Commit](docs/development.md#commits--releases) with the game
  or area as scope?
