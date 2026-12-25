'use strict';
// Starts Claude Code with the proxy of this plugin. Claude starts it either from its
// main process or through a helper process that is sent the variables to use.
const childProcess = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createProxy, LOCAL } = require('./cli-proxy.cjs');

const PROGRAM = process.platform === 'win32' ? /(?:^|[\\/])claude\.exe$/i : /(?:^|\/)claude$/;

/** Optional request rewriter shipped by the sibling anti-check plugin. */
function loadCliTransform(log) {
  try {
    const file = path.join(__dirname, '..', 'anti-check', 'cli-transform.cjs');
    if (!fs.existsSync(file)) return null;
    const mod = require(file);
    if (mod && typeof mod.match === 'function' && typeof mod.transformRequest === 'function') return mod;
  } catch (e) {
    log('CLI transform module is not available', e);
  }
  return null;
}

/** Claude Code, also when it is started through Claude's own launcher: launcher … -- claude … */
function isClaudeCode(command, args) {
  const program = Array.isArray(args) && /(?:^|[\\/])disclaimer$/.test(command) ? args[args.indexOf('--') + 1] : command;
  return typeof program === 'string' && PROGRAM.test(program) && path.resolve(program) !== path.resolve(process.execPath);
}

/** The variables without any of these, however they are spelled, plus new ones. */
function replaceVariables(env, values) {
  const names = new Set(Object.keys(values).map((name) => name.toLowerCase()));
  const kept = Object.entries(env).filter(([name]) => !names.has(name.toLowerCase()));
  // Programs differ in which spelling of the proxy variables they read.
  const added = Object.entries(values).flatMap(([name, value]) =>
    (/_PROXY$/.test(name) && process.platform !== 'win32' ? [[name, value], [name.toLowerCase(), value]] : [[name, value]]));
  return Object.fromEntries([...kept, ...added]);
}

function captureClaudeCode(electron, { store, unrecorded, log }) {
  let proxy = null;
  let dir = null;

  /** A file with our authority and those that were set before. */
  function writeAuthorities(previous) {
    const text = `${proxy.certificate}${previous}`;
    dir ||= fs.mkdtempSync(path.join(os.tmpdir(), 'llcc-network-inspector-'));
    const file = path.join(dir, `${crypto.createHash('sha256').update(text).digest('hex').slice(0, 16)}.pem`);
    // The system can clean up while Claude is running.
    if (!fs.existsSync(file)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(file, text, { mode: 0o600 });
    }
    return file;
  }

  /** The variables for a start of Claude Code; the same ones when that is not possible. */
  function prepare(env) {
    if (!proxy || !store.isEnabled('cli')) return env;
    try {
      const get = (name) => env[name] || env[name.toUpperCase()] || '';
      if (get('claude_code_client_cert')) throw new Error('a client certificate is set, which only Claude Code itself can use');
      const extra = get('node_extra_ca_certs');
      let previous = '';
      try {
        if (extra) previous = fs.readFileSync(extra, 'utf8');
      } catch {} // Claude Code would have ignored it as well
      const address = proxy.addressFor(get, previous);
      if (!address) throw new Error('the proxy is not ready');
      // Other servers on this computer are left alone, unless the model is behind one.
      const base = get('anthropic_base_url');
      const model = URL.canParse(base) ? new URL(base).hostname.replace(/^\[|\]$/g, '') : '';
      return replaceVariables(env, {
        HTTPS_PROXY: address, HTTP_PROXY: address, NO_PROXY: LOCAL.filter((name) => name !== model).join(),
        NODE_EXTRA_CA_CERTS: writeAuthorities(previous),
      });
    } catch (e) {
      log('Claude Code is not recorded', e);
      return env;
    }
  }

  const { spawn } = childProcess;
  childProcess.spawn = function (command, args, options, ...rest) {
    if (!isClaudeCode(command, args)) return Reflect.apply(spawn, this, arguments);
    const list = Array.isArray(args) ? args : [];
    const given = (Array.isArray(args) ? options : args) || {};
    return Reflect.apply(spawn, this, [command, list, { ...given, env: prepare(given.env || process.env) }, ...rest]);
  };

  const port = new electron.MessageChannelMain().port1;
  const ports = Object.getPrototypeOf(port);
  const { postMessage } = ports;
  ports.postMessage = function (message, ...rest) {
    const start = message?.type === 'spawn' && message.env && isClaudeCode(message.command, message.args);
    return Reflect.apply(postMessage, this, [start ? { ...message, env: prepare(message.env) } : message, ...rest]);
  };

  return {
    /** Called when the setting changes. Once started the proxy stays, for those that use it. */
    update() {
      if (store.isEnabled('cli')) proxy ||= createProxy({ store, unrecorded, log, transform: loadCliTransform(log) });
    },
    close() {
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

module.exports = { captureClaudeCode, isClaudeCode, replaceVariables };
