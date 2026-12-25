// The settings page of this plugin, shown below LiteLoaderCC in Claude's settings.
(() => {
  'use strict';

  const PLUGIN_ID = 'network-inspector';
  const SOURCES = ['net', 'node', 'page', 'cli'];
  const TEXT = {
    en: {
      window: ['Recorded requests', 'In a window of its own. Right-click a request to copy it as cURL and more'], open: 'Open',
      openAtStart: ['Open when Claude starts', 'For example, to watch the sign-in'],
      record: 'Record',
      net: ['Main process: Electron', 'net.fetch, net.request, session.fetch and net.WebSocket'],
      node: ['Main process: Node.js', 'fetch, http, https and WebSocket'],
      page: ['Claude’s own pages', 'Without sites in the built-in browser'],
      cli: ['Claude Code', 'Everything it sends, including conversations and code, through a local proxy. For sessions started from now on'],
      maxBody: ['Size kept per body', 'Longer ones are cut off and cannot be copied as a command'],
      logs: 'Log files',
      log: ['Save to files', 'Credentials are always hidden in them, conversations are not'],
      logOptions: { off: 'Off', summary: 'Without bodies', full: 'Everything' },
      logDays: ['Keep for'], days: (n) => (n === '1' ? '1 day' : `${n} days`),
      folder: ['Log folder', 'One file per day, one JSON object per line'],
      privacy: 'Privacy',
      hide: ['Hide credentials', 'Tokens, cookies and passwords in the window, copies and HAR files. Copied commands only work with them'],
    },
    'zh-CN': {
      window: ['已记录的请求', '在独立窗口里查看。右键请求可以复制为 cURL 等格式'], open: '打开',
      openAtStart: ['Claude 启动时打开', '例如想看登录过程的请求时'],
      record: '记录范围',
      net: ['主进程：Electron', 'net.fetch、net.request、session.fetch 和 net.WebSocket'],
      node: ['主进程：Node.js', 'fetch、http、https 和 WebSocket'],
      page: ['Claude 自己的页面', '不含内置浏览器里打开的网站'],
      cli: ['Claude Code', '通过本地代理记录它发出的全部内容，包括对话和代码。对之后启动的会话生效'],
      maxBody: ['每个正文最多保留', '超出的部分会截断，截断后不能复制成命令'],
      logs: '日志文件',
      log: ['保存到文件', '文件里始终隐藏登录凭据，但不隐藏对话内容'],
      logOptions: { off: '不保存', summary: '不含正文', full: '全部内容' },
      logDays: ['保留时间'], days: (n) => `${n} 天`,
      folder: ['日志文件夹', '每天一个文件，每行一个 JSON'],
      privacy: '隐私',
      hide: ['隐藏登录凭据', '包括窗口、复制和 HAR 里的 token、Cookie 和密码。关闭后，复制的命令才能直接运行'],
    },
    'zh-TW': {
      window: ['已記錄的請求', '在獨立視窗裡檢視。右鍵請求可以複製為 cURL 等格式'], open: '開啟',
      openAtStart: ['Claude 啟動時開啟', '例如想看登入過程的請求時'],
      record: '記錄範圍',
      net: ['主程序：Electron', 'net.fetch、net.request、session.fetch 和 net.WebSocket'],
      node: ['主程序：Node.js', 'fetch、http、https 和 WebSocket'],
      page: ['Claude 自己的頁面', '不含內建瀏覽器裡開啟的網站'],
      cli: ['Claude Code', '透過本機代理記錄它送出的全部內容，包括對話和程式碼。對之後啟動的工作階段生效'],
      maxBody: ['每個內文最多保留', '超出的部分會截斷，截斷後不能複製成命令'],
      logs: '記錄檔',
      log: ['儲存到檔案', '檔案裡始終隱藏登入憑證，但不隱藏對話內容'],
      logOptions: { off: '不儲存', summary: '不含內文', full: '全部內容' },
      logDays: ['保留時間'], days: (n) => `${n} 天`,
      folder: ['記錄檔資料夾', '每天一個檔案，每行一個 JSON'],
      privacy: '隱私',
      hide: ['隱藏登入憑證', '包括視窗、複製和 HAR 裡的 token、Cookie 和密碼。關閉後，複製的命令才能直接執行'],
    },
  };

  claudePlugins.registerSettingsPage(PLUGIN_ID, {
    async render(container, ui) {
      const t = TEXT[ui.lang];
      const invoke = (...args) => claudePlugins.invoke(PLUGIN_ID, ...args);
      const settings = await invoke('settings');
      const row = (name, control) => ui.row({ title: t[name][0], description: t[name][1] }, control);
      const toggle = (name) => row(name, ui.toggle(settings[name], (on) => invoke('set', name, on)));
      const select = (name, options) => row(name, ui.select(options, settings[name], (value) => invoke('set', name, value)));
      container.append(
        ui.group('', row('window', ui.button(t.open, () => invoke('open'))), toggle('openAtStart')),
        ui.group(t.record, ...SOURCES.map(toggle),
          select('maxBody', [['512k', '512 KB'], ['4m', '4 MB'], ['16m', '16 MB']])),
        ui.group(t.logs,
          select('log', Object.entries(t.logOptions)),
          select('logDays', ['1', '7', '30', '90'].map((n) => [n, t.days(n)])),
          row('folder', ui.button(t.open, () => invoke('openLogs')))),
        ui.group(t.privacy, toggle('hide')));
    },
  });
})();
