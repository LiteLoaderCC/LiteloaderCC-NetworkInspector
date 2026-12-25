'use strict';
// Writes finished requests to files, one JSON object per line and one file per
// day. Credentials are always hidden here: files stay around, unlike the window.
const fs = require('fs');
const path = require('path');

const WRITE_DELAY = 1000;
const MAX_FILE = 100 * 1024 * 1024;
const MAX_ALL = 1024 * 1024 * 1024;
const DAY = 24 * 60 * 60 * 1000;
const FILE = /^(\d{4}-\d{2}-\d{2})(?:-(\d+))?\.jsonl$/;

const pad = (n) => String(n).padStart(2, '0');
const dateOf = (time) => `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())}`;

class LogFile {
  constructor(dir, store, log) {
    Object.assign(this, { dir, store, log, mode: 'off', days: 7, queue: new Set(), timer: null, file: '', part: 1 });
    this.writing = Promise.resolve();
  }

  configure({ mode, days }) {
    this.mode = mode;
    this.days = days;
    if (mode === 'off') this.queue.clear();
    this.prune();
  }

  /** Called when a request is finished, which can happen again if it goes on after all. */
  add(entry) {
    if (this.mode === 'off') return;
    this.queue.add(entry);
    this.timer ||= setTimeout(() => this.flush(), WRITE_DELAY);
  }

  line(entry) {
    const { id, start, end, addedHeaders, ...d } = this.store.describe(entry, true);
    if (this.mode === 'summary') {
      for (const name of ['requestBody', 'responseBody']) d[name] = { size: d[name].size };
      d.frames = d.frames && d.frames.length;
    }
    return JSON.stringify({ time: new Date(start).toISOString(), duration: end ? end - start : null, ...d }) + '\n';
  }

  take() {
    clearTimeout(this.timer);
    this.timer = null;
    const lines = [];
    for (const entry of this.queue) {
      if (entry.state !== 'pending') lines.push(this.line(entry));
    }
    this.queue.clear();
    return lines.join('');
  }

  /** The file to write to now, a new one every day and when it is getting large. */
  current() {
    const date = dateOf(new Date());
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    if (!this.file.startsWith(date)) this.part = 1;
    const previous = this.file;
    for (;; this.part++) {
      this.file = this.part > 1 ? `${date}-${this.part}.jsonl` : `${date}.jsonl`;
      const size = fs.statSync(path.join(this.dir, this.file), { throwIfNoEntry: false })?.size ?? 0;
      if (size < MAX_FILE) break;
    }
    if (this.file !== previous) this.prune();
    return path.join(this.dir, this.file);
  }

  flush() {
    const text = this.take();
    if (!text) return;
    this.writing = this.writing.then(() => fs.promises.appendFile(this.current(), text, { mode: 0o600 }))
      .catch((e) => this.log('cannot write the log', e));
  }

  /** Before Claude quits: also what is still going on. */
  close(entries) {
    if (this.mode === 'off') return;
    try {
      const pending = [...entries].filter(({ state }) => state === 'pending').map((entry) => this.line(entry)).join('');
      const text = this.take() + pending;
      if (text) fs.appendFileSync(this.current(), text, { mode: 0o600 });
    } catch (e) {
      this.log('cannot write the log', e);
    }
  }

  /** Delete old files, and the oldest ones when all together are too large. */
  prune() {
    try {
      if (!fs.existsSync(this.dir)) return;
      const oldest = dateOf(new Date(Date.now() - (this.days - 1) * DAY));
      const files = fs.readdirSync(this.dir).filter((name) => FILE.test(name)).map((name) => {
        const [, date, part = '1'] = FILE.exec(name);
        return { name, date, part: Number(part), size: fs.statSync(path.join(this.dir, name)).size };
      }).sort((a, b) => (a.date === b.date ? b.part - a.part : a.date < b.date ? 1 : -1)); // newest first
      let total = 0;
      for (const { name, date, size } of files) {
        total += size;
        if (name !== this.file && (date < oldest || total > MAX_ALL)) fs.unlinkSync(path.join(this.dir, name));
      }
    } catch (e) {
      this.log('cannot clean up the logs', e);
    }
  }
}

module.exports = { LogFile };
