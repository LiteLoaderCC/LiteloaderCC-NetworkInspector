<h1 align="center">Network Inspector</h1>

<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong></p>

<p align="center">
  <img src="docs/network-inspector.svg" width="180" height="180" alt="Network inspector">
</p>

<p align="center"><strong>See which destinations Claude contacts and how much data it sends.</strong></p>

<p align="center">
  <a href="#installation">Installation</a> ·
  <a href="#request-details">Request details</a> ·
  <a href="#claude-code">Claude Code</a> ·
  <a href="#file-logging">File logging</a> ·
  <a href="#coverage">Coverage</a> ·
  <a href="#limitations">Limitations</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#license">License</a>
</p>

A plugin maintained by the [LiteLoaderCC](https://github.com/LiteLoaderCC/LiteloaderCC) project, independent of Anthropic. It displays network activity in a separate window and supports local logs and HAR exports.

> [!IMPORTANT]
> **Conversation text and code are not redacted.** Review the contents of screenshots, logs, and exports before sharing them. Hiding credentials does not make a capture anonymous.

## Installation

Start with a working installation of [LiteLoaderCC](https://github.com/LiteLoaderCC/LiteloaderCC). Download the [plugin source ZIP](https://github.com/LiteLoaderCC/LiteloaderCC-NetworkInspector/archive/refs/heads/main.zip) and extract it. Place the folder containing `plugin.json` directly under your plugin directory, as `network-inspector`.

| Platform | Default plugin directory |
| --- | --- |
| Windows | `%APPDATA%\LiteLoaderCC\plugins\` |
| macOS | `~/Library/Application Support/LiteLoaderCC/plugins/` |

Quit and reopen Claude Desktop. In **Settings → LiteLoaderCC → Network inspector**, find **Recorded requests** and choose **Open**.

## Request details

Select a request to inspect its method, URL, status, timing, and available bodies. The copy menu offers URLs, bodies, JSON, and code formats such as cURL, JavaScript `fetch`, and Python `requests`.

Credentials are hidden by default. Copies may omit headers managed by the client, including `accept-encoding` and `content-length`. Compressed content is displayed after decompression. A truncated body cannot be copied as a command.

## Claude Code

Recording for Claude Code sessions started by Desktop is **off by default**. When enabled, it can include complete conversations, source code, telemetry, feature checks, and MCP traffic across domains. The destinations view summarizes request counts and uploaded bytes by host.

- The optional local proxy is scoped to Claude Code. It does not change Claude Code files or install a system certificate. Upstream certificate checks remain enabled.
- The proxy honors an existing upstream proxy. If that proxy fails, the connection fails rather than falling back to a direct connection. SOCKS-only setups and client certificates are not supported.
- Child processes can inherit proxy settings. Their encrypted traffic generally yields destination and size information only; plaintext HTTP may contain full content.
- Turning recording off stops collection immediately. Restart existing sessions to restore their original network settings. Background processes relying on the local proxy may lose connectivity when Claude exits.
- Proxy use can affect connection characteristics and may be visible in telemetry.

## File logging

**Save to files** is off by default. If you enable it, choose whether to include bodies. The plugin writes one JSON object per completed request to daily files under `logs/` in the plugin directory.

Logs rotate at about 100 MB per file. Files past the retention period are removed automatically. The oldest logs are also removed as the total approaches 1 GB.

## Coverage

| Source | What the inspector can show |
| --- | --- |
| Electron | Main-process networking, including Electron fetch, requests, and WebSocket connections. |
| Node.js | Main-process fetch, HTTP, HTTPS, and WebSocket handshakes. |
| Claude pages | Requests from Claude's own pages and their workers. |
| Claude Code | Optional HTTP and HTTPS activity from locally launched Desktop sessions. |

The inspector normally observes requests without changing them. Other installed plugins can affect what is forwarded, so a displayed value is not proof of what arrived at a server.

## Limitations

- The inspector does not cover arbitrary subprocesses, separate MCP servers, the Cowork VM, standalone terminal sessions, cloud sessions, or remote SSH sessions.
- It excludes sites in the built-in browser and third-party frames. Page-level captures can miss the initial document and requests made before the inspector connected.
- Node.js WebSockets expose handshake information only. Claude Code WebSocket records contain the handshake and sizes, not message bodies. Localhost requests are generally excluded unless the model endpoint is local.
- Chromium may add headers after a request was recorded. Entries marked as added by Electron are estimates. When the main process passes a response to a page, the body may appear only on the page entry.

## Privacy

With file logging off, the inspector keeps up to 2,000 entries in memory and clears them on exit. It retains up to 128 MB of bodies in total. The default per-body limit is 4 MB; alternatives are 512 KB and 16 MB.

The default filter masks common credential names in headers, query parameters, and JSON or form data. This is name-based and may miss sensitive values. The display setting also affects copies and HAR exports. File logging always applies credential masking, **not conversation redaction**.

### Known impact

Recording Claude's own pages uses their debugging connection. If a feature such as passkey sign-in behaves unexpectedly, turn off recording of Claude's pages and try again.

## License

[AGPL-3.0 + No-Claude Addendum](LICENSE)

---

<p align="center"><strong>Community links</strong> · <a href="https://linux.do/">LINUX DO</a></p>
