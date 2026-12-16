// Keeps the list on this phone and in a private GitHub repo (list.json).
// Changes show at once and wait in a queue until GitHub has them, so bad signal
// in the shop never loses a tick.
import { applyOp, emptyState } from './core.js';
import { toB64, fromB64 } from './login.js';

const newDoc = () => ({ rev: 0, seen: [], state: emptyState() });
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');

export class Store {
  /** login: {api, repo, token}. storage: localStorage-like. onChange(): something to redraw. */
  constructor(login, storage, onChange = () => {}) {
    Object.assign(this, { login, storage, onChange, status: 'ok', checked: false, etag: null, sha: undefined });
    this.doc = this.load('doc') ?? newDoc();
    this.pending = this.load('pending') ?? [];
    this.refresh();
  }

  load(key) { try { return JSON.parse(this.storage.getItem('shop.' + key)); } catch { return null; } }
  save(key, value) { try { this.storage.setItem('shop.' + key, JSON.stringify(value)); } catch { /* storage full or blocked */ } }

  /** What the screen shows: the shared list plus this phone's unsent changes. */
  refresh() {
    this.state = structuredClone(this.doc.state);
    for (const op of this.pending) applyOp(this.state, op);
  }

  setStatus(status) {
    if (this.status === status) return;
    this.status = status;
    this.onChange();
  }

  change(op) {
    this.pending.push({ ...op, op: newId(), at: Date.now() });
    this.save('pending', this.pending);
    this.refresh();
    this.onChange();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.sync(), 700); // several quick taps become one save
  }

  request(path, options = {}) {
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 20_000).unref?.();
    if (path === 'list.json') this.stop = stop; // a photo being saved is never cut off
    return fetch(`${this.login.api}/repos/${this.login.repo}/contents/${path}`, {
      cache: 'no-store', signal: stop.signal, ...options,
      headers: { authorization: `Bearer ${this.login.token}`, accept: 'application/vnd.github+json', ...options.headers },
    });
  }

  /** Fetch news and send what is waiting. Safe to call at any time. */
  async sync() {
    if (this.running) { this.again = true; return this.running; }
    this.resumed = false;
    this.running = this.syncOnce().catch(() => { if (!this.resumed) this.setStatus('offline'); });
    // Whatever goes wrong, the next round must be able to start.
    try { await this.running; } finally { this.running = null; }
    if (this.again) { this.again = false; return this.sync(); }
  }

  /** The page is in front again. A request from before the phone slept may never be answered, so ask anew.
      Cutting off a save is safe: it is sent again and counts once. */
  resume() {
    this.checked = false; // until GitHub answers, the list may be old
    if (this.running) { this.resumed = true; this.stop?.abort(); }
    return this.sync();
  }

  isChecked() {
    if (this.checked) return;
    this.checked = true;
    this.onChange();
  }

  async syncOnce() {
    for (let attempt = 0; attempt < 6; attempt++) {
      if (!(await this.pull())) return;
      if (!this.pending.length) return this.setStatus('ok');
      const sent = this.pending.slice(0, 500);
      const doc = structuredClone(this.doc);
      const seen = new Set(doc.seen);
      // A save whose answer got lost is sent again; each change counts once.
      for (const op of sent) if (!seen.has(op.op)) { seen.add(op.op); applyOp(doc.state, op); }
      doc.seen = [...seen].slice(-600);
      doc.rev++;
      const res = await this.request('list.json', {
        method: 'PUT',
        body: JSON.stringify({ message: 'Update list', sha: this.sha, content: toB64(new TextEncoder().encode(JSON.stringify(doc))) }),
      });
      if (res.ok) {
        this.sha = (await res.json()).content.sha;
        this.etag = null;
        this.pending = this.pending.filter(op => !seen.has(op.op));
        this.save('pending', this.pending);
        this.accept(doc);
        if (!this.pending.length) return this.setStatus('ok');
        continue;
      }
      // The other phone saved first: fetch its version and put our changes on top.
      if (res.status === 409 || res.status === 422) {
        this.etag = null;
        await new Promise(r => setTimeout(r, 150 + Math.random() * 400));
        continue;
      }
      return this.setStatus(res.status === 401 || res.status === 404 ? 'login' : 'offline');
    }
    this.setStatus('offline'); // still busy; the next round tries again
  }

  async pull() {
    const res = await this.request('list.json', { headers: this.etag ? { 'if-none-match': this.etag } : {} });
    if (res.status === 304) { this.isChecked(); return true; }
    if (res.status === 404 && this.doc.rev === 0) { this.sha = undefined; this.isChecked(); return true; } // first use
    if (!res.ok) { this.setStatus(res.status === 401 || res.status === 404 ? 'login' : 'offline'); return false; }
    const file = await res.json();
    const doc = JSON.parse(new TextDecoder().decode(fromB64(file.content)));
    if (doc.rev < this.doc.rev) return !this.pending.length; // GitHub served an old copy; wait for the next round
    this.sha = file.sha;
    this.etag = res.headers.get('etag');
    if (doc.rev !== this.doc.rev) { this.checked = true; this.accept(doc); } else this.isChecked();
    return true;
  }

  accept(doc) {
    this.doc = doc;
    this.save('doc', doc);
    this.refresh();
    this.onChange();
  }

  async putPhoto(bytes) {
    const id = newId();
    const res = await this.request(`photos/${id}.jpg`, { method: 'PUT', body: JSON.stringify({ message: 'Add photo', content: toB64(bytes) }) });
    if (!res.ok) throw new Error('photo ' + res.status);
    return id;
  }

  async getPhoto(id) {
    const res = await this.request(`photos/${id}.jpg`, { headers: { accept: 'application/vnd.github.raw+json' } });
    if (!res.ok) throw new Error('photo ' + res.status);
    return res.blob();
  }
}
