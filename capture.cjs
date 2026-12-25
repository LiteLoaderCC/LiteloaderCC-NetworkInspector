'use strict';
// Listens in on every way Claude's main process and pages reach the network.
// It only observes: nothing is changed, delayed or blocked, and an error in here
// must never reach the request.
const diagnostics = require('diagnostics_channel');
const { DEFAULT_BODY } = require('./store.cjs');

// Pages whose own requests are recorded. Sites in the built-in browser are not
// Claude's, and Claude attaches its own debugger to them.
const CLAUDE_PAGES = /^(?:https:\/\/claude\.ai|app:\/\/localhost|claude-ui:\/\/bundle)(?:\/|$)/;

const PASS_ON_DELAY = 1000; // without progress, until a passed on body counts as complete

const pairs = (flat) => {
  const list = [];
  for (let i = 0; i + 1 < flat.length; i += 2) list.push([String(flat[i]), String(flat[i + 1])]);
  return list;
};
const objectPairs = (headers) =>
  Object.entries(headers || {}).map(([name, value]) => [name, Array.isArray(value) ? value.join(', ') : String(value)]);

function capture(electron, store, log) {
  let ignoring = false;
  /** Make a request that is not one of Claude's. */
  function unrecorded(fn) {
    ignoring = true;
    try {
      return fn();
    } finally {
      ignoring = false;
    }
  }

  let reported = 0;
  const safely = (fn) => (...args) => {
    try {
      return fn(...args);
    } catch (e) {
      if (reported++ < 20) log('capture error', e);
      return undefined;
    }
  };

  /** Call observe(event, ...args) before each event, without adding listeners. */
  function watchEvents(emitter, observe) {
    const { emit } = emitter;
    const watch = safely(observe);
    emitter.emit = function (...args) {
      watch(...args);
      return Reflect.apply(emit, this, args);
    };
  }

  /** Copy what a response stream receives, without consuming it. */
  function watchResponse(entry, message) {
    const { push } = message;
    let read = false; // whether any of the body came through here
    let idle = null;
    const watch = safely((chunk, encoding) => {
      if (!read) {
        read = true;
        clearTimeout(idle);
        store.reopen(entry);
      }
      if (chunk === null) store.finish(entry);
      else store.append(entry, entry.responseBody, chunk, encoding);
    });
    message.push = function (...args) {
      watch(...args);
      return Reflect.apply(push, this, args);
    };
    watchEvents(message, (event, value) => {
      if (event === 'aborted' || event === 'error') {
        store.finish(entry, value || 'aborted');
      } else if (event === 'download-progress' && !read) {
        // When Claude answers a page's app:// request with the result of net.fetch,
        // Electron passes the body on natively. Only its size is seen here, and the
        // end is not announced.
        store.passOn(entry, value);
        clearTimeout(idle);
        idle = setTimeout(safely(() => store.finish(entry)), PASS_ON_DELAY);
        idle.unref();
      }
    });
  }

  // ------------------------------------------- Electron's net (Chromium)

  // net.fetch and session.fetch call net.request as well.
  function hookNet({ net, session }) {
    const { request, WebSocket } = net;

    /** The headers Chromium adds itself, which matter for repeating the request. */
    async function addedHeaders(sent, url) {
      const from = sent.session || (sent.partition ? session.fromPartition(sent.partition) : session.defaultSession);
      const added = [['User-Agent', from.getUserAgent()]];
      if (sent.credentials ? sent.credentials === 'include' : sent.useSessionCookies) {
        const cookies = await from.cookies.get({ url });
        if (cookies.length) added.push(['Cookie', cookies.map(({ name, value }) => `${name}=${value}`).join('; ')]);
      }
      return added;
    }

    const watchRequest = safely((req, options) => {
      const sent = req._urlLoaderOptions || {};
      let added = [];
      const headers = () => {
        const own = Object.entries(sent.headers || {})
          .map(([key, header]) => [header?.name || key, String(header?.value ?? header)]);
        const missing = added.filter(([name]) => !own.some(([other]) => other.toLowerCase() === name.toLowerCase()));
        return [...own, ...missing];
      };
      const updateHeaders = () => {
        entry.requestHeaders = headers();
        entry.addedHeaders = added.map(([name]) => name);
        store.touch(entry);
      };
      const entry = store.add('net', {
        method: sent.method || options?.method, url: sent.url || options?.url || options, requestHeaders: headers(),
      });
      if (!entry) return;
      entry.responseBody.decoded = true; // by Chromium
      addedHeaders(sent, entry.url).then((list) => {
        added = list;
        updateHeaders();
      }).catch((e) => log('cannot read added headers', e));

      const { _write: write } = req;
      const watchWrite = safely((chunk, encoding) => store.append(entry, entry.requestBody, chunk, encoding));
      req._write = function (...args) {
        watchWrite(...args);
        return Reflect.apply(write, this, args);
      };
      watchEvents(req, (event, ...args) => {
        if (event === 'finish') {
          updateHeaders();
        } else if (event === 'redirect') {
          entry.redirects.push({ status: args[0], url: args[2] });
          store.touch(entry);
        } else if (event === 'response') {
          const [message] = args;
          updateHeaders();
          store.respond(entry, message.statusCode, message.statusMessage,
            message.rawHeaders?.length ? pairs(message.rawHeaders) : objectPairs(message.headers));
          watchResponse(entry, message);
        } else if (event === 'error') {
          store.finish(entry, args[0] || 'error');
        } else if (event === 'abort') {
          store.finish(entry, 'aborted');
        } // 'close' only means that the request was sent.
      });
    });
    net.request = function (...args) {
      const req = Reflect.apply(request, this, args);
      watchRequest(req, args[0]);
      return req;
    };

    if (typeof WebSocket !== 'function') return;
    const watchSocket = safely((socket, url, options) => {
      const entry = store.add('net', { url, type: 'websocket', requestHeaders: objectPairs(options?.headers) });
      if (!entry) return;
      const { send } = socket;
      const watchSend = safely((data) => store.frame(entry, true, data));
      socket.send = function (...args) {
        watchSend(...args);
        return Reflect.apply(send, this, args);
      };
      const on = (event, observe) => socket.addEventListener(event, safely(observe));
      on('open', () => store.respond(entry, 101, 'Switching Protocols', []));
      on('message', ({ data }) => store.frame(entry, false, data));
      on('error', ({ message }) => store.finish(entry, message || 'error'));
      on('close', ({ code }) => {
        entry.statusText = `closed ${code}`;
        store.finish(entry);
      });
    });
    net.WebSocket = new Proxy(WebSocket, {
      construct(target, args, newTarget) {
        const socket = Reflect.construct(target, args, newTarget === net.WebSocket ? target : newTarget);
        watchSocket(socket, args[0], args[1]);
        return socket;
      },
    });
  }

  // ------------------------------------------------------------- Node.js

  // Node announces its requests on diagnostics channels, however they are made.
  function hookNode() {
    const subscribe = (channel, observe) => diagnostics.subscribe(channel, safely(observe));

    // http and https
    subscribe('http.client.request.created', ({ request }) => {
      if (ignoring) return;
      const headers = () => objectPairs(request.getHeaders());
      const entry = store.add('node', {
        method: request.method, url: `${request.protocol}//${request.getHeader('host') || request.host}${request.path}`,
        requestHeaders: headers(),
      });
      if (!entry) return;
      const { write, end } = request;
      const watchBody = safely((chunk, encoding) => {
        if (typeof chunk === 'function') return;
        store.append(entry, entry.requestBody, chunk, typeof encoding === 'string' ? encoding : undefined);
      });
      request.write = function (...args) {
        watchBody(...args);
        return Reflect.apply(write, this, args);
      };
      request.end = function (...args) {
        watchBody(...args);
        return Reflect.apply(end, this, args);
      };
      let response = null;
      watchEvents(request, (event, value) => {
        if (event === 'response' || event === 'upgrade' || event === 'connect') {
          entry.requestHeaders = headers();
          store.respond(entry, value.statusCode, value.statusMessage, pairs(value.rawHeaders));
          if (event === 'response') watchResponse(entry, response = value);
          else store.finish(entry);
        } else if (event === 'error') {
          store.finish(entry, value || 'error');
        } else if (event === 'close') {
          store.finish(entry, response?.complete ? '' : 'aborted');
        }
      });
    });

    // fetch and WebSocket
    const requests = new WeakMap();
    const withEntry = (channel, observe) => subscribe(channel, (message) => {
      const entry = requests.get(message.request);
      if (entry) observe(entry, message);
    });
    subscribe('undici:request:create', ({ request }) => {
      const headers = Array.isArray(request.headers) ? pairs(request.headers.flat())
        : String(request.headers || '').split('\r\n').filter(Boolean).map((line) => line.split(/:\s*(.*)/s, 2));
      const socket = request.upgrade === 'websocket';
      const entry = store.add('node', {
        method: request.method, url: request.origin + request.path, requestHeaders: headers,
        type: socket ? 'websocket' : '',
      });
      if (entry) requests.set(request, entry);
    });
    withEntry('undici:request:bodyChunkSent', (entry, { chunk }) => store.append(entry, entry.requestBody, chunk));
    withEntry('undici:request:headers', (entry, { response }) =>
      store.respond(entry, response.statusCode, response.statusText, pairs(response.headers)));
    withEntry('undici:request:bodyChunkReceived', (entry, { chunk }) => store.append(entry, entry.responseBody, chunk));
    withEntry('undici:request:trailers', (entry) => store.finish(entry));
    withEntry('undici:request:error', (entry, { error }) => store.finish(entry, error || 'error'));
  }

  // ------------------------------------------------------- Claude's pages

  // Through the DevTools protocol. webRequest would be simpler, but it allows one
  // listener per event and Claude needs those itself.
  const pages = new Map(); // webContents -> stop()

  function watchPage(contents) {
    const { debugger: debug } = contents;
    if (pages.has(contents) || debug.isAttached()) return;
    const requests = new Map(); // session and request id -> entry
    // Headers as they are on the wire, with cookies. They are announced separately,
    // before or after the request or response they belong to.
    const wireHeaders = new Map(); // session and request id -> headers of the next request
    const wire = (headers) => objectPairs(headers).filter(([name]) => !name.startsWith(':'));
    const setWireRequest = (entry, headers) => {
      entry.requestHeaders = headers;
      entry.wireRequest = true;
      store.touch(entry);
    };
    const send = (method, params, session) => debug.sendCommand(method, params, session);
    const enable = (session) => Promise.all([
      send('Network.enable', { maxPostDataSize: DEFAULT_BODY }, session),
      // Workers are targets of their own. So are frames of other sites, such as the
      // captcha, which are left alone.
      send('Target.setAutoAttach', {
        autoAttach: true, waitForDebuggerOnStart: false, flatten: true, filter: [{ type: 'iframe', exclude: true }, {}],
      }, session),
    ]).catch(() => {}); // the target is gone

    const observe = {
      'Target.attachedToTarget': (_entry, { sessionId }) => { enable(sessionId); },
      'Network.requestWillBeSent': (previous, p, key, session) => {
        if (previous && p.redirectResponse) {
          const { status, statusText, headers } = p.redirectResponse;
          store.respond(previous, status, statusText, previous.wireResponse || objectPairs(headers));
          store.finish(previous);
        }
        if (/^(?:data|blob):/.test(p.request.url)) return;
        // Another site in a frame, or the page is being left. Its end is not seen here.
        if (p.type === 'Document' && !CLAUDE_PAGES.test(p.request.url)) return;
        const early = wireHeaders.get(key);
        wireHeaders.delete(key);
        const entry = store.add('page', {
          method: p.request.method, url: p.request.url, type: (p.type || '').toLowerCase(),
          requestHeaders: objectPairs(p.request.headers),
        });
        if (!entry) {
          requests.delete(key);
          return;
        }
        requests.set(key, entry);
        if (early) setWireRequest(entry, early);
        if (p.redirectResponse) entry.redirectOf = previous;
        entry.responseBody.decoded = true;
        if (p.request.postData) store.append(entry, entry.requestBody, p.request.postData);
        else if (p.request.hasPostData) {
          send('Network.getRequestPostData', { requestId: p.requestId }, session)
            .then(({ postData }) => store.append(entry, entry.requestBody, postData), () => {});
        }
      },
      'Network.requestWillBeSentExtraInfo': (entry, { headers }, key) => {
        if (entry && !entry.wireRequest) setWireRequest(entry, wire(headers));
        else wireHeaders.set(key, wire(headers));
      },
      'Network.responseReceived': (entry, { response }) => {
        if (!entry) return;
        store.respond(entry, response.status, response.statusText,
          entry.wireResponse || objectPairs(response.headers));
      },
      'Network.responseReceivedExtraInfo': (current, { statusCode, headers }) => {
        // The one of a redirect can arrive after the next request was announced.
        const redirected = statusCode >= 300 && statusCode < 400 && current?.redirectOf;
        const entry = redirected && !redirected.wireResponse ? redirected : current;
        if (!entry || entry.wireResponse) return;
        entry.wireResponse = wire(headers);
        entry.responseHeaders = entry.wireResponse;
        store.touch(entry);
      },
      'Network.loadingFinished': (entry, p, key, session) => {
        wireHeaders.delete(key);
        if (!entry) return;
        requests.delete(key);
        // Fetching images and fonts back from the page would be a waste.
        if (/^(?:image|font|media|stylesheet|script)$/.test(entry.type)) {
          entry.responseBody.size = Math.max(0, p.encodedDataLength);
          store.finish(entry);
          return;
        }
        send('Network.getResponseBody', { requestId: p.requestId }, session)
          .then(({ body, base64Encoded }) => store.append(entry, entry.responseBody, body, base64Encoded ? 'base64' : 'utf8'),
            () => { entry.responseBody.size = Math.max(0, p.encodedDataLength); })
          .then(() => store.finish(entry));
      },
      'Network.loadingFailed': (entry, p, key) => {
        wireHeaders.delete(key);
        if (!entry) return;
        requests.delete(key);
        store.finish(entry, p.canceled ? 'canceled' : p.blockedReason || p.errorText || 'error');
      },
      'Network.webSocketCreated': (_entry, p, key) => {
        const entry = store.add('page', { url: p.url, type: 'websocket' });
        if (entry) requests.set(key, entry);
      },
      'Network.webSocketWillSendHandshakeRequest': (entry, { request }) => {
        if (entry) entry.requestHeaders = objectPairs(request.headers);
      },
      'Network.webSocketHandshakeResponseReceived': (entry, { response }) => {
        if (entry) store.respond(entry, response.status, response.statusText, objectPairs(response.headers));
      },
      'Network.webSocketFrameSent': (entry, { response }) => frame(entry, true, response),
      'Network.webSocketFrameReceived': (entry, { response }) => frame(entry, false, response),
      'Network.webSocketFrameError': (entry, { errorMessage }) => { if (entry) entry.error = errorMessage; },
      'Network.webSocketClosed': (entry, _p, key) => {
        requests.delete(key);
        if (entry) store.finish(entry, entry.error);
      },
    };
    const frame = (entry, sent, { opcode, payloadData }) => {
      if (entry) store.frame(entry, sent, opcode === 1 ? payloadData : Buffer.from(payloadData, 'base64'));
    };

    const onMessage = safely((_event, method, params, session = '') => {
      const key = `${session} ${params.requestId}`;
      if (Object.hasOwn(observe, method)) observe[method](requests.get(key), params, key, session || undefined);
    });
    const onDetach = () => {
      pages.delete(contents);
      debug.off('message', onMessage);
      debug.off('detach', onDetach);
      for (const entry of requests.values()) store.finish(entry, 'page closed');
    };
    debug.attach('1.3');
    debug.on('message', onMessage);
    debug.on('detach', onDetach);
    pages.set(contents, () => debug.detach());
    enable();
  }

  const updatePage = safely((contents) => {
    if (contents.isDestroyed()) return;
    if (store.isEnabled('page') && CLAUDE_PAGES.test(contents.getURL())) watchPage(contents);
    else pages.get(contents)?.();
  });

  function hookPages({ app }) {
    app.on('web-contents-created', (_event, contents) => {
      // Not before the first page: an empty target does not answer commands.
      contents.on('did-navigate', () => updatePage(contents));
    });
  }

  for (const hook of [hookNet, hookNode, hookPages]) safely(hook)(electron);
  return {
    unrecorded,
    updatePages: () => electron.webContents.getAllWebContents().forEach(updatePage),
  };
}

module.exports = { capture };
