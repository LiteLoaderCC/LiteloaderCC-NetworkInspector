'use strict';
// Certificates for reading the traffic of Claude Code. The authority exists only
// while Claude runs, its key never leaves memory, and only Claude Code is told to
// trust it. Node can sign but not write certificates, hence the ASN.1 in here.
const crypto = require('crypto');
const net = require('net');
const tls = require('tls');

const DAY = 24 * 60 * 60 * 1000;

function der(tag, ...parts) {
  const data = Buffer.concat(parts.map((part) => (Buffer.isBuffer(part) ? part : Buffer.from(part))));
  if (data.length < 128) return Buffer.concat([Buffer.from([tag, data.length]), data]);
  const length = Buffer.from(data.length.toString(16).padStart(data.length > 0xffff ? 6 : data.length > 0xff ? 4 : 2, '0'), 'hex');
  return Buffer.concat([Buffer.from([tag, 0x80 | length.length]), length, data]);
}

const sequence = (...parts) => der(0x30, ...parts);
const integer = (bytes) => der(0x02, bytes);
const octets = (...parts) => der(0x04, ...parts);
const bits = (data) => der(0x03, [0], data);

function oid(text) {
  const [first, second, ...rest] = text.split('.').map(Number);
  const bytes = [first * 40 + second];
  for (const n of rest) {
    const group = [n & 127];
    for (let left = n >> 7; left; left >>= 7) group.unshift((left & 127) | 128);
    bytes.push(...group);
  }
  return der(0x06, bytes);
}

const SHA256_ECDSA = sequence(oid('1.2.840.10045.4.3.2'));
const nameOf = (text) => sequence(der(0x31, sequence(oid('2.5.4.3'), der(0x0c, text))));
const time = (ms) => der(0x17, new Date(ms).toISOString().replace(/[-:T]|\.\d+/g, '').slice(2)); // UTCTime
const extension = (id, critical, value) =>
  sequence(oid(id), ...(critical ? [der(0x01, [0xff])] : []), octets(value));

const newKeys = () => crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const publicDer = (key) => key.export({ type: 'spki', format: 'der' });
const keyId = (key) => crypto.createHash('sha1').update(publicDer(key)).digest();

function certificate({ subject, key, issuer, issuerKeys, extensions }) {
  const serial = crypto.randomBytes(16);
  serial[0] = (serial[0] & 0x7f) | 0x40; // positive, without leading zeros
  const now = Date.now();
  const content = sequence(
    der(0xa0, integer([2])), integer(serial), SHA256_ECDSA, nameOf(issuer),
    sequence(time(now - DAY), time(now + 365 * DAY)), nameOf(subject), publicDer(key),
    der(0xa3, sequence(...extensions)));
  const signed = sequence(content, SHA256_ECDSA, bits(crypto.sign('sha256', content, issuerKeys.privateKey)));
  return `-----BEGIN CERTIFICATE-----\n${signed.toString('base64').replace(/.{1,64}/g, '$&\n')}-----END CERTIFICATE-----\n`;
}

/** Bytes of an IP address, as they are in a certificate. */
function addressBytes(host) {
  if (net.isIPv4(host)) return Buffer.from(host.split('.').map(Number));
  const groups = new URL(`http://[${host}]`).hostname.slice(1, -1).split('::').map((side) => side.split(':').filter(Boolean));
  const zeros = Array(8 - groups.flat().length).fill('0');
  const all = groups.length > 1 ? [...groups[0], ...zeros, ...groups[1]] : groups[0];
  return Buffer.from(all.map((group) => group.padStart(4, '0')).join(''), 'hex');
}

function createAuthority() {
  const name = `LiteLoaderCC network-inspector ${crypto.randomBytes(4).toString('hex')}`;
  const issuerKeys = newKeys();
  const site = newKeys();
  const contexts = new Map(); // host -> SecureContext
  const issuedBy = extension('2.5.29.35', false, sequence(der(0x80, keyId(issuerKeys.publicKey))));

  return {
    pem: certificate({
      subject: name, key: issuerKeys.publicKey, issuer: name, issuerKeys,
      extensions: [
        extension('2.5.29.19', true, sequence(der(0x01, [0xff]), integer([0]))), // an authority, for sites only
        extension('2.5.29.15', true, der(0x03, [2, 0x04])), // signs certificates
        extension('2.5.29.14', false, octets(keyId(issuerKeys.publicKey))),
      ],
    }),
    contextFor(host) {
      if (!contexts.has(host)) {
        const cert = certificate({
          subject: 'LiteLoaderCC network-inspector', key: site.publicKey, issuer: name, issuerKeys,
          extensions: [
            extension('2.5.29.17', false, sequence(net.isIP(host) ? der(0x87, addressBytes(host)) : der(0x82, host))),
            extension('2.5.29.15', true, der(0x03, [7, 0x80])), // digital signature
            extension('2.5.29.37', false, sequence(oid('1.3.6.1.5.5.7.3.1'))), // server
            issuedBy,
          ],
        });
        contexts.set(host, tls.createSecureContext({ cert, key: site.privateKey.export({ type: 'pkcs8', format: 'pem' }) }));
      }
      return contexts.get(host);
    },
  };
}

module.exports = { createAuthority };
