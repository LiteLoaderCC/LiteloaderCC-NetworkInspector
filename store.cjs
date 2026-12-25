'use strict';
// The recorded requests, in memory. Everything that is shown, copied, exported or
// logged goes through summary() and describe(), which hide credentials on request.
const { isUtf8 } = require('buffer');
const zlib = require('zlib');

const MAX_ENTRIES = 2000;
const DEFAULT_BODY = 512 * 1024; // kept per body
const MAX_TOTAL = 128 * 1024 * 1024; // kept for all bodies together
const MAX_DECODED = 32 * 1024 * 1024;
const MAX_FRAME = 64 * 1024; // kept per WebSocket message
const MAX_FRAMES = 500; // per WebSocket

// ------------------------------------------------------------ credentials

const SECRET = '(?:[\\w.-]*(?:token|secret|password|passwd|api[_-]?key|session[_-]?key|credential|signature|verifier|assertion)[\\w.-]*|sig|code|key|auth)';
const SECRET_HEADER = /^(?:proxy-)?authorization$|^sec-websocket-protocol$|cookie|token|secret|api-?key|session-?key|credential|signature|assertion/i;
const SECRET_NAME = new RegExp(`^${SECRET}$`, 'i');
const SECRET_JSON = new RegExp(`("${SECRET}"\\s*:\\s*")((?:[^"\\\\]|\\\\.)+)`, 'gi');
// JSON inside a JSON string, with escaped quotes.
const SECRET_NESTED = new RegExp(`(\\\\+"${SECRET}\\\\+"\\s*:\\s*\\\\+")([^"\\\\]+)`, 'gi');
const SECRET_FORM = new RegExp(`((?:^|&)${SECRET}=)([^&\\s]+)`, 'gi');
const SECRET_QUERY = new RegExp(`([?&#]${SECRET}=)([^&\\s"'\\\\<>]+)`, 'gi');
// Also common names for harmless values, such as an error code.
const VAGUE_NAME = /"(?:code|key)\\*"/i;
const VAGUE_LENGTH = 20;

const mask = (value) => `[hidden, ${String(value).length} characters]`;
const maskQuery = (text) => text.replace(SECRET_QUERY, '$1***');

function maskUrl(value) {
  try {
    const url = new URL(value);
    if (url.username || url.password) url.username = url.password = '';
    for (const name of new Set(url.searchParams.keys())) {
      if (SECRET_NAME.test(name)) url.searchParams.set(name, '***');
    }
    // OAuth answers can also be in the fragment.
    if (/=/.test(url.hash)) url.hash = '#' + url.hash.slice(1).replace(SECRET_FORM, '$1***');
    return url.href;
  } catch {
    return String(value);
  }
}

const maskHeaders = (headers) =>
  headers.map(([name, value]) => [name, SECRET_HEADER.test(name) ? mask(value) : maskQuery(String(value))]);

function maskText(text, type) {
  if (/urlencoded/i.test(type)) return text.replace(SECRET_FORM, (_, name, value) => name + mask(value));
  const hide = (whole, name, value) =>
    (VAGUE_NAME.test(name) && value.length < VAGUE_LENGTH ? whole : name + mask(value));
  return maskQuery(text.replace(SECRET_JSON, hide).replace(SECRET_NESTED, hide));
}

// ----------------------------------------------------------------- bodies

const newBody = () => ({ chunks: [], size: 0, kept: 0, dropped: false, decoded: false });

function decompress(data, encoding) {
  const { constants: c } = zlib;
  const options = { maxOutputLength: MAX_DECODED };
  // Flushing instead of finishing also reads a body that was cut off.
  switch (encoding) {
    case 'gzip': case 'x-gzip': return zlib.gunzipSync(data, { ...options, finishFlush: c.Z_SYNC_FLUSH });
    case 'deflate': return zlib.inflateSync(data, { ...options, finishFlush: c.Z_SYNC_FLUSH });
    case 'br': return zlib.brotliDecompressSync(data, { ...options, finishFlush: c.BROTLI_OPERATION_FLUSH });
    case 'zstd': return zlib.zstdDecompressSync(data, { ...options, finishFlush: c.ZSTD_e_flush });
    default: return data;
  }
}

const headerOf = (headers, name) =>
  String(headers.find(([key]) => key.toLowerCase() === name)?.[1] ?? '');

/** The kept part of a body without its compression; throws when that is damaged. */
function bodyData(body, headers) {
  const data = Buffer.concat(body.chunks);
  return body.decoded ? data : decompress(data, headerOf(headers, 'content-encoding').trim().toLowerCase());
}

function describeBody(body, headers, hide) {
  const type = headerOf(headers, 'content-type');
  const result = { size: body.size, truncated: body.size > body.kept, dropped: body.dropped, text: null };
  if (!body.kept) return result;
  let data;
  try {
    data = bodyData(body, headers);
  } catch {
    return result; // shown as binary
  }
  const textual = /^text\/|json|xml|javascript|urlencoded|event-stream|graphql/i.test(type);
  const binary = /^(?:image|audio|video|font)\/|octet-stream|protobuf|grpc|zip/i.test(type);
  if (textual || (!binary && isUtf8(data) && !data.includes(0))) {
    const text = data.toString('utf8');
    result.text = hide ? maskText(text, type) : text;
  }
  return result;
}

// ------------------------------------------------------------------ store

class Store {
  constructor(isEnabled) {
    this.isEnabled = isEnabled; // (source) => boolean
    this.entries = new Map(); // id -> entry, oldest first
    this.nextId = 1;
    this.total = 0;
    this.paused = false;
    this.hide = true; // credentials, in what summary() and describe() return
    this.maxBody = DEFAULT_BODY;
    this.changed = new Set(); // ids since the last takeChanges()
    this.onChange = () => {};
    this.onFinish = () => {}; // (entry)
  }

  /** Start recording a request; null when this source is not recorded. */
  add(source, { method = 'GET', url, type = '', requestHeaders = [] }) {
    if (this.paused || !this.isEnabled(source)) return null;
    const entry = {
      id: this.nextId++, source, method: String(method).toUpperCase(), url: String(url), type,
      start: Date.now(), end: 0, passedOn: false, state: 'pending', status: 0, statusText: '', error: '', redirects: [],
      requestHeaders, addedHeaders: [], responseHeaders: [], requestBody: newBody(), responseBody: newBody(), frames: null,
    };
    this.entries.set(entry.id, entry);
    if (this.entries.size > MAX_ENTRIES) this.remove(this.entries.values().next().value);
    this.touch(entry);
    return entry;
  }

  remove(entry) {
    this.dropBody(entry.requestBody);
    this.dropBody(entry.responseBody);
    this.entries.delete(entry.id);
  }

  clear() {
    this.entries.clear();
    this.changed.clear();
    this.total = 0;
  }

  touch(entry) {
    if (!this.entries.has(entry.id)) return;
    this.changed.add(entry.id);
    this.onChange();
  }

  append(entry, body, chunk, encoding) {
    if (chunk == null || !this.entries.has(entry.id)) return;
    const data = typeof chunk === 'string' ? Buffer.from(chunk, encoding)
      : Buffer.from(chunk.buffer || chunk, chunk.byteOffset, chunk.byteLength);
    body.size += data.length;
    const part = body.dropped ? data.subarray(0, 0) : data.subarray(0, Math.max(0, this.maxBody - body.kept));
    if (part.length) {
      body.chunks.push(Buffer.from(part)); // a copy, so that a large buffer can be freed
      body.kept += part.length;
      this.total += part.length;
      this.makeRoom(entry);
    }
    this.touch(entry);
  }

  dropBody(body) {
    this.total -= body.kept;
    body.dropped ||= body.kept > 0;
    body.chunks = [];
    body.kept = 0;
  }

  makeRoom(current) {
    if (this.total <= MAX_TOTAL) return;
    for (const entry of this.entries.values()) {
      if (entry === current) continue;
      this.dropBody(entry.requestBody);
      this.dropBody(entry.responseBody);
      if (this.total <= MAX_TOTAL * 0.8) return;
    }
  }

  respond(entry, status, statusText, headers) {
    entry.status = status;
    entry.statusText = statusText || '';
    entry.responseHeaders = headers;
    this.touch(entry);
  }

  finish(entry, error) {
    if (entry.state !== 'pending') return;
    entry.state = error ? 'failed' : 'done';
    entry.error = error ? String(error.message || error) : '';
    entry.end = Date.now();
    this.touch(entry);
    this.onFinish(entry);
  }

  /** Bytes of a body that went to a page without passing through JavaScript. */
  passOn(entry, size) {
    entry.passedOn = true;
    entry.state = 'pending';
    entry.responseBody.size = size;
    this.touch(entry);
  }

  /** It was only slow to be read after all. */
  reopen(entry) {
    if (!entry.passedOn) return;
    entry.passedOn = false;
    entry.state = 'pending';
    entry.responseBody.size = 0;
  }

  frame(entry, sent, data) {
    entry.frames ||= [];
    const text = typeof data === 'string' ? data : null;
    const size = text !== null ? Buffer.byteLength(text) : data?.byteLength ?? data?.size ?? 0;
    entry.responseBody.size += size;
    entry.frames.push({ sent, time: Date.now(), size, text: text?.slice(0, MAX_FRAME) ?? null });
    if (entry.frames.length > MAX_FRAMES) entry.frames.shift();
    this.touch(entry);
  }

  /** What the list shows. */
  summary(entry, hide = this.hide) {
    return {
      id: entry.id, source: entry.source, method: entry.method, url: hide ? maskUrl(entry.url) : entry.url,
      type: entry.type, mime: headerOf(entry.responseHeaders, 'content-type').split(';')[0].trim().toLowerCase(),
      start: entry.start, end: entry.end, state: entry.state, status: entry.status,
      sent: entry.requestBody.size, size: entry.responseBody.size,
    };
  }

  describe(entry, hide = this.hide) {
    const headers = hide ? maskHeaders : (list) => list;
    const text = (value) => (hide && value !== null ? maskText(value, '') : value);
    return {
      ...this.summary(entry, hide),
      statusText: entry.statusText, error: entry.error, passedOn: entry.passedOn,
      redirects: entry.redirects.map(({ status, url }) => ({ status, url: hide ? maskUrl(url) : url })),
      requestHeaders: headers(entry.requestHeaders), addedHeaders: entry.addedHeaders,
      responseHeaders: headers(entry.responseHeaders),
      requestBody: describeBody(entry.requestBody, entry.requestHeaders, hide),
      responseBody: describeBody(entry.responseBody, entry.responseHeaders, hide),
      frames: entry.frames?.map((f) => ({ ...f, text: text(f.text) })) || null,
    };
  }

  takeChanges() {
    const ids = [...this.changed];
    this.changed.clear();
    return ids.filter((id) => this.entries.has(id)).map((id) => this.summary(this.entries.get(id)));
  }

  /** HTTP Archive 1.2, which browsers' developer tools can open. */
  toHar(creator) {
    const list = (pairs) => pairs.map(([name, value]) => ({ name, value }));
    const entries = [...this.entries.values()].map((entry) => {
      const d = this.describe(entry);
      const query = URL.canParse(d.url) ? [...new URL(d.url).searchParams] : [];
      const time = Math.max(0, (d.end || Date.now()) - d.start);
      return {
        startedDateTime: new Date(d.start).toISOString(),
        time,
        request: {
          method: d.method, url: d.url, httpVersion: '', cookies: [], headers: list(d.requestHeaders),
          queryString: list(query), headersSize: -1, bodySize: d.requestBody.size,
          ...(d.requestBody.text !== null && {
            postData: { mimeType: headerOf(d.requestHeaders, 'content-type'), text: d.requestBody.text },
          }),
        },
        response: {
          status: d.status, statusText: d.statusText, httpVersion: '', cookies: [],
          headers: list(d.responseHeaders), redirectURL: '', headersSize: -1, bodySize: d.responseBody.size,
          content: { size: d.responseBody.size, mimeType: d.mime, text: d.responseBody.text ?? '' },
        },
        cache: {},
        timings: { send: 0, wait: time, receive: 0 },
        _source: d.source,
        ...(d.error && { _error: d.error }),
        ...(d.frames && {
          _webSocketMessages: d.frames.map((f) => ({
            type: f.sent ? 'send' : 'receive', time: f.time / 1000, opcode: f.text === null ? 2 : 1, data: f.text ?? '',
          })),
        }),
      };
    });
    return { log: { version: '1.2', creator, entries } };
  }
}

module.exports = { Store, DEFAULT_BODY, bodyData, headerOf };
