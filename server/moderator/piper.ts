/**
 * Piper voices: a Python process of this server (piper_worker.py with the package piper-tts) that
 * starts with the first line and then keeps its models loaded. Lines go in and WAVs come back over
 * stdin / stdout – no port, no extra container. In the Docker image PIPER_PYTHON is set.
 */
import { spawn, type ChildProcessByStdio } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import type { LocalVoice, Synth } from './local-voices.ts';

const WORKER = path.join(import.meta.dirname, 'piper_worker.py');

type Child = ChildProcessByStdio<Writable, Readable, Readable>;
interface Waiting {
  resolve: (wav: Buffer) => void;
  reject: (e: Error) => void;
  timer: NodeJS.Timeout;
}

export class PiperSynth implements Synth {
  python: string;
  timeoutMs: number;
  private child: Child | null = null;
  /** the lines sent to `child`, answered in this order */
  private waiting: Waiting[] = [];

  constructor(python: string, timeoutMs: number) {
    this.python = python;
    this.timeoutMs = timeoutMs;
  }

  speak(voice: LocalVoice, text: string, rate: number): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const child = (this.child ??= this.start());
      const timer = setTimeout(
        () => this.stop(child, `Piper: keine Antwort nach ${this.timeoutMs} ms`),
        this.timeoutMs,
      );
      this.waiting.push({ resolve, reject, timer });
      child.stdin.write(`${JSON.stringify({ model: voice.file, text, rate })}\n`);
    });
  }

  private start(): Child {
    const child = spawn(this.python, [WORKER], {
      cwd: os.tmpdir(),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let log = '';
    child.stderr.on('data', (d) => (log = (log + d).slice(-500)));
    readline.createInterface({ input: child.stdout }).on('line', (line) => {
      if (this.child === child) this.answer(child, line);
    });
    child.stdin.on('error', () => {}); // it ended: 'close' follows
    child.on('error', (e) => this.stop(child, `Piper startet nicht: ${e.message}`));
    child.on('close', () =>
      this.stop(child, `Piper hat sich beendet: ${log.trim().split('\n').at(-1) || '?'}`),
    );
    // an idle worker doesn't keep the server alive (it ends with the closed stdin)
    child.unref();
    for (const s of [child.stdin, child.stdout, child.stderr])
      (s as unknown as { unref?: () => void }).unref?.();
    return child;
  }

  private answer(child: Child, line: string) {
    let a: { wav?: string; error?: string };
    try {
      a = JSON.parse(line);
    } catch {
      return this.stop(child, 'Piper: unverständliche Antwort');
    }
    const w = this.waiting.shift();
    if (!w) return;
    clearTimeout(w.timer);
    if (a.wav) w.resolve(Buffer.from(a.wav, 'base64'));
    else w.reject(new Error(`Piper: ${a.error || 'keine Audiodaten'}`));
  }

  /** The worker is gone or stuck: everything that waits fails, the next line starts a new one. */
  private stop(child: Child, reason: string) {
    if (this.child !== child) return;
    this.child = null;
    child.kill('SIGKILL');
    for (const w of this.waiting.splice(0)) {
      clearTimeout(w.timer);
      w.reject(new Error(reason));
    }
  }
}
