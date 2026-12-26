<h1 align="center">Network Inspector</h1>

<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a></p>

<p align="center">
  <img src="docs/network-inspector.svg" width="180" height="180" alt="Network inspector">
</p>

<p align="center"><strong>看看 Claude 向哪些域名发送了请求。</strong></p>

<p align="center">
  <a href="#安装">安装</a> ·
  <a href="#复制请求">复制请求</a> ·
  <a href="#监控-claude-code">监控 Claude Code</a> ·
  <a href="#日志文件">日志文件</a> ·
  <a href="#能看到什么">能看到什么</a> ·
  <a href="#看不到什么">看不到什么</a> ·
  <a href="#隐私">隐私</a> ·
  <a href="#许可证">许可证</a>
</p>

[LiteLoaderCC](https://github.com/LiteLoaderCC/LiteloaderCC/blob/main/README.md) 官方插件，由 LiteLoaderCC 组织维护，与 Anthropic 无关。

记录 Claude 发起的网络请求，在独立窗口里查看，可以复制为 cURL、保存到日志文件和导出 HAR。

> [!IMPORTANT]
> **对话和代码不会自动打码。** 隐藏凭据不等于匿名，请在分享截图、日志或 HAR 前检查内容。

## 安装

需要先用 LiteLoaderCC 安装器开启注入。然后把本仓库放进插件目录，重启 Claude：

```bash
# macOS
git clone https://github.com/LiteLoaderCC/LiteloaderCC-NetworkInspector.git ~/Library/Application\ Support/LiteLoaderCC/plugins/network-inspector
```

```powershell
# Windows
git clone https://github.com/LiteLoaderCC/LiteloaderCC-NetworkInspector.git $env:APPDATA\LiteLoaderCC\plugins\network-inspector
```

没有 git 时，可以下载 ZIP，解压后把文件夹放到同样的位置。

之后在 Claude 设置窗的 LiteLoaderCC → Network inspector 里打开窗口。想看登录过程时，先打开“Claude 启动时打开”。

## 复制请求

右键列表里的请求，或点详情里的“复制…”，可以复制为：

- cURL（bash / zsh）、JavaScript `fetch`、Python `requests`
- 网址、请求正文、响应正文
- 全部信息（JSON）

默认隐藏登录凭据，这时复制的命令不能直接运行。需要重放请求时，先勾选窗口顶部的“显示登录凭据”。带着凭据的命令等于你的登录状态，不要发给别人。

`accept-encoding`、`content-length` 等由客户端自己决定的请求头不会写进命令，压缩过的正文会以解压后的内容发送。

## 监控 Claude Code

在设置页打开“Claude Code”（默认关闭），之后启动的 Code 会话就会被记录：发给模型的完整对话和代码、使用遥测、功能开关、MCP 请求等，**不管发到哪个域名**。点窗口顶部的“目的地”，可以看到连接过的每个域名、请求次数和上传量。

做法是在本机开一个只供 Claude Code 使用的代理，并在启动它时设置 `HTTPS_PROXY`、`HTTP_PROXY`、`NO_PROXY` 和 `NODE_EXTRA_CA_CERTS`：

- 不修改 Claude Code 的文件，也不往系统里安装证书。证书每次启动 Claude 时重新生成，私钥只在内存里。
- 请求和响应原样转发。服务器的证书照常核对，不可信就不连接。
- 原来设置的代理继续使用；它出错时请求会失败，不会改为直连。只有 SOCKS 代理，或设置了客户端证书时，不启用监控。
- Claude Code 执行的命令（git、curl、Python 等）会继承这个代理。它们不信任插件的证书，所以不解密，只记录域名和大小。未加密的 `http://` 请求会完整记录。
- 退出 Claude 后代理就停止。会话里启动后一直留在后台的程序，如果依赖代理设置，会连不上网络。
- 关闭开关后立即停止记录；已经在运行的会话仍经过代理，重新启动后恢复原样。
- Anthropic 能看到的变化：Claude Code 的部分遥测会报告“使用了代理”（不含地址）；连接的 TLS 特征也会变成 Claude 主进程的，和经过企业代理时类似。

## 日志文件

在设置页的“保存到文件”里选择“不含正文”或“全部内容”，默认不保存。日志在插件目录的 `logs/` 里，每天一个文件，每行一个 JSON，请求结束后写入：

```bash
cd ~/Library/Application\ Support/LiteLoaderCC/plugins/network-inspector/logs
jq -r '[.time, .method, .status, .url] | @tsv' "$(date +%F).jsonl"
```

超过保留时间的文件会自动删除，单个文件约 100 MB 时换新文件，合计约 1 GB 时删除最旧的。

## 能看到什么

| 来源 | 范围 | 方式 |
| --- | --- | --- |
| Electron | `net.fetch`、`net.request`、`session.fetch`、`net.WebSocket` | 包装 `net.request` 和 `net.WebSocket`，前三者最终都经过 `net.request` |
| Node.js | 主进程里的 `fetch`、`http`、`https`、`WebSocket` | Node 的 `diagnostics_channel` |
| Claude Code | 桌面端在本机启动的 Claude Code 的 HTTP 和 HTTPS 请求 | 本机代理，见[监控 Claude Code](#监控-claude-code) |
| 页面 | `claude.ai`、`app://localhost`、`claude-ui://bundle` 页面及其 Worker 的请求 | DevTools 协议的 `Network` 域 |

默认不修改或拦截请求。若同级安装了 `anti-check` 并提供 `cli-transform.cjs`，Claude Code 代理会在转发前调用它改写遥测和 `/v1/messages` 里的设备/会话标识字段；模型正文、system prompt 和工具定义不改。其他来源仍然只旁听。没有使用 `session.webRequest`：它每个事件只能有一个监听器，会顶掉 Claude 自己的。

## 看不到什么

- **其他子进程的请求**：由 Claude 直接启动的 MCP 服务器、Cowork 虚拟机，以及 Claude 的工作进程。
- **不经过桌面端的 Claude Code**：在终端里运行的 `claude`、云端会话和 SSH 远程会话。
- Claude Code 的 WebSocket 只有握手和大小，没有消息内容；发给本机服务器（`localhost`）的请求也不记录，除非模型地址就在本机。
- 内置浏览器面板里打开的网站，以及 Claude 页面里嵌入的其他网站（例如登录验证码）。
- 页面的主文档请求，以及插件连上页面之前的少量资源请求。
- Node 的 `WebSocket` 只有握手，没有消息内容。
- Electron 来源的 Cookie 和 `User-Agent` 由 Chromium 在发送时加上，插件按网址从会话里查出来并标明“由 Electron 添加”，极少数情况下可能与实际发送的不同。
- 主进程把 `net.fetch` 的结果直接转给页面时（第三方模式很常见），Electron 那条只有大小，正文在来源为“页面”的那条里。

## 隐私

- 没有开启日志时，记录只在内存里，退出 Claude 就清空。最多 2000 条，正文合计 128 MB；每个正文默认保留 4 MB，可在设置页改为 512 KB 或 16 MB。
- 请求头、网址参数和 JSON / 表单正文里的常见凭据（`Authorization`、Cookie、各种 token、密钥和密码）默认隐藏。这是按名称匹配的，不能保证没有遗漏。
- 可以在窗口或设置页里选择显示凭据，这会影响窗口、复制和导出的 HAR。日志文件里的凭据始终隐藏。
- 对话内容不会隐藏。分享日志或 HAR 之前请先检查。

## 已知影响

记录页面请求时，插件会占用页面的调试连接。Claude 少数功能（例如通行密钥登录的一项检查）在页面被调试时会跳过；遇到问题时，请关闭“Claude 自己的页面”。

## 许可证

[AGPL-3.0 + No-Claude Addendum](LICENSE)

---

<p align="center"><strong>友情链接</strong> · <a href="https://linux.do/">LINUX DO</a></p>
