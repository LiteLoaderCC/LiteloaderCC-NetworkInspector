'use strict';

const TEXT = {
  en: {
    title: 'Network inspector', pause: 'Pause', resume: 'Resume', clear: 'Clear', exportHar: 'Export HAR…',
    search: 'Filter by address, method or status', showStatic: 'Scripts, styles and images', empty: 'No requests yet',
    noMatch: 'No request matches the filter', time: 'Time', method: 'Method', status: 'Status', source: 'Source', host: 'Host',
    path: 'Path', kind: 'Type', size: 'Size', duration: 'Duration', net: 'Electron', node: 'Node.js', page: 'Page',
    pending: 'pending', failed: 'failed', close: 'Close', general: 'General', requestHeaders: 'Request headers',
    requestBody: 'Request body', responseHeaders: 'Response headers', responseBody: 'Response body', messages: 'Messages',
    error: 'Error', redirect: 'Redirect', binary: (n) => `Binary data, ${n}`, truncated: 'Only the beginning was kept',
    dropped: 'No longer kept, to save memory', sent: 'sent', received: 'received', gone: 'This request is no longer kept',
    passedOn: 'Electron passed this straight on to a page. The same request with the source “Page” has its content.',
  },
  'zh-CN': {
    title: '网络抓包', pause: '暂停', resume: '继续', clear: '清空', exportHar: '导出 HAR…',
    search: '按网址、方法或状态码筛选', showStatic: '显示脚本、样式和图片', empty: '还没有请求',
    noMatch: '没有符合筛选条件的请求', time: '时间', method: '方法', status: '状态', source: '来源', host: '主机',
    path: '路径', kind: '类型', size: '大小', duration: '耗时', net: 'Electron', node: 'Node.js', page: '页面',
    pending: '进行中', failed: '失败', close: '关闭', general: '概览', requestHeaders: '请求头',
    requestBody: '请求正文', responseHeaders: '响应头', responseBody: '响应正文', messages: '消息',
    error: '错误', redirect: '重定向', binary: (n) => `二进制数据，${n}`, truncated: '只保留了开头部分',
    dropped: '为节省内存已丢弃', sent: '发送', received: '接收', gone: '这条请求已经不在记录里',
    passedOn: 'Electron 把正文直接转给了页面，内容请看来源为“页面”的同一条请求。',
  },
  'zh-TW': {
    title: '網路抓包', pause: '暫停', resume: '繼續', clear: '清空', exportHar: '匯出 HAR…',
    search: '依網址、方法或狀態碼篩選', showStatic: '顯示指令碼、樣式和圖片', empty: '還沒有請求',
    noMatch: '沒有符合篩選條件的請求', time: '時間', method: '方法', status: '狀態', source: '來源', host: '主機',
    path: '路徑', kind: '類型', size: '大小', duration: '耗時', net: 'Electron', node: 'Node.js', page: '頁面',
    pending: '進行中', failed: '失敗', close: '關閉', general: '概覽', requestHeaders: '請求標頭',
    requestBody: '請求內文', responseHeaders: '回應標頭', responseBody: '回應內文', messages: '訊息',
    error: '錯誤', redirect: '重新導向', binary: (n) => `二進位資料，${n}`, truncated: '只保留了開頭部分',
    dropped: '為節省記憶體已捨棄', sent: '傳送', received: '接收', gone: '這筆請求已經不在記錄裡',
    passedOn: 'Electron 把內文直接轉給了頁面，內容請看來源為「頁面」的同一筆請求。',
  },
};
const COLUMNS = ['time', 'method', 'status', 'source', 'host', 'path', 'kind', 'size', 'duration'];
const SOURCES = ['net', 'node', 'page'];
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
    host: /^(?:https?|wss?):$/.test(url.protocol) ? url.host : `${url.protocol || ''}//${url.host}`,
    path: url.pathname + url.search, kind: kindOf(entry), size: entry.size ? bytes(entry.size) : '',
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

function bodySection(title, data, passedOn) {
  if (!data.size) return [];
  const nodes = [el('h2', {}, `${title} · ${bytes(data.size)}`)];
  if (passedOn) nodes.push(el('p', { className: 'note' }, t.passedOn));
  else if (data.dropped) nodes.push(el('p', { className: 'note' }, t.dropped));
  else if (data.text === null) nodes.push(el('p', { className: 'note' }, t.binary(bytes(data.size))));
  else {
    if (data.truncated) nodes.push(el('p', { className: 'note' }, t.truncated));
    nodes.push(el('pre', {}, pretty(data.text)));
  }
  return nodes;
}

const pairList = (pairs) => el('dl', {}, ...pairs.flatMap(([name, value]) => [el('dt', {}, name), el('dd', {}, value)]));
const pairSection = (title, pairs) => (pairs.length ? [el('h2', {}, title), pairList(pairs)] : []);

let shownDetail = 0; // counts requests for details, to drop late answers

async function showDetail() {
  const request = ++shownDetail;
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
      el('button', { onclick: () => select(null) }, t.close)),
    pairList([
      [t.status, status],
      [t.source, t[d.source]],
      [t.time, new Date(d.start).toLocaleString()],
      ...(d.end ? [[t.duration, duration(d.end - d.start)]] : []),
      ...(d.error ? [[t.error, d.error]] : []),
      ...d.redirects.map((r) => [t.redirect, `${r.status} → ${r.url}`]),
    ]),
    ...pairSection(t.requestHeaders, d.requestHeaders),
    ...bodySection(t.requestBody, d.requestBody),
    ...pairSection(t.responseHeaders, d.responseHeaders),
    ...(d.frames
      ? [el('h2', {}, t.messages), ...d.frames.map((f) => el('pre', { className: f.sent ? 'sent' : '' },
        `${f.sent ? '↑ ' + t.sent : '↓ ' + t.received} · ${clock(f.time)} · ${bytes(f.size)}\n${f.text === null ? t.binary(bytes(f.size)) : pretty(f.text)}`))]
      : bodySection(t.responseBody, d.responseBody, d.passedOn)));
  detail.scrollTop = scrollTop;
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
$('#static').addEventListener('change', filter);
$('#pause').addEventListener('click', async () => {
  paused = !paused;
  await inspector.call('pause', paused);
  drawPause();
});
$('#clear').addEventListener('click', async () => {
  await inspector.call('clear');
  rows.clear();
  body.replaceChildren();
  select(null);
  updateCount();
});
$('#export').addEventListener('click', () => inspector.call('exportHar').catch((e) => alert(e.message)));

inspector.onChanges((entries) => {
  const atEnd = list.scrollTop + list.clientHeight >= list.scrollHeight - 40;
  entries.forEach(update);
  updateCount();
  if (atEnd && selected === null) list.scrollTop = list.scrollHeight;
  if (entries.some(({ id }) => id === selected)) showDetail();
});

inspector.call('init').then((state) => {
  t = TEXT[state.lang];
  paused = state.paused;
  document.documentElement.lang = state.lang;
  document.title = t.title;
  drawPause();
  $('#clear').textContent = t.clear;
  $('#export').textContent = t.exportHar;
  $('#search').placeholder = t.search;
  $('label span').textContent = t.showStatic;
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
