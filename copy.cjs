'use strict';
// Turns a recorded request into text that repeats or describes it.
const { bodyData, headerOf } = require('./store.cjs');

// Set by the client itself, or no longer true: bodies are stored uncompressed.
const SKIPPED = /^(?:host|connection|proxy-connection|keep-alive|content-length|content-encoding|accept-encoding|transfer-encoding|upgrade|te)$/i;

/** An error whose code the window has a message for. */
const problem = (code) => Object.assign(new Error(code), { code });

/** The parts of a request; a body that is not text comes as bytes. */
function requestParts(entry, d, hide) {
  if (d.method === 'CONNECT') throw problem('tunnel');
  if (!/^https?:/.test(d.url)) throw problem('scheme');
  const { size, dropped, truncated, text } = d.requestBody;
  if (dropped || truncated) throw problem('truncated');
  let body = text;
  if (size && text === null) {
    if (hide) throw problem('binary'); // could contain credentials that cannot be found
    body = bodyData(entry.requestBody, entry.requestHeaders);
  }
  const headers = new Map();
  for (const [name, value] of d.requestHeaders) {
    if (SKIPPED.test(name)) continue;
    const same = [...headers.keys()].find((key) => key.toLowerCase() === name.toLowerCase());
    if (same) headers.set(same, `${headers.get(same)}, ${value}`);
    else headers.set(name, value);
  }
  return { url: d.url, method: d.method, headers: [...headers], body: size ? body : null };
}

const shell = (value) => `'${value.replace(/'/g, `'\\''`)}'`;

function curl({ url, method, headers, body }) {
  const args = [`curl ${shell(url)}`];
  if (/[[\]{}]/.test(url)) args.push('--globoff');
  if (method === 'HEAD') args.push('--head');
  else if (method !== (body === null ? 'GET' : 'POST')) args.push(`-X ${shell(method)}`);
  for (const [name, value] of headers) args.push(`-H ${shell(value ? `${name}: ${value}` : `${name};`)}`);
  // Without this curl would claim that the body is a form.
  if (body !== null && !headerOf(headers, 'content-type')) args.push(`-H 'Content-Type:'`);
  args.push('--compressed');
  if (typeof body === 'string') args.push(`--data-raw ${shell(body)}`);
  if (Buffer.isBuffer(body)) {
    args[0] = `printf %s ${shell(body.toString('base64'))} | base64 -d | ${args[0]}`;
    args.push('--data-binary @-');
  }
  return args.join(' \\\n  ');
}

const quoted = JSON.stringify; // also valid in JavaScript and Python

function javascript({ url, method, headers, body }) {
  const lines = [`  method: ${quoted(method)},`];
  if (headers.length) lines.push('  headers: {', ...headers.map(([name, value]) => `    ${quoted(name)}: ${quoted(value)},`), '  },');
  if (typeof body === 'string') {
    // For a string without a type fetch would add one, for bytes it does not.
    lines.push(`  body: ${headerOf(headers, 'content-type') ? quoted(body) : `new TextEncoder().encode(${quoted(body)})`},`);
  }
  if (Buffer.isBuffer(body)) lines.push(`  body: Buffer.from(${quoted(body.toString('base64'))}, 'base64'),`);
  return [`const response = await fetch(${quoted(url)}, {`, ...lines, '});', 'console.log(response.status, await response.text());'].join('\n');
}

function python({ url, method, headers, body }) {
  const lines = [`    ${quoted(method)},`, `    ${quoted(url)},`];
  if (headers.length) lines.push('    headers={', ...headers.map(([name, value]) => `        ${quoted(name)}: ${quoted(value)},`), '    },');
  if (typeof body === 'string') lines.push(`    data=${quoted(body)}.encode(),`);
  if (Buffer.isBuffer(body)) lines.push(`    data=base64.b64decode(${quoted(body.toString('base64'))}),`);
  return [...(Buffer.isBuffer(body) ? ['import base64'] : []), 'import requests', '', 'response = requests.request(', ...lines, ')',
    'print(response.status_code, response.text)'].join('\n');
}

function bodyText({ text, size, dropped }) {
  if (!size) throw problem('empty');
  if (dropped) throw problem('dropped');
  if (text === null) throw problem('binary');
  return text;
}

const FORMATS = {
  curl: (entry, d, hide) => curl(requestParts(entry, d, hide)),
  fetch: (entry, d, hide) => javascript(requestParts(entry, d, hide)),
  python: (entry, d, hide) => python(requestParts(entry, d, hide)),
  url: (_entry, d) => d.url,
  requestBody: (_entry, d) => bodyText(d.requestBody),
  responseBody: (_entry, d) => bodyText(d.responseBody),
  json: (_entry, d) => quoted(d, null, 2),
};

module.exports = {
  formats: Object.keys(FORMATS),
  copyText(store, entry, format) {
    if (!Object.hasOwn(FORMATS, format)) throw new Error(`unknown format: ${format}`);
    return FORMATS[format](entry, store.describe(entry), store.hide);
  },
};
