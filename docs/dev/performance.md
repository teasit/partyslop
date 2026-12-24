# Performance

The games should run on a **Raspberry Pi 4** as the TV and on cheap phones. Two rules follow:

- **The server does as little as possible.** It checks input and decides; the TV and the phones
  simulate, interpolate and draw. A message goes out when something changed.
- **No latency is traded for smoothness.** No jitter buffers, no delayed input. A slow device gets
  fewer pixels and, as the last step, every second frame.

Sound has its own page: [audio-performance.md](audio-performance.md).

## Measuring

`scripts/perf.ts` starts a real server, fills a room with bots, opens the real TV and phone pages in
headless Chromium and prints what they cost:

```sh
node scripts/build-web.ts                    # measure the bundles that ship (--dev: readable profiles)
node scripts/perf.ts blast kart --phone      # TV and phone of two games, 8 players
node scripts/perf.ts --all --out before.json
node scripts/perf.ts --compare before.json after.json     # a Markdown table
node scripts/perf.ts snake --profile         # the functions that take the time
node scripts/perf.ts golf --server-only      # the server's CPU and the bytes it sends
```

How to read it:

- **fps slow** is the frame rate with the main thread slowed down six times: about one core of a
  Pi 4. The goal is 60, at least a steady 30.
- Without `--hw` WebGL is drawn by the CPU. **gpu ms/frame** then stands for the pixels a weak
  graphics chip has to fill; frame rates of WebGL games mean nothing in this mode.
- With `--hw` WebGL runs on the graphics card and **fps slow** is the CPU's side alone.
- **tex/s** and **buf KB/s** should be near 0 in a calm scene: pictures and shapes belong on the
  graphics chip once.
- **shaders** counts programs built during play. Each one can stop the picture of a weak device for
  a moment.
- Bots play at random. Run a measurement twice before you believe a difference below 15 %.

It is an estimate, not a Pi: memory bandwidth, heat and the video driver are not in it.
