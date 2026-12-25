// The settings page of this plugin, shown below LiteLoaderCC in Claude's settings.
(() => {
  'use strict';

  const PLUGIN_ID = 'network-inspector';
  const TEXT = {
    en: {
      window: 'Recorded requests', windowHint: 'Kept in memory until Claude quits; credentials are hidden',
      open: 'Open', openAtStart: 'Open when Claude starts', openAtStartHint: 'For example, to watch the sign-in',
      record: 'Record',
      net: ['Main process: Electron', 'net.fetch, net.request, session.fetch and net.WebSocket'],
      node: ['Main process: Node.js', 'fetch, http, https and WebSocket'],
      page: ['Claude’s own pages', 'Without sites in the built-in browser'],
    },
    'zh-CN': {
      window: '已记录的请求', windowHint: '只保存在内存里，退出 Claude 就清空；登录凭据会隐藏',
      open: '打开', openAtStart: 'Claude 启动时打开', openAtStartHint: '例如想看登录过程的请求时',
      record: '记录范围',
      net: ['主进程：Electron', 'net.fetch、net.request、session.fetch 和 net.WebSocket'],
      node: ['主进程：Node.js', 'fetch、http、https 和 WebSocket'],
      page: ['Claude 自己的页面', '不含内置浏览器里打开的网站'],
    },
    'zh-TW': {
      window: '已記錄的請求', windowHint: '只保存在記憶體裡，結束 Claude 就清空；登入憑證會隱藏',
      open: '開啟', openAtStart: 'Claude 啟動時開啟', openAtStartHint: '例如想看登入過程的請求時',
      record: '記錄範圍',
      net: ['主程序：Electron', 'net.fetch、net.request、session.fetch 和 net.WebSocket'],
      node: ['主程序：Node.js', 'fetch、http、https 和 WebSocket'],
      page: ['Claude 自己的頁面', '不含內建瀏覽器裡開啟的網站'],
    },
  };

  claudePlugins.registerSettingsPage(PLUGIN_ID, {
    async render(container, ui) {
      const t = TEXT[ui.lang];
      const settings = await claudePlugins.getSettings(PLUGIN_ID);
      const toggle = (name, value) => ui.toggle(value, (on) => claudePlugins.invoke(PLUGIN_ID, 'set', name, on));
      container.append(
        ui.group('',
          ui.row({ title: t.window, description: t.windowHint },
            ui.button(t.open, () => claudePlugins.invoke(PLUGIN_ID, 'open'))),
          ui.row({ title: t.openAtStart, description: t.openAtStartHint },
            toggle('openAtStart', settings.openAtStart === true))),
        ui.group(t.record, ...['net', 'node', 'page'].map((source) =>
          ui.row({ title: t[source][0], description: t[source][1] }, toggle(source, settings[source] !== false)))));
    },
  });
})();
