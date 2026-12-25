'use strict';
// A proxy on this computer that Claude Code is started with. Requests of Claude Code
// itself are decrypted and recorded, wherever they go. The commands it runs, such as
// git and curl, inherit the proxy but do not trust its certificate: their connections
// pass through unread, and only the host and size are recorded.
//
// What arrives is what leaves, and a server's certificate is checked as before. The
// proxy that was set before is still used; when it fails there is no direct attempt.
const crypto = require('crypto');
const http = require('http');
const net = require('net');
const tls = require('tls');
const { createAuthority } = require('./cli-cert.cjs');

const MAX_HEADERS = 1024 * 1024;
const LOCAL = ['localhost', '127.0.0.1', '::1'];

const pairs = (flat) => {
  const list = [];
  for (let i = 0; i + 1 < flat.length; i += 2) list.push([flat[i], flat[i + 1]]);
  return list;
};
const without = (flat, names) => pairs(flat).filter(([name]) => !names.test(name)).flat();
const withContentLength = (flat, length) => {
  const out = [];
  for (let i = 0; i + 1 < flat.length; i += 2) {
    if (/^(?:content-length|transfer-encoding)$/i.test(flat[i])) continue;
    out.push(flat[i], flat[i + 1]);
  }
  out.push('Content-Length', String(length));
  return out;
};
// Meant for the proxy, or already answered by it.
const FOR_PROXY = /^(?:proxy-connection|proxy-authorization|expect)$/i;

/**
 * Whether a tunnel was opened by Claude Code itself. Its two ways of connecting send
 * just these headers, spelled like this; curl, git, Python, Go and Node differ. When
 * this ever stops to match, requests are listed without their content, but still work.
 */
const isOwn = (req) => pairs(req.rawHeaders).map(([name]) => name).sort().join() === 'Host,Proxy-Authorization,Proxy-Connection';

// ------------------------------------------------- the proxy set before

function parseProxy(value) {
  const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `http://${value}`);
  if (!/^https?:$/.test(url.protocol) || !url.hostname) throw new Error('unsupported proxy');
  return {
    secure: url.protocol === 'https:', host: url.hostname.replace(/^\[|\]$/g, ''),
    port: Number(url.port) || (url.protocol === 'https:' ? 443 : 80),
    auth: url.username || url.password
      ? `Basic ${Buffer.from(`${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`).toString('base64')}` : '',
  };
}

function bypasses(list, host, port) {
  return list.split(/[\s,]+/).filter(Boolean).some((item) => {
    if (item === '*') return true;
    const [, range, prefix] = /^([\da-f.:]+)\/(\d+)$/i.exec(item) || [];
    if (range) {
      if (!net.isIP(range) || net.isIP(range) !== net.isIP(host)) return false;
      const block = new net.BlockList();
      const family = net.isIPv4(range) ? 'ipv4' : 'ipv6';
      block.addSubnet(range, Number(prefix), family);
      return block.check(host, family);
    }
    const [, name, only] = net.isIPv6(item) ? [null, item] : /^(.*?)(?::(\d+))?$/.exec(item);
    const suffix = name.toLowerCase().replace(/^\*?\./, '').replace(/^\[|\]$/g, '');
    const wanted = host.toLowerCase();
    return (!only || Number(only) === port) && (wanted === suffix || wanted.endsWith(`.${suffix}`));
  });
}

// ------------------------------------------------------------ connections

const opened = (socket, event) => new Promise((resolve, reject) => {
  socket.once(event, () => {
    socket.off('error', reject);
    resolve(socket);
  });
  socket.once('error', reject);
});

/** Ask a proxy for a tunnel; resolves with the socket when it is open. */
const tunnel = (socket, target, auth) => new Promise((resolve, reject) => {
  let answer = Buffer.alloc(0);
  const fail = (e) => reject(e instanceof Error ? e : new Error('the proxy closed the connection'));
  const read = () => {
    for (let chunk; (chunk = socket.read());) answer = Buffer.concat([answer, chunk]);
    const end = answer.indexOf('\r\n\r\n');
    if (end < 0 && answer.length < 65536) return;
    socket.off('readable', read).off('error', fail).off('close', fail);
    const [status] = answer.toString('latin1').split('\r\n');
    if (end < 0 || !/^HTTP\/1\.\d 2\d\d\b/.test(status)) {
      socket.destroy();
      reject(new Error(`the proxy answered: ${status.slice(0, 100)}`));
      return;
    }
    if (answer.length > end + 4) socket.unshift(answer.subarray(end + 4));
    resolve(socket);
  };
  socket.on('readable', read).on('error', fail).on('close', fail);
  socket.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n${auth ? `Proxy-Authorization: ${auth}\r\n` : ''}\r\n`);
});

/** Sends every request over the one connection it is given. */
class SingleAgent extends http.Agent {
  constructor(socket) {
    super({ keepAlive: true, maxSockets: 1 });
    // Asked for again only when the connection is gone, and then the request fails.
    this.createConnection = () =>
      (socket.destroyed ? new net.Socket().destroy(new Error('the server closed the connection')) : socket);
  }

  /** Only the server and Claude Code decide when to close it. */
  keepSocketAlive() {
    return true;
  }
}

function createProxy({ store, unrecorded, log, transform = null }) {
  const authority = createAuthority();
  const clients = new Map(); // token -> how Claude Code would have connected
  let port = 0;

  let reported = 0;
  /** Recording must never get in the way of a request. */
  const safely = (fn) => (...args) => {
    try {
      return fn(...args);
    } catch (e) {
      if (reported++ < 20) log('capture error', e);
      return undefined;
    }
  };
  const record = safely((request) => store.add('cli', request));
  const on = (entry, action) => (entry ? safely(action) : () => {});

  /** The authorities a server's certificate may come from: the same as before. */
  function trusted(client) {
    client.ca ||= [...new Set(['default', 'system'].flatMap((kind) => {
      try {
        return tls.getCACertificates(kind);
      } catch {
        return [];
      }
    })), ...(client.extraCa ? [client.extraCa] : [])];
    return client.ca;
  }

  const proxyFor = (client, host, targetPort, secure) =>
    (bypasses(client.noProxy, host, targetPort) ? null : secure ? client.https : client.http);

  const secureOver = (where, host, client) => tls.connect({
    host, ...where, servername: net.isIP(host) ? '' : host, ALPNProtocols: ['http/1.1'], ca: trusted(client),
  });

  const dial = (client, { secure, host, port: at }) =>
    (secure ? secureOver({ host, port: at }, host, client) : net.connect({ host, port: at }));

  async function open(client, host, targetPort) {
    const proxy = proxyFor(client, host, targetPort, true);
    const socket = dial(client, proxy || { host, port: targetPort });
    await opened(socket, proxy?.secure ? 'secureConnect' : 'connect');
    socket.setNoDelay(true);
    if (!proxy) return socket;
    return tunnel(socket, `${net.isIPv6(host) ? `[${host}]` : host}:${targetPort}`, proxy.auth);
  }

  // ---------------------------------------------------------- requests

  /** Pass a request on, and its answer back, as they come in. */
  function forward(req, res, url, options) {
    const entry = record({ method: req.method, url, requestHeaders: pairs(without(req.rawHeaders, FOR_PROXY)) });
    const finish = on(entry, (error) => store.finish(entry, error));
    const attach = (upstream) => {
      upstream.on('error', (e) => {
        finish(e);
        // Like a broken connection, which is what it is. Claude Code tries again by itself.
        req.socket.destroy();
      });
      upstream.on('response', (answer) => {
        on(entry, () => store.respond(entry, answer.statusCode, answer.statusMessage, pairs(answer.rawHeaders)))();
        res.sendDate = false;
        res.writeHead(answer.statusCode, answer.statusMessage, answer.rawHeaders);
        res.flushHeaders();
        answer.on('data', on(entry, (chunk) => store.append(entry, entry.responseBody, chunk)));
        answer.on('end', () => finish());
        answer.on('error', (e) => {
          finish(e);
          req.socket.destroy();
        });
        answer.pipe(res);
      });
      res.on('close', () => {
        if (res.writableFinished) return;
        finish('aborted');
        upstream.destroy();
      });
    };

    let shouldTransform = false;
    if (transform && typeof transform.match === 'function') {
      try { shouldTransform = transform.match(url, req.method); } catch (e) { on(entry, () => log('CLI transform match failed', e))(); }
    }
    if (shouldTransform) {
      const chunks = [];
      req.on('data', on(entry, (chunk) => {
        store.append(entry, entry.requestBody, chunk);
        chunks.push(chunk);
      }));
      req.on('error', () => res.destroy());
      req.on('end', on(entry, () => {
        let body = Buffer.concat(chunks);
        let headers = options.headers;
        try {
          const changed = transform.transformRequest({ url, method: req.method, headers, body });
          if (changed) {
            if (changed.body) body = Buffer.from(changed.body);
            if (Array.isArray(changed.headers)) headers = changed.headers;
          }
        } catch (e) {
          log('CLI transform failed', e);
        }
        const upstream = unrecorded(() => http.request({
          maxHeaderSize: MAX_HEADERS, method: req.method, ...options, headers: withContentLength(headers, body.length),
        }));
        attach(upstream);
        upstream.end(body);
      }));
      return;
    }

    const upstream = unrecorded(() => http.request({ maxHeaderSize: MAX_HEADERS, method: req.method, ...options }));
    req.on('data', on(entry, (chunk) => store.append(entry, entry.requestBody, chunk)));
    req.on('error', () => upstream.destroy());
    attach(upstream);
    req.pipe(upstream);
  }

  /** A WebSocket: its messages are passed on, but not decoded. */
  function upgrade(req, socket, head, url, options) {
    const entry = record({ method: req.method, url: url.replace(/^http/, 'ws'), type: 'websocket', requestHeaders: pairs(without(req.rawHeaders, FOR_PROXY)) });
    const finish = on(entry, (error) => store.finish(entry, error));
    const upstream = unrecorded(() => http.request({ maxHeaderSize: MAX_HEADERS, method: req.method, ...options }));
    const answered = (answer) => {
      on(entry, () => store.respond(entry, answer.statusCode, answer.statusMessage, pairs(answer.rawHeaders)))();
      socket.write(`HTTP/1.1 ${answer.statusCode} ${answer.statusMessage}\r\n${
        pairs(answer.rawHeaders).map(([name, value]) => `${name}: ${value}\r\n`).join('')}\r\n`, 'latin1');
    };
    socket.on('error', () => upstream.destroy());
    upstream.on('error', (e) => {
      finish(e);
      socket.destroy();
    });
    upstream.on('upgrade', (answer, server, first) => {
      answered(answer);
      if (first.length) server.unshift(first);
      if (head.length) socket.unshift(head);
      join(socket, server, entry);
    });
    upstream.on('response', (answer) => { // refused; the connection ends with it
      answer.rawHeaders = [...without(answer.rawHeaders, /^(?:connection|transfer-encoding)$/i), 'Connection', 'close'];
      answered(answer);
      answer.on('data', on(entry, (chunk) => store.append(entry, entry.responseBody, chunk)));
      answer.on('end', () => finish());
      answer.pipe(socket);
    });
    upstream.end();
  }

  /** Connect two sockets and count what they carry. */
  function join(client, server, entry) {
    const count = (body) => on(entry, (chunk) => {
      body.size += chunk.length;
      store.touch(entry);
    });
    client.on('data', count(entry?.requestBody));
    server.on('data', count(entry?.responseBody));
    client.pipe(server).pipe(client);
    const done = on(entry, (error) => store.finish(entry, error));
    for (const [socket, other] of [[client, server], [server, client]]) {
      socket.on('error', (e) => done(e.code === 'ECONNRESET' ? '' : e));
      socket.on('close', () => {
        done();
        other.destroy();
      });
    }
  }

  // ------------------------------------------------------------ servers

  const LIMITS = { maxHeaderSize: MAX_HEADERS, requestTimeout: 0, headersTimeout: 0, keepAliveTimeout: 0 };
  const newServer = () => Object.assign(http.createServer(LIMITS), { timeout: 0 });

  // Gets the decrypted connections. Each has one connection to the real server.
  const inner = newServer();
  const optionsOf = (req) => ({
    agent: req.socket.upstream.agent, path: req.url, headers: without(req.rawHeaders, FOR_PROXY),
  });
  inner.on('request', (req, res) => {
    if (req.socket.upstream.socket.destroyed) req.socket.destroy();
    else forward(req, res, req.socket.upstream.origin + req.url, optionsOf(req));
  });
  inner.on('upgrade', (req, socket, head) => {
    upgrade(req, socket, head, req.socket.upstream.origin + req.url, optionsOf(req));
  });
  inner.on('clientError', (_e, socket) => socket.destroy());

  function decrypt(socket, server, host, origin) {
    const client = new tls.TLSSocket(socket, {
      isServer: true, secureContext: authority.contextFor(host), ALPNProtocols: ['http/1.1'],
    });
    const agent = new SingleAgent(server);
    client.upstream = { socket: server, agent, origin };
    let accepted = false;
    client.once('secure', () => {
      accepted = true;
      inner.emit('connection', client);
    });
    client.on('error', (e) => {
      if (accepted) return;
      const entry = record({ method: 'CONNECT', url: origin });
      on(entry, () => store.finish(entry, `not decrypted: ${e.message}`))();
    });
    client.on('close', () => {
      agent.destroy();
      server.destroy();
    });
    // An answer that is still on its way to the client comes first.
    server.on('close', () => client.end());
    server.on('error', () => {});
  }

  const outer = newServer();
  const clientOf = (req) => {
    const [, value = ''] = /^Basic (.+)$/i.exec(req.headers['proxy-authorization'] || '') || [];
    return clients.get(Buffer.from(value, 'base64').toString().split(':')[0]);
  };
  // git first asks what kind of password is wanted.
  const ASK = { 'Proxy-Authenticate': 'Basic realm="network-inspector"', 'Content-Length': 0, Connection: 'close' };

  outer.on('connect', async (req, socket, head) => {
    socket.on('error', () => {});
    const client = clientOf(req);
    if (!client) {
      socket.end(`HTTP/1.1 407 Proxy Authentication Required\r\n${Object.entries(ASK).map(([k, v]) => `${k}: ${v}\r\n`).join('')}\r\n`);
      return;
    }
    let server = null;
    let origin = 'https://';
    try {
      const target = new URL(`http://${req.url}`); // not https, which would hide the port 443
      const host = target.hostname.replace(/^\[|\]$/g, '');
      const at = Number(target.port) || 80;
      origin = `https://${target.hostname}${at === 443 ? '' : `:${at}`}`;
      const own = isOwn(req);
      server = await open(client, host, at);
      server.on('error', () => {});
      if (own) server = await opened(secureOver({ socket: server }, host, client), 'secureConnect');
      if (socket.destroyed) {
        server.destroy();
        return;
      }
      socket.write('HTTP/1.1 200 Connection established\r\n\r\n');
      if (head.length) socket.unshift(head);
      if (own) decrypt(socket, server, host, origin);
      else {
        const entry = record({ method: 'CONNECT', url: origin, type: 'tunnel' });
        join(socket, server, entry);
      }
    } catch (e) {
      server?.destroy();
      const entry = record({ method: 'CONNECT', url: origin });
      on(entry, () => store.finish(entry, e))();
      socket.end('HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
    }
  });

  /** Where a request without encryption goes; null when it was already answered. */
  function plainOptions(req) {
    const client = clientOf(req);
    if (!client || !URL.canParse(req.url) || !/^(?:http|ws):/.test(req.url)) return null;
    const url = new URL(req.url);
    const host = url.hostname.replace(/^\[|\]$/g, '');
    const at = Number(url.port) || 80;
    const proxy = proxyFor(client, host, at, false);
    const headers = without(req.rawHeaders, FOR_PROXY);
    if (proxy?.auth) headers.push('Proxy-Authorization', proxy.auth);
    return {
      agent: new SingleAgent(dial(client, proxy || { host, port: at })), headers,
      path: proxy ? req.url : url.pathname + url.search,
    };
  }
  outer.on('request', (req, res) => {
    const options = plainOptions(req);
    if (!options) {
      res.writeHead(407, ASK).end();
      return;
    }
    res.on('close', () => options.agent.destroy());
    forward(req, res, req.url, options);
  });
  outer.on('upgrade', (req, socket, head) => {
    const options = plainOptions(req);
    if (options) upgrade(req, socket, head, req.url, options);
    else socket.destroy();
  });
  outer.on('clientError', (_e, socket) => socket.destroy());
  outer.on('error', (e) => log('proxy failed', e));
  outer.listen(0, '127.0.0.1', () => { ({ port } = outer.address()); });
  outer.unref();

  return {
    certificate: authority.pem,
    /** The address for a program with these variables; null while there is none. */
    addressFor(get, extraCa) {
      if (!port) return null;
      const first = (...names) => names.map(get).find(Boolean);
      const read = (value) => (value ? parseProxy(value) : null);
      const client = {
        https: read(first('https_proxy', 'http_proxy', 'all_proxy')), http: read(first('http_proxy', 'all_proxy')),
        noProxy: get('no_proxy') || '', extraCa,
      };
      const key = JSON.stringify(client);
      let token = [...clients].find(([, other]) => other.key === key)?.[0];
      if (!token) {
        token = crypto.randomBytes(16).toString('hex');
        clients.set(token, { ...client, key });
      }
      return `http://${token}:x@127.0.0.1:${port}`;
    },
  };
}

module.exports = { createProxy, LOCAL };
