# Network inspector

[LiteLoaderCC](https://github.com/LiteLoaderCC/LiteloaderCC) 官方插件，由 LiteLoaderCC 组织维护，与 Anthropic 无关。

记录 Claude 发起的网络请求，在独立窗口里查看，可以筛选、暂停和导出 HAR。

## 安装

需要先用 LiteLoaderCC 安装器开启注入。然后把本仓库放进插件目录，重启 Claude：

```bash
# macOS
git clone https://github.com/LiteLoaderCC/LiteloaderCC-network-inspector.git ~/Library/Application\ Support/LiteLoaderCC/plugins/network-inspector
```

```powershell
# Windows
git clone https://github.com/LiteLoaderCC/LiteloaderCC-network-inspector.git $env:APPDATA\LiteLoaderCC\plugins\network-inspector
```

没有 git 时，可以下载 ZIP，解压后把文件夹放到同样的位置。

之后在 Claude 设置窗的 LiteLoaderCC → Network inspector 里打开窗口。想看登录过程时，先打开“Claude 启动时打开”。

## 能看到什么

| 来源 | 范围 | 方式 |
| --- | --- | --- |
| Electron | `net.fetch`、`net.request`、`session.fetch`、`net.WebSocket` | 包装 `net.request` 和 `net.WebSocket`，前三者最终都经过 `net.request` |
| Node.js | 主进程里的 `fetch`、`http`、`https`、`WebSocket` | Node 的 `diagnostics_channel` |
| 页面 | `claude.ai`、`app://localhost`、`claude-ui://bundle` 页面及其 Worker 的请求 | DevTools 协议的 `Network` 域 |

插件只旁听，不修改、延迟或拦截请求。没有使用 `session.webRequest`：它每个事件只能有一个监听器，会顶掉 Claude 自己的。

## 看不到什么

- **子进程的请求**：Claude Code 命令行、MCP 服务器、Cowork 虚拟机，以及 Claude 的工作进程。Code 页面里的模型对话由 Claude Code 子进程发出，不在记录里。
- 内置浏览器面板里打开的网站，以及 Claude 页面里嵌入的其他网站（例如登录验证码）。
- 页面的主文档请求，以及插件连上页面之前的少量资源请求。
- Node 的 `WebSocket` 只有握手，没有消息内容。
- 主进程把 `net.fetch` 的结果直接转给页面时（第三方模式很常见），Electron 那条只有大小，正文在来源为“页面”的那条里。

## 隐私

- 记录只在内存里，退出 Claude 就清空。最多 2000 条，每个正文最多保留 512 KB，正文合计 64 MB。
- 请求头、网址参数和 JSON / 表单正文里的常见凭据（`Authorization`、Cookie、各种 token、密钥和密码）在显示和导出前会隐藏。这是按名称匹配的，不能保证没有遗漏。
- 对话内容不会隐藏。分享导出的 HAR 之前请先检查。

## 已知影响

记录页面请求时，插件会占用页面的调试连接。Claude 少数功能（例如通行密钥登录的一项检查）在页面被调试时会跳过；遇到问题时，请关闭“Claude 自己的页面”。

## 许可证

[AGPL-3.0](LICENSE)
