# syntax=docker/dockerfile:1

# ------------------------------------------------------------------ build
# Type-checks everything and bundles the browser code (esbuild → dist/web/assets, hashed and
# precompressed .br/.gz). The output is plain JavaScript, so this stage runs on the build
# machine's platform (no emulation for arm64).
FROM --platform=$BUILDPLATFORM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json tsconfig.base.json ./
COPY types ./types
COPY shared ./shared
COPY server ./server
COPY client ./client
COPY public ./public
COPY scripts ./scripts
COPY test ./test
RUN npm run build

# ---------------------------------------------------------------- runtime
FROM node:24-slim

# Layer order matters for the build cache: a step is only reused when every step before it was.
# Rarely changing steps (system packages, npm ci, yt-dlp) come first, the source code after them,
# and the build metadata (a new GIT_SHA every commit) at the very end.

ENV NODE_ENV=production \
    PLAYER_PORT=8080 \
    HOST_PORT=8081 \
    DATA_DIR=/data \
    QUESTIONS_DIR=/questions \
    EMOTES_DIR=/emotes \
    MUSIC_DIR=/music \
    DRAWINGS_DIR=/drawings \
    SONGS_DIR=/songs \
    FIGURES_DIR=/figures \
    CONTENT_DIR=/content \
    VOICES_DIR=/voices \
    PIPER_PYTHON=/opt/piper/bin/python \
    POCKET_TTS_PATH=/opt/pocket-tts/pocket-tts \
    YTDLP_PATH=/opt/yt-dlp/yt-dlp

# ffmpeg: scales animated emote GIFs (server/ffmpeg.ts) – about twice as fast as sharp, better colours
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates ffmpeg && rm -rf /var/lib/apt/lists/*
RUN mkdir -p /data /questions /emotes /figures /content /music /songs /drawings /voices && chown -R node:node /data /music /drawings /emotes

# Piper (github.com/OHF-Voice/piper1-gpl): the AI moderator's own voices, on the CPU (server/moderator/piper.ts)
ARG PIPER_VERSION=1.9.2
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv && rm -rf /var/lib/apt/lists/* \
  && python3 -m venv /opt/piper && /opt/piper/bin/pip install --no-cache-dir "piper-tts==$PIPER_VERSION" \
  && /opt/piper/bin/python -c "import piper_tts"

# Pocket TTS (github.com/kyutai-labs/pocket-tts): more own voices (server/moderator/pocket.ts). The
# standalone program, about 25 MB; it downloads its speech model to /data when there is such a voice.
# The files of release 4.0.1 are named 3.3.0. A new version needs its SHA256SUMS here.
ARG POCKET_TTS_RELEASE=v4.0.1
ARG POCKET_TTS_VERSION=3.3.0
RUN mkdir -p /opt/pocket-tts && node -e "\
  const [arch, sum] = { \
    x64: ['x86_64', '9abff0aa138a804e44052952d8c3bdaae247fb267ca8f4b83fe178897d1a0559'], \
    arm64: ['aarch64', '2b9a727bffd86ea6d73370d675cbd91a7db118f11b7f5a60343c2d5da12b187a'] }[process.arch]; \
  const { POCKET_TTS_RELEASE: r, POCKET_TTS_VERSION: v } = process.env; \
  fetch('https://github.com/kyutai-labs/pocket-tts/releases/download/' + r + '/pocket-tts-' + v + '-' + arch + '-unknown-linux-gnu.tar.gz').then(async (res) => { \
    if (!res.ok) throw new Error('download failed: ' + res.status); \
    const file = Buffer.from(await res.arrayBuffer()); \
    if (require('crypto').createHash('sha256').update(file).digest('hex') !== sum) throw new Error('wrong checksum'); \
    require('fs').writeFileSync('/tmp/pocket-tts.tar.gz', file); \
  });" && tar xzf /tmp/pocket-tts.tar.gz -C /opt/pocket-tts --strip-components=1 --no-same-owner \
  && rm /tmp/pocket-tts.tar.gz && /opt/pocket-tts/pocket-tts --version

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# yt-dlp standalone binary for the build architecture (owned by "node" so "yt-dlp -U" works at runtime).
# CI passes the current release tag (e.g. 2026.12.01), so this layer is downloaded again exactly
# when yt-dlp makes a new release; without it, the latest release is fetched once and then cached.
ARG YTDLP_VERSION=latest
RUN mkdir -p /opt/yt-dlp && node -e "\
  const name = { x64: 'yt-dlp_linux', arm64: 'yt-dlp_linux_aarch64' }[process.arch]; \
  if (!name) { console.log('no yt-dlp build for ' + process.arch); process.exit(0); } \
  const v = process.env.YTDLP_VERSION; \
  const release = !v || v === 'latest' ? 'latest/download/' : 'download/' + v + '/'; \
  fetch('https://github.com/yt-dlp/yt-dlp/releases/' + release + name).then(async (r) => { \
    if (!r.ok) throw new Error('download failed: ' + r.status); \
    require('fs').writeFileSync('/opt/yt-dlp/yt-dlp', Buffer.from(await r.arrayBuffer()), { mode: 0o755 }); \
  });" && chown -R node:node /opt/yt-dlp && (/opt/yt-dlp/yt-dlp --version || true)

# the server runs its TypeScript directly (Node strips the types); the browser code comes compiled
COPY server ./server
COPY shared ./shared
# with the pre-rendered music in public/music/ when CI put it into the build context (music.yml)
COPY public ./public
COPY --from=build /app/dist ./dist
COPY i18n ./i18n
COPY content ./content

COPY docker-entrypoint.sh /usr/local/bin/partyslop-entrypoint

# Build metadata, deliberately last: GIT_SHA changes with every commit, and a changed ARG/ENV makes
# every later step miss the cache. Keep RUN and COPY steps above this block.
# shown on the admin page: the release (CI sets it for releases) or the commit the image was built from
ARG APP_VERSION=""
ARG GIT_SHA=""
# the branch of a pull-request image (its Docker tag, e.g. "feat-xyz"); empty for :beta and releases
ARG IMAGE_TAG=""
# "stable" for releases (:latest) – hides the beta games unless BETA_GAMES=1; "beta" for :beta
ARG RELEASE_CHANNEL=beta
ENV APP_VERSION=$APP_VERSION \
    GIT_SHA=$GIT_SHA \
    IMAGE_TAG=$IMAGE_TAG \
    RELEASE_CHANNEL=$RELEASE_CHANNEL

# Starts as root only to fix the owner of /data, /music, /drawings and /emotes (bind mounts created by the host,
# e.g. Unraid appdata), then runs as PUID:PGID (default 1000 = "node"; Unraid: 99/100).
ENV PUID=1000 PGID=1000
ENTRYPOINT ["partyslop-entrypoint"]

VOLUME ["/data", "/music", "/drawings"]
EXPOSE 8080 8081 8443
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PLAYER_PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/index.ts"]
