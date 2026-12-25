'use strict';

const TEXT = {
  en: {
    title: 'Network inspector', pause: 'Pause', resume: 'Resume', clear: 'Clear', exportHar: 'Export HAR…',
    search: 'Filter by address, method or status', showStatic: 'Scripts, styles and images', empty: 'No requests yet',
    noMatch: 'No request matches the filter', time: 'Time', method: 'Method', status: 'Status', source: 'Source', host: 'Host',
    path: 'Path', kind: 'Type', size: 'Received', duration: 'Duration', net: 'Electron', node: 'Node.js', page: 'Page', cli: 'Claude Code', sent: 'Uploaded',
    pending: 'pending', failed: 'failed', close: 'Close', general: 'General', requestHeaders: 'Request headers',
    requestBody: 'Request body', responseHeaders: 'Response headers', responseBody: 'Response body', messages: 'Messages',
    error: 'Error', redirect: 'Redirect', binary: (n) => `Binary data, ${n}`, truncated: 'Only the beginning was kept',
    dropped: 'No longer kept, to save memory', frameSent: 'sent', frameReceived: 'received', gone: 'This request is no longer kept',
    tunnel: 'Not decrypted, usually because it was made by a program that Claude Code runs, such as git or curl. Only the host and the size are known.',
    hosts: 'Destinations', requests: 'Requests', allHosts: (n) => `${n} hosts. Click one to show only its requests.`,
    passedOn: 'Electron passed this straight on to a page. The same request with the source “Page” has its content.',
    showSecrets: 'Credentials', copy: 'Copy…', copied: 'Copied', parameters: 'Address parameters', addedNote: 'added by Electron',
    formats: { curl: 'Copy as cURL', fetch: 'Copy as JavaScript fetch', python: 'Copy as Python requests', url: 'Copy address', requestBody: 'Copy request body', responseBody: 'Copy response body', json: 'Copy everything as JSON' },
    problems: {
      tunnel: 'This connection was not decrypted, so there is no request to copy',
      gone: 'This request is no longer kept', scheme: 'Only http and https requests can be copied like this', empty: 'There is no body',
      truncated: 'The request body was not kept completely. Raise the limit in the settings of the plugin.', dropped: 'The body was dropped to save memory',
      binary: 'The body is binary data. To copy it as part of a command, show credentials first.',
    },
  },
  'zh-CN': {
    title: '网络抓包', pause: '暂停', resume: '继续', clear: '清空', exportHar: '导出 HAR…',
    search: '按网址、方法或状态码筛选', showStatic: '显示脚本、样式和图片', empty: '还没有请求',
    noMatch: '没有符合筛选条件的请求', time: '时间', method: '方法', status: '状态', source: '来源', host: '主机',
    path: '路径', kind: '类型', size: '下载', duration: '耗时', net: 'Electron', node: 'Node.js', page: '页面', cli: 'Claude Code', sent: '上传',
    pending: '进行中', failed: '失败', close: '关闭', general: '概览', requestHeaders: '请求头',
    requestBody: '请求正文', responseHeaders: '响应头', responseBody: '响应正文', messages: '消息',
    error: '错误', redirect: '重定向', binary: (n) => `二进制数据，${n}`, truncated: '只保留了开头部分',
    dropped: '为节省内存已丢弃', frameSent: '发送', frameReceived: '接收', gone: '这条请求已经不在记录里',
    tunnel: '没有解密：通常由 Claude Code 执行的程序发出，例如 git 或 curl，只知道域名和大小。',
    hosts: '目的地', requests: '请求数', allHosts: (n) => `共 ${n} 个域名，点击后只看它的请求。`,
    passedOn: 'Electron 把正文直接转给了页面，内容请看来源为“页面”的同一条请求。',
    showSecrets: '显示登录凭据', copy: '复制…', copied: '已复制', parameters: '网址参数', addedNote: '由 Electron 添加',
    formats: { curl: '复制为 cURL', fetch: '复制为 JavaScript fetch', python: '复制为 Python requests', url: '复制网址', requestBody: '复制请求正文', responseBody: '复制响应正文', json: '复制全部信息（JSON）' },
    problems: {
      tunnel: '这个连接没有解密，没有可以复制的请求',
      gone: '这条请求已经不在记录里', scheme: '只有 http 和 https 请求能这样复制', empty: '没有正文',
      truncated: '请求正文没有完整保留，请在插件设置里调高上限', dropped: '正文为节省内存已丢弃',
      binary: '正文是二进制数据。要复制成命令，请先勾选“显示登录凭据”',
    },
  },
  'zh-TW': {
    title: '網路抓包', pause: '暫停', resume: '繼續', clear: '清空', exportHar: '匯出 HAR…',
    search: '依網址、方法或狀態碼篩選', showStatic: '顯示指令碼、樣式和圖片', empty: '還沒有請求',
    noMatch: '沒有符合篩選條件的請求', time: '時間', method: '方法', status: '狀態', source: '來源', host: '主機',
    path: '路徑', kind: '類型', size: '下載', duration: '耗時', net: 'Electron', node: 'Node.js', page: '頁面', cli: 'Claude Code', sent: '上傳',
    pending: '進行中', failed: '失敗', close: '關閉', general: '概覽', requestHeaders: '請求標頭',
    requestBody: '請求內文', responseHeaders: '回應標頭', responseBody: '回應內文', messages: '訊息',
    error: '錯誤', redirect: '重新導向', binary: (n) => `二進位資料，${n}`, truncated: '只保留了開頭部分',
    dropped: '為節省記憶體已捨棄', frameSent: '傳送', frameReceived: '接收', gone: '這筆請求已經不在記錄裡',
    tunnel: '沒有解密：通常由 Claude Code 執行的程式發出，例如 git 或 curl，只知道網域和大小。',
    hosts: '目的地', requests: '請求數', allHosts: (n) => `共 ${n} 個網域，點擊後只看它的請求。`,
    passedOn: 'Electron 把內文直接轉給了頁面，內容請看來源為「頁面」的同一筆請求。',
    showSecrets: '顯示登入憑證', copy: '複製…', copied: '已複製', parameters: '網址參數', addedNote: '由 Electron 加入',
    formats: { curl: '複製為 cURL', fetch: '複製為 JavaScript fetch', python: '複製為 Python requests', url: '複製網址', requestBody: '複製請求內文', responseBody: '複製回應內文', json: '複製全部資訊（JSON）' },
    problems: {
      tunnel: '這個連線沒有解密，沒有可以複製的請求',
      gone: '這筆請求已經不在記錄裡', scheme: '只有 http 和 https 請求能這樣複製', empty: '沒有內文',
      truncated: '請求內文沒有完整保留，請在外掛設定裡調高上限', dropped: '內文為節省記憶體已捨棄',
      binary: '內文是二進位資料。要複製成命令，請先勾選「顯示登入憑證」',
    },
  },
};
const COLUMNS = ['time', 'method', 'status', 'source', 'host', 'path', 'kind', 'sent', 'size', 'duration'];
const SOURCES = ['net', 'node', 'page', 'cli'];
const MAX_ROWS = 2000; // as in store.cjs
const STATIC_TYPE = /^(?:script|stylesheet|image|font|media)$/;
const STATIC_MIME = /^(?:text\/css|image\/|font\/|(?:text|application)\/(?:x-)?javascript)/;

const $ = (selector) => document.querySelector(selector);
const body = $('tbody');
const list = $('#list');
const detail = $('#detail');
const rows = new Map(); // id -> { entry, row, cells }
const sources = new Set(SOURCES);
let t = TEXT.en;
let selected = null;
let paused = false;
let hostsShown = false; // the list of hosts, while no request is selected

const el = (tag, props, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const bytes = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const duration = (ms) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);
const clock = (time) => new Date(time).toLocaleTimeString([], { hour12: false });
const kindOf = ({ type, mime }) => (type === 'websocket' ? type : mime.replace(/^(?:application|text)\//, '') || type);

function statusOf({ state, status }) {
  if (state === 'failed') return [status || t.failed, 'bad'];
  if (!status) return [state === 'pending' ? '…' : '', ''];
  return [status, status >= 400 ? 'bad' : status >= 300 ? 'warn' : 'ok'];
}

function hostOf({ url }) {
  if (!URL.canParse(url)) return '';
  const { protocol, host } = new URL(url);
  return /^(?:https?|wss?):$/.test(protocol) ? host : `${protocol}//${host}`;
}

function matches(entry) {
  if (!sources.has(entry.source)) return false;
  if (!$('#static').checked && (STATIC_TYPE.test(entry.type) || STATIC_MIME.test(entry.mime))) return false;
  const text = `${entry.method} ${entry.status || ''} ${entry.url}`.toLowerCase();
  return $('#search').value.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

function update(entry) {
  let item = rows.get(entry.id);
  if (!item) {
    const cells = Object.fromEntries(COLUMNS.map((name) => [name, el('td', { className: name })]));
    const row = el('tr', {}, ...Object.values(cells));
    row.dataset.id = entry.id;
    item = { row, cells };
    rows.set(entry.id, item);
    body.append(row);
    if (rows.size > MAX_ROWS) {
      const [oldest, { row: first }] = rows.entries().next().value;
      first.remove();
      rows.delete(oldest);
    }
  }
  item.entry = entry;
  const { cells } = item;
  const url = URL.canParse(entry.url) ? new URL(entry.url) : { host: '', pathname: entry.url, search: '' };
  const [status, color] = statusOf(entry);
  const values = {
    time: clock(entry.start), method: entry.method, status, source: t[entry.source],
    host: hostOf(entry),
    path: url.pathname + url.search, kind: kindOf(entry), sent: entry.sent ? bytes(entry.sent) : '', size: entry.size ? bytes(entry.size) : '',
    duration: entry.end ? duration(entry.end - entry.start) : '',
  };
  for (const name of COLUMNS) cells[name].textContent = values[name];
  cells.status.className = `status ${color}`;
  cells.path.title = entry.url;
  item.row.hidden = !matches(entry);
}

function updateCount() {
  const shown = [...rows.values()].filter(({ row }) => !row.hidden).length;
  $('#count').textContent = shown === rows.size ? `${shown}` : `${shown} / ${rows.size}`;
  $('#empty').hidden = shown > 0;
  $('#empty').textContent = rows.size ? t.noMatch : t.empty;
}

function filter() {
  for (const { entry, row } of rows.values()) row.hidden = !matches(entry);
  updateCount();
}

// ---------------------------------------------------------------- details

function pretty(text) {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

/** The fields of a form as lines, any other text as it is or as formatted JSON. */
const readable = (text, type) => (/urlencoded/i.test(type)
  ? [...new URLSearchParams(text)].map(([name, value]) => `${name} = ${value}`).join('\n') : pretty(text));

function bodySection(title, data, { headers = [], passedOn, type }) {
  if (!data.size) return [];
  const nodes = [el('h2', {}, `${title} · ${bytes(data.size)}`)];
  if (type === 'tunnel') nodes.push(el('p', { className: 'note' }, t.tunnel));
  else if (passedOn) nodes.push(el('p', { className: 'note' }, t.passedOn));
  else if (data.dropped) nodes.push(el('p', { className: 'note' }, t.dropped));
  else if (data.text === null) nodes.push(el('p', { className: 'note' }, t.binary(bytes(data.size))));
  else {
    if (data.truncated) nodes.push(el('p', { className: 'note' }, t.truncated));
    nodes.push(el('pre', {}, readable(data.text, typeOf(headers))));
  }
  return nodes;
}

const pairList = (pairs, added = []) => el('dl', {}, ...pairs.flatMap(([name, value]) => {
  const text = el('dd', {}, value);
  if (added.includes(name)) {
    text.className = 'added';
    text.dataset.note = t.addedNote;
  }
  return [el('dt', {}, name), text];
}));
const pairSection = (title, pairs, added) => (pairs.length ? [el('h2', {}, title), pairList(pairs, added)] : []);
const typeOf = (headers) => headers.find(([name]) => name.toLowerCase() === 'content-type')?.[1] ?? '';

let shownDetail = 0; // counts requests for details, to drop late answers

/** Every host that was contacted, by any request and not only the shown ones. */
function drawHosts() {
  const hosts = new Map();
  for (const { entry } of rows.values()) {
    const host = hostOf(entry);
    const sum = hosts.get(host) || { count: 0, sent: 0, size: 0, sources: new Set() };
    hosts.set(host, sum);
    sum.count++;
    sum.sent += entry.sent;
    sum.size += entry.size;
    sum.sources.add(t[entry.source]);
  }
  const lines = [...hosts].sort(([, a], [, b]) => b.sent - a.sent || b.count - a.count).map(([host, sum]) => {
    const row = el('tr', {}, ...[host, [...sum.sources].join(', '), sum.count, bytes(sum.sent), bytes(sum.size)]
      .map((value) => el('td', {}, String(value))));
    row.addEventListener('click', () => {
      $('#search').value = host;
      filter();
    });
    return row;
  });
  const { scrollTop } = detail;
  detail.replaceChildren(
    el('div', { className: 'top' }, el('h1', {}, t.hosts), el('button', { onclick: () => showHosts(false) }, t.close)),
    el('p', { className: 'note' }, t.allHosts(hosts.size)),
    el('table', { className: 'hosts' },
      el('thead', {}, el('tr', {}, ...[t.host, t.source, t.requests, t.sent, t.size].map((name) => el('th', {}, name)))),
      el('tbody', {}, ...lines)));
  detail.scrollTop = scrollTop;
}

function showHosts(shown) {
  hostsShown = shown;
  $('#hosts').setAttribute('aria-pressed', String(shown));
  select(null);
}

async function showDetail() {
  const request = ++shownDetail;
  if (selected === null && hostsShown) {
    document.body.classList.add('compact');
    detail.hidden = false;
    drawHosts();
    return;
  }
  const d = selected && await inspector.call('detail', selected);
  if (request !== shownDetail) return;
  document.body.classList.toggle('compact', selected !== null);
  detail.hidden = selected === null;
  if (selected === null) return;
  if (!d) {
    detail.replaceChildren(el('p', { className: 'note' }, t.gone));
    return;
  }
  const status = d.state === 'pending' && !d.status ? t.pending : `${d.status || t.failed} ${d.statusText}`.trim();
  const { scrollTop } = detail;
  detail.replaceChildren(
    el('div', { className: 'top' }, el('h1', {}, `${d.method} ${d.url}`),
      el('button', { onclick: () => copyMenu(d.id) }, t.copy),
      el('button', { onclick: () => select(null) }, t.close)),
    pairList([
      [t.status, status],
      [t.source, t[d.source]],
      [t.time, new Date(d.start).toLocaleString()],
      ...(d.end ? [[t.duration, duration(d.end - d.start)]] : []),
      ...(d.error ? [[t.error, d.error]] : []),
      ...d.redirects.map((r) => [t.redirect, `${r.status} → ${r.url}`]),
    ]),
    ...pairSection(t.parameters, URL.canParse(d.url) ? [...new URL(d.url).searchParams] : []),
    ...pairSection(t.requestHeaders, d.requestHeaders, d.addedHeaders),
    ...bodySection(t.requestBody, d.requestBody, { headers: d.requestHeaders, type: d.type }),
    ...pairSection(t.responseHeaders, d.responseHeaders),
    ...(d.frames
      ? [el('h2', {}, t.messages), ...d.frames.map((f) => el('pre', { className: f.sent ? 'sent' : '' },
        `${f.sent ? '↑ ' + t.frameSent : '↓ ' + t.frameReceived} · ${clock(f.time)} · ${bytes(f.size)}\n${f.text === null ? t.binary(bytes(f.size)) : pretty(f.text)}`))]
      : bodySection(t.responseBody, d.responseBody, { headers: d.responseHeaders, passedOn: d.passedOn, type: d.type })));
  detail.scrollTop = scrollTop;
}

// ------------------------------------------------------------------- copy

let toastTimer = 0;

function toast(text, problem) {
  clearTimeout(toastTimer);
  $('#toast').textContent = text;
  $('#toast').classList.toggle('problem', problem);
  $('#toast').hidden = false;
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, problem ? 5000 : 1500);
}

async function copyMenu(id) {
  const result = await inspector.call('copyMenu', { id, labels: t.formats });
  if (result) toast(result.problem ? t.problems[result.problem] : t.copied, Boolean(result.problem));
}

function select(id) {
  if (selected !== null) rows.get(selected)?.row.removeAttribute('aria-selected');
  if (id !== selected) detail.scrollTop = 0;
  selected = id;
  const row = id !== null && rows.get(id)?.row;
  if (row) {
    row.setAttribute('aria-selected', 'true');
    row.scrollIntoView({ block: 'nearest' });
  }
  showDetail();
}

// ----------------------------------------------------------------- set-up

function drawPause() {
  $('#pause').textContent = paused ? t.resume : t.pause;
  $('#pause').setAttribute('aria-pressed', String(paused));
}

body.addEventListener('click', ({ target }) => {
  const row = target.closest('tr');
  if (row) select(Number(row.dataset.id));
});
body.addEventListener('contextmenu', (event) => {
  const row = event.target.closest('tr');
  if (!row) return;
  event.preventDefault();
  select(Number(row.dataset.id));
  copyMenu(Number(row.dataset.id));
});
list.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') select(null);
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  event.preventDefault();
  const next = event.key === 'ArrowDown' ? 'nextElementSibling' : 'previousElementSibling';
  let row = selected !== null && rows.get(selected)?.row;
  row = row ? row[next] : body.firstElementChild;
  while (row?.hidden) row = row[next];
  if (row) select(Number(row.dataset.id));
});
$('#search').addEventListener('input', filter);
$('#hosts').addEventListener('click', () => showHosts(!hostsShown || selected !== null));
$('#static').addEventListener('change', filter);
$('#pause').addEventListener('click', async () => {
  paused = !paused;
  await inspector.call('pause', paused);
  drawPause();
});
$('#secrets').addEventListener('change', ({ target }) => inspector.call('hide', !target.checked));

function empty() {
  rows.clear();
  body.replaceChildren();
}

$('#clear').addEventListener('click', async () => {
  await inspector.call('clear');
  empty();
  select(null);
  updateCount();
});
$('#export').addEventListener('click', () => inspector.call('exportHar').catch((e) => alert(e.message)));

inspector.onChanges(async (entries) => {
  if (!entries) { // credentials are shown or hidden from now on
    const state = await inspector.call('init');
    $('#secrets').checked = !state.hide;
    empty();
    state.entries.forEach(update);
    updateCount();
    select(selected);
    return;
  }
  const atEnd = list.scrollTop + list.clientHeight >= list.scrollHeight - 40;
  entries.forEach(update);
  updateCount();
  if (atEnd && selected === null) list.scrollTop = list.scrollHeight;
  if (selected === null ? hostsShown : entries.some(({ id }) => id === selected)) showDetail();
});

inspector.call('init').then((state) => {
  t = TEXT[state.lang];
  paused = state.paused;
  document.documentElement.lang = state.lang;
  document.title = t.title;
  drawPause();
  $('#clear').textContent = t.clear;
  $('#export').textContent = t.exportHar;
  $('#hosts').textContent = t.hosts;
  $('#search').placeholder = t.search;
  $('#static + span').textContent = t.showStatic;
  $('#secrets + span').textContent = t.showSecrets;
  $('#secrets').checked = !state.hide;
  $('thead tr').append(...COLUMNS.map((name) => el('th', { className: name }, t[name])));
  $('#sources').append(...SOURCES.map((source) => {
    const chip = el('button', {}, t[source]);
    chip.setAttribute('aria-pressed', 'true');
    chip.addEventListener('click', () => {
      if (!sources.delete(source)) sources.add(source);
      chip.setAttribute('aria-pressed', String(sources.has(source)));
      filter();
    });
    return chip;
  }));
  state.entries.forEach(update);
  updateCount();
  list.scrollTop = list.scrollHeight;
});
