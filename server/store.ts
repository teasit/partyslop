import fs from 'node:fs';
import path from 'node:path';
import { randomId } from './util.ts';
import type { ContentTrackData, DbData, Profile, VipContentTracking } from './types.ts';

/** A change is written after this long … */
const SAVE_MS = 300;
/**
 * … but the whole file at most this often: some games count something every second (pieces, rows,
 * hits), and each write is the whole database – on a Raspberry Pi 20 ms and more in which every
 * realtime game stands still, and an SD card that wears out.
 */
const SAVE_EVERY_MS = 5000;

/** So many devices a profile remembers as its own (Profile.owners); the oldest goes first. */
const MAX_OWNERS = 8;

/**
 * Tiny JSON-file database. Everything lives in memory and is flushed (debounced) to <dataDir>/db.json.
 * Without a folder (dir = null) nothing is ever written – used by the demo rooms.
 */
export class Store {
  dir: string | null;
  file: string | null;
  data: DbData = { version: 1, profiles: {}, devices: {}, hostSessions: {}, gameData: {} };
  timer: NodeJS.Timeout | null = null;
  /** when the file was last written */
  writtenAt = 0;
  /** a write is on its way to the disk */
  writing = false;
  /** counts the writes: one that a flush() overtook is thrown away */
  writes = 0;
  /** profiles that only live in memory (lobby bots): never saved and not in profiles() */
  transient = new Map<string, Profile>();

  constructor(dir: string | null) {
    this.dir = dir;
    this.file = dir ? path.join(dir, 'db.json') : null;
    if (!dir || !this.file) return;
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(this.file)) {
      try {
        Object.assign(this.data, JSON.parse(fs.readFileSync(this.file, 'utf8')));
      } catch (e) {
        const backup = `${this.file}.corrupt-${Date.now()}`;
        console.error(`[store] db.json konnte nicht gelesen werden, Sicherung unter ${backup}`, e);
        fs.copyFileSync(this.file, backup);
      }
    }
    // profiles from before they belonged to anybody: the device that plays with one owns it
    const unowned = new Set(Object.values(this.data.profiles).filter((p) => !p.owners));
    for (const [hash, d] of Object.entries(this.data.devices)) {
      const p = d.profileId ? this.data.profiles[d.profileId] : null;
      if (p && unowned.has(p)) this.own(p, hash);
    }
  }

  /** From now on this profile belongs to this device (too). */
  private own(p: Profile, hash: string) {
    p.owners = [...(p.owners ?? []).filter((h) => h !== hash), hash].slice(-MAX_OWNERS);
  }

  /** A profile belongs to this device – its token stays valid as a proof, even signed out. */
  isOwner(hash: string): boolean {
    const has = (p: Profile) => !!p.owners?.includes(hash);
    return Object.values(this.data.profiles).some(has) || [...this.transient.values()].some(has);
  }

  /** Only this device's from now on: every other one is signed out of the profile. */
  ownOnly(p: Profile, hash: string) {
    p.owners = [hash];
    for (const [h, d] of Object.entries(this.data.devices))
      if (h !== hash && d.profileId === p.id) d.profileId = null;
    this.save();
  }

  /** Admin: nobody's profile again (a lost phone, a forgotten PIN) – the next phone gets it. */
  release(p: Profile) {
    p.owners = [];
    delete p.pin;
    for (const d of Object.values(this.data.devices)) if (d.profileId === p.id) d.profileId = null;
    this.save();
  }

  save() {
    if (this.timer || !this.file) return;
    const wait = Math.max(SAVE_MS, this.writtenAt + SAVE_EVERY_MS - Date.now());
    this.timer = setTimeout(() => void this.write(), wait);
  }

  /** Writes the file without waiting for the disk. */
  private async write() {
    this.timer = null;
    if (!this.file) return;
    // a slow disk: one after the other
    if (this.writing) return this.save();
    this.writing = true;
    this.writtenAt = Date.now();
    const n = ++this.writes;
    const tmp = `${this.file}.new`;
    try {
      await fs.promises.writeFile(tmp, JSON.stringify(this.data));
      // no await between the check and the rename: a flush() in the meantime has newer data
      if (n === this.writes) fs.renameSync(tmp, this.file);
      else fs.rmSync(tmp, { force: true });
    } catch (e) {
      console.error('[store] db.json konnte nicht geschrieben werden', e);
    }
    this.writing = false;
  }

  /** Writes the file now and waits for it (shutdown). */
  flush() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.file) return;
    this.writtenAt = Date.now();
    this.writes++;
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data));
    fs.renameSync(tmp, this.file);
  }

  profile(id: string | null | undefined): Profile | null {
    return (id && (this.data.profiles[id] || this.transient.get(id))) || null;
  }

  profiles(): Profile[] {
    return Object.values(this.data.profiles).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }

  findByName(name: string): Profile | null {
    const n = name.toLocaleLowerCase('de');
    return this.profiles().find((p) => p.name.toLocaleLowerCase('de') === n) || null;
  }

  createProfile({ name, color, gender }: Pick<Profile, 'name' | 'color' | 'gender'>): Profile {
    const p: Profile = {
      id: randomId(9),
      name,
      color,
      ...(gender ? { gender } : {}),
      image: 0,
      createdAt: Date.now(),
      stats: { gamesPlayed: 0, gamesWon: 0, games: {} },
      achievements: {},
    };
    this.data.profiles[p.id] = p;
    this.save();
    return p;
  }

  deleteProfile(id: string) {
    delete this.data.profiles[id];
    if (this.data.contentTracking) delete this.data.contentTracking[id];
    for (const d of Object.values(this.data.devices)) if (d.profileId === id) d.profileId = null;
    for (const [h, s] of Object.entries(this.data.hostSessions))
      if (s.profileId === id) delete this.data.hostSessions[h];
    this.save();
  }

  /** A lobby guest stays for good: a saved profile from now on, everything it earned included. */
  keepTransient(p: Profile) {
    if (!this.transient.delete(p.id)) return;
    delete p.guest;
    this.data.profiles[p.id] = p;
    this.save();
  }

  /** Removes a profile that only lived in memory (lobby guest) and unbinds its devices. */
  dropTransient(id: string) {
    if (!this.transient.delete(id)) return;
    for (const d of Object.values(this.data.devices)) if (d.profileId === id) d.profileId = null;
    this.save();
  }

  /**
   * This device plays with this profile (null: none) – the only one, unless `shared`: a PC and
   * its phone, paired (/api/profile/pair/claim), keep it both. The profile belongs to it from now
   * on: check Auth.mayTake (or a PIN) first.
   */
  bindDevice(hash: string, profileId: string | null, shared = false) {
    for (const [h, d] of Object.entries(this.data.devices)) {
      if (!shared && h !== hash && profileId && d.profileId === profileId) d.profileId = null;
    }
    if (this.data.devices[hash]) this.data.devices[hash].profileId = profileId;
    const p = this.profile(profileId);
    if (p) this.own(p, hash);
    this.save();
  }

  /** The content tracking of one VIP (created on demand). */
  vipTracking(owner: string): VipContentTracking {
    const all = (this.data.contentTracking ??= {});
    return (all[owner] ??= { games: {}, adminResets: 0 });
  }

  contentTrack(owner: string, ns: string): ContentTrackData {
    return (this.vipTracking(owner).games[ns] ??= { used: [], resets: 0 });
  }

  /** Admin: forget what a VIP has seen (one namespace or everything). */
  resetTracking(owner: string, ns?: string) {
    const v = this.vipTracking(owner);
    if (ns) delete v.games[ns];
    else v.games = {};
    v.adminResets++;
    v.lastAdminReset = Date.now();
    this.save();
  }

  gameData(gameId: string): Record<string, any> {
    this.data.gameData[gameId] ??= {};
    return this.data.gameData[gameId];
  }
}
