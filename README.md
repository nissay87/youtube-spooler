<div align="center">

# 🎞️ YouTube Spooler

**Paste a link. Pick what you want. Watch it spool to disk.**

A local web app that downloads YouTube videos, MP3s, playlists and whole channels with [yt-dlp](https://github.com/yt-dlp/yt-dlp) — live progress, real speed, stop / resume, proxy and cookie support. It runs on your own computer; nothing is uploaded anywhere.

[![License: MIT](https://img.shields.io/badge/license-MIT-2ea44f.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%E2%89%A518-339933.svg?logo=node.js&logoColor=white)](https://nodejs.org)
[![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux-blue.svg)](#-download-a-ready-made-binary)
[![Powered by yt-dlp](https://img.shields.io/badge/powered%20by-yt--dlp-red.svg)](https://github.com/yt-dlp/yt-dlp)

[**Website**](https://nissay87.github.io/youtube-spooler/) · [**Download**](https://github.com/nissay87/youtube-spooler/releases) · [**Run from source**](#-run-from-source) · [**Troubleshooting**](#-common-errors-and-fixes)

</div>

---

## Contents

- [What it does](#-what-it-does)
- [Download a ready-made binary](#-download-a-ready-made-binary)
- [Antivirus warnings](#-antivirus-warnings)
- [Run from source](#-run-from-source)
- [Install yt-dlp and ffmpeg](#-install-yt-dlp-and-ffmpeg)
- [Clean up and reinstall (multiple Python versions)](#-clean-up-and-reinstall-multiple-python-versions)
- [Using the app](#-using-the-app)
- [Common errors and fixes](#-common-errors-and-fixes)
- [How the source code works](#-how-the-source-code-works)
- [HTTP and WebSocket reference](#-http-and-websocket-reference)
- [Configuration](#-configuration)
- [Security notes](#-security-notes)
- [Building binaries yourself](#-building-binaries-yourself)
- [Publishing the website](#-publishing-the-website)
- [Legal](#-legal)

---

## ✨ What it does

| Area | Details |
|---|---|
| **Any YouTube link** | A single video, a playlist, or a whole channel. The app works out which it is. |
| **Video quality you choose** | For a single video it lists the resolutions YouTube actually offers (not a fixed menu). For playlists and channels you pick a quality cap. |
| **MP3 audio** | Maximum (VBR), 320, 192 or 128 kbps, converted with ffmpeg. |
| **Pick exactly what to download** | Playlists and channels show **every** video in a checklist (no 50-video cap), with select all / none and a live count. |
| **Live progress** | Percentage, speed, ETA and size per file, plus an indeterminate "converting / merging" bar for the ffmpeg step. |
| **Stop, Resume, Cancel, Retry** | **Stop** pauses and keeps the partial file; **Resume** continues it. **Cancel** deletes the partial file; **Retry** starts clean. |
| **Skip what you already have** | A per-folder download archive skips finished videos but still retries ones that failed. |
| **Organised folders** | `Channel/Playlist/Title.ext` for collections, `Channel/Title.ext` for single videos. |
| **Your download folder** | Type any path; it is created if missing. **Open in File Explorer** opens the real native file manager. |
| **Proxy** | HTTP/HTTPS, SOCKS4 (with ID) and SOCKS5 (user + password), with an option to skip SSL verification for self-signed proxies. |
| **Cookies** | Get past "Sign in to confirm you're not a bot" and age checks with cookies from Chrome, Firefox or Edge, or from a `cookies.txt` / **JSON** export. |
| **Tool doctor** | Status pills for yt-dlp and ffmpeg with the real error, a **Scan** that actually runs each copy it finds, manual path override, and one-click **Update** buttons with a live log. |
| **Native Browse (Windows)** | **Browse…** opens a real Windows file dialog and fills in the exact path. |
| **Private** | Binds to `127.0.0.1` by default. No accounts, no telemetry, no cloud. |

---

## 📦 Download a ready-made binary

No Node.js needed. Grab the file for your system from the [**Releases**](https://github.com/nissay87/youtube-spooler/releases) page:

| System | File |
|---|---|
| Windows 64-bit | `youtube-spooler-win-x64.exe` |
| macOS Apple Silicon | `youtube-spooler-macos-arm64` |
| macOS Intel | `youtube-spooler-macos-x64` |
| Linux 64-bit | `youtube-spooler-linux-x64` |

Run it, then open **http://localhost:4700**. Downloads go to a `downloads` folder next to the program unless you choose another.

You still need **yt-dlp** and **ffmpeg** installed ([how](#-install-yt-dlp-and-ffmpeg)). The binary only bundles the app itself.

- **Windows:** SmartScreen may say "unknown publisher" for an unsigned program. Click **More info → Run anyway**. If an antivirus flags the file, see [Antivirus warnings](#-antivirus-warnings).
- **macOS:** if it won't open, run `xattr -d com.apple.quarantine ./youtube-spooler-macos-arm64` once, then `chmod +x` it.
- **Linux:** `chmod +x ./youtube-spooler-linux-x64 && ./youtube-spooler-linux-x64`

---

## 🛡️ Antivirus warnings

The binaries are **unsigned**, and each one is a copy of the Node.js runtime with the app's code attached (that is how [`pkg`](https://github.com/yao-pkg/pkg) works). Heuristic scanners sometimes dislike that shape, so you may see a warning even though nothing is wrong.

For example, the Windows build scanned on VirusTotal at **1 of 69** engines. The only detection was Antiy-AVL, with a generic label (`Exploit/Win32.CVE-2020-0796`) that names a Windows network bug the app never touches. Microsoft, Kaspersky, ESET, Bitdefender and the rest reported it clean. The file shows up as `node.exe` because it contains the Node runtime.

**Check that your download is the file that was scanned.** Compare its SHA-256 with the hash on the release page.

```powershell
# Windows (PowerShell or cmd)
certutil -hashfile youtube-spooler-win-x64.exe SHA256
```

```bash
# macOS / Linux
shasum -a 256 youtube-spooler-macos-arm64
sha256sum youtube-spooler-linux-x64
```

**Don't want to trust a binary at all?** Run it from source. The whole app is a few readable files:

```bash
git clone https://github.com/nissay87/youtube-spooler.git
cd youtube-spooler
npm install
npm start
```

**Where the binaries come from.** Every release file is built by the public GitHub Actions workflow [`release.yml`](.github/workflows/release.yml) straight from the tagged source. The build log of each run is public on the [Actions](https://github.com/nissay87/youtube-spooler/actions) tab.

**If your antivirus quarantines it,** restore the file, then report it as a false positive to the vendor. Most fix a flag like this within days. Code signing would stop most of these warnings, but it needs a paid certificate.

---

## 🚀 Run from source

You need [Node.js 18 or newer](https://nodejs.org) plus yt-dlp and ffmpeg.

```bash
git clone https://github.com/nissay87/youtube-spooler.git
cd youtube-spooler
npm install
npm start
```

Then open **http://localhost:4700**. The two status pills at the top should both say **found**.

Use another port with `PORT`:

```bash
# macOS / Linux
PORT=4800 npm start

# Windows (cmd)
set PORT=4800 && npm start

# Windows (PowerShell)
$env:PORT=4800; npm start
```

---

## 🧰 Install yt-dlp and ffmpeg

Spooler is a friendly front end. The actual work is done by two programs it finds on your `PATH`.

> **Recommendation:** install them with a package manager (Scoop or WinGet on Windows, Homebrew on macOS). That avoids the "which Python installed which yt-dlp" trap described [below](#-clean-up-and-reinstall-multiple-python-versions).

### Windows — Scoop

```powershell
# one-time: install Scoop itself (https://scoop.sh)
Set-ExecutionPolicy RemoteSigned -Scope CurrentUser
irm get.scoop.sh | iex

scoop install yt-dlp ffmpeg
scoop update yt-dlp ffmpeg      # later, to upgrade
```

### Windows — WinGet

```powershell
winget install yt-dlp.yt-dlp
winget install Gyan.FFmpeg
winget upgrade yt-dlp.yt-dlp
winget upgrade Gyan.FFmpeg
```

### macOS — Homebrew

```bash
brew install yt-dlp ffmpeg
brew upgrade yt-dlp ffmpeg
```

### Linux

```bash
# ffmpeg
sudo apt install ffmpeg            # Debian / Ubuntu
sudo dnf install ffmpeg            # Fedora (enable RPM Fusion first)

# yt-dlp: the standalone binary is the most up to date
sudo curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp \
  -o /usr/local/bin/yt-dlp
sudo chmod a+rx /usr/local/bin/yt-dlp
yt-dlp -U                          # self-update later
```

### Make the app pass its own test

Open a **new** terminal, then check both tools. Note that ffmpeg uses a **single** dash:

```bash
yt-dlp --version
ffmpeg -version
```

Then **fully close your terminal application and reopen it** before running `npm start`. A running program never sees a changed `PATH`, and opening a new *tab* inside the same terminal app does not refresh it either (this catches MobaXterm and Windows Terminal users often). When it works, both pills read **found**.

If a pill says **missing**, the line under it shows the real reason. Use **Scan** to search for copies, or paste the full path to the program (or its folder) into the override box.

Typical paths:

| Installed with | ffmpeg | yt-dlp |
|---|---|---|
| Scoop | `C:\Users\<you>\scoop\apps\ffmpeg\current\bin\ffmpeg.exe` | `C:\Users\<you>\scoop\shims\yt-dlp.exe` |
| WinGet | `C:\Users\<you>\AppData\Local\Microsoft\WinGet\Links\ffmpeg.exe` | `C:\Users\<you>\AppData\Local\Microsoft\WinGet\Links\yt-dlp.exe` |
| Homebrew | `/opt/homebrew/bin/ffmpeg` | `/opt/homebrew/bin/yt-dlp` |

---

## 🧹 Clean up and reinstall (multiple Python versions)

This is the number one source of "it's installed but the app uses an old one" trouble.

**The problem.** If yt-dlp was installed with `pip`, every Python on your machine can hold its **own separate copy**. Whichever Python's `Scripts` folder comes **first on PATH** is the one that runs when you type `yt-dlp`, and it may be an old one. Python 3.10 cannot go beyond an older yt-dlp release and prints a deprecation warning.

**1. See what you have**

```bat
py -0p
where yt-dlp
yt-dlp --version
```

`where yt-dlp` lists every copy on PATH; the **first** line wins.

**2. Remove every pip copy** (errors for versions you don't have are fine)

```bat
for %v in (3.8 3.9 3.10 3.11 3.12 3.13 3.14 3.15) do py -%v -m pip uninstall -y yt-dlp
```

In a `.bat` file, double the percent signs (`%%v`). Or remove them one at a time:

```bat
py -3.10 -m pip uninstall -y yt-dlp
py -3.11 -m pip uninstall -y yt-dlp
```

**3. Remove old package-manager copies too**

```powershell
scoop uninstall yt-dlp ffmpeg
winget uninstall yt-dlp.yt-dlp
winget uninstall Gyan.FFmpeg
```

**4. Install one clean copy**

```powershell
scoop install yt-dlp ffmpeg
# or
winget install yt-dlp.yt-dlp
winget install Gyan.FFmpeg
```

**5. Prove it**, in a brand-new terminal:

```bat
where yt-dlp
yt-dlp --version
ffmpeg -version
```

Each `where` should show one path. Then close the terminal app, reopen it, run `npm start`, and click **Recheck**.

**Prefer to keep pip?** Use Python **3.11 or newer** and upgrade every interpreter that has it:

```bat
py -3.11 -m pip install --upgrade yt-dlp
py -3.12 -m pip install --upgrade yt-dlp
```

The app's **Update yt-dlp** button does exactly this sweep for you (it asks `py -0p` which versions exist and upgrades each one that already has yt-dlp), with a live log.

---

## 🖱️ Using the app

1. **Paste a URL** (video, playlist or channel) and press **Fetch**.
2. For a playlist or channel, **tick the videos** you want.
3. Choose **Video** or **MP3**, then a quality.
4. Press **Start download**. Nothing starts until you do.
5. Watch the queue. Use **Stop / Resume** or **Cancel / Retry** on any row.
6. When a row finishes, **Open in File Explorer** or **View in browser**.

Your proxy, cookie, tool-path and folder settings are remembered in your browser's local storage.

---

## 🩺 Common errors and fixes

<details>
<summary><b>"yt-dlp: missing" or "ffmpeg: missing" but it is installed</b></summary>

The server reads `PATH` once, when it starts. After installing a tool, **fully close your terminal application** (not just a tab), reopen it, and run `npm start` again. Or paste the full path in the override box, or use **Scan**. The line under the pill shows the real reason.

Tip: ffmpeg answers to `-version` (one dash). `--version` is not valid for ffmpeg.
</details>

<details>
<summary><b>"Sign in to confirm you're not a bot"</b></summary>

YouTube wants proof of a real signed-in browser. Open **YouTube sign-in (cookies)** and choose **Use cookies from a browser** (close that browser first) or **Use a cookies file** and point at a `.txt` or `.json` export. Click **Check file** to verify it. Then click **Update yt-dlp**, because an old build may not know the current check. A row shows "Using cookies…" when they were actually sent.
</details>

<details>
<summary><b>"Sign in to confirm your age"</b></summary>

Age-restricted videos need cookies from a Google account that is verified as an adult and can play that video while logged in. Export fresh cookies from a private window: log in, open `youtube.com/robots.txt`, export, close the window. Cookies exported from a long-open session go stale.
</details>

<details>
<summary><b>"Read timed out" talking to <code>googlevideo.com</code></b></summary>

The video bytes come from Google's CDN, separate from youtube.com, and some networks throttle or block it. Retries can't fix that. Use a working proxy or VPN (the **Proxy** panel applies to downloads too).
</details>

<details>
<summary><b>"Support for Python version 3.10 has been deprecated"</b></summary>

You are running a pip-installed yt-dlp that belongs to Python 3.10. See [Clean up and reinstall](#-clean-up-and-reinstall-multiple-python-versions), or install with Scoop/WinGet.
</details>

<details>
<summary><b>"You installed yt-dlp with pip… use that to update"</b></summary>

yt-dlp's own updater refuses to run for pip installs. The **Update yt-dlp** button falls back to a pip upgrade for you. Package-manager installs update with `scoop update yt-dlp` / `winget upgrade yt-dlp.yt-dlp`.
</details>

<details>
<summary><b>"CERTIFICATE_VERIFY_FAILED … self signed certificate in certificate chain"</b></summary>

Your proxy or VPN inspects HTTPS with its own certificate. In the **Proxy** panel tick **Skip SSL certificate verification**.
</details>

<details>
<summary><b>"Cannot GET /"</b></summary>

The `public/` folder is missing or its files were moved. `index.html`, `app.js` and `styles.css` must sit inside `public/` next to `server.mjs`. The startup log prints the folder being served.
</details>

<details>
<summary><b>"EADDRINUSE: address already in use :::4700"</b></summary>

Something is already on that port, often an older copy of this app. Close it, or start on another port with `PORT=4800 npm start`.
</details>

<details>
<summary><b>"Could not write header for output file (incorrect codec parameters)"</b></summary>

Some video + audio pairs (for example VP9 + Opus) cannot be muxed into `.mp4` without re-encoding. Spooler prefers mp4-friendly streams and otherwise falls back to `.mkv`, so you may legitimately get an `.mkv`.
</details>

<details>
<summary><b>Browse… doesn't fill in the path</b></summary>

On Windows it opens a real file dialog. On macOS/Linux there is no native dialog yet; paste the path. (A plain web page can never read the real path of a file chosen in a browser dialog. That is a browser security rule.)
</details>

<details>
<summary><b>macOS: "cannot be opened because the developer cannot be verified"</b></summary>

`xattr -d com.apple.quarantine ./youtube-spooler-macos-arm64`, then run it again. Or right-click → Open once.
</details>

<details>
<summary><b>Windows: antivirus or VirusTotal flags <code>youtube-spooler.exe</code></b></summary>

Almost always a false positive on the bundled Node.js runtime. Check the file's SHA-256 against the release page, or run from source with `npm install` then `npm start`. Details in [Antivirus warnings](#-antivirus-warnings).
</details>

<details>
<summary><b>A download errors but others work</b></summary>

Failed items are never added to the archive, so pressing **Retry** or starting the same selection again retries only what's missing.
</details>

---

## 🔧 How the source code works

```
youtube-spooler/
├── server.mjs            # the whole backend: Express + WebSocket + yt-dlp runner
├── public/
│   ├── index.html        # page structure
│   ├── app.js            # all browser logic (no framework, no build step)
│   └── styles.css        # the design system
├── docs/
│   └── index.html        # the project website (GitHub Pages)
├── .github/workflows/
│   ├── check.yml         # syntax check on every push
│   ├── release.yml       # builds Windows / macOS / Linux binaries on tags
│   └── pages.yml         # deploys docs/ as the website
├── package.json          # deps, scripts, pkg (binary) config
└── LICENSE               # MIT
```

The stack is deliberately small: **Express** for HTTP, **ws** for live updates, **uuid** for job ids. There is no database and no front-end build. yt-dlp does the downloading and ffmpeg does the muxing and MP3 conversion.

### Request flow

```
Browser ──POST /api/resolve──▶ server ──spawn──▶ yt-dlp -J            (list / formats)
Browser ──POST /api/download─▶ server ──spawn──▶ yt-dlp (+ ffmpeg)    (returns {jobId})
Browser ──WS subscribe(jobId)▶ server ◀── parses yt-dlp stdout lines
Browser ◀── progress / file / status / done / error ── broadcast(jobId, …)
```

### `server.mjs`, section by section

| Section | What it does |
|---|---|
| **Setup** | Express, JSON body, static `public/`. `APP_HOME` is the project folder, or the folder next to the `.exe` when packaged. Default downloads live in `APP_HOME/downloads`. |
| **Folder safety** | `allowedRoots` + `isUnderAllowedRoot()`: only the default folder and folders you have actually used can be listed or served. `resolveDownloadDir()` creates the folder on demand. |
| **`/browse`, `/file`** | A small dark-themed directory listing and a file download route (`express.static` can't list folders). Both are gated by the allowlist. |
| **`/api/open-folder`** | Spawns `explorer` / `open` / `xdg-open` detached, so the real file manager opens. |
| **Tool checks** | `checkBinary()` runs the tool with its version flag (`--version` for yt-dlp, `-version` for ffmpeg) and returns `{ok, error}`. `resolveBinaryPath()` accepts a file or a folder. `findBinaryCandidates()` scans `PATH`, extra folders, and Scoop / WinGet locations; `/api/find-binary` then *runs* each candidate. |
| **Updaters** | `streamCmd()` runs a command and broadcasts each output chunk. `/api/update-ytdlp` tries `yt-dlp -U`, and on a pip install sweeps every Python from `py -0p`. `/api/update-ffmpeg` tries Scoop, then WinGet (or brew / apt) and treats "no update available" as success. |
| **Cookies** | `buildCookieArgs()` produces `--cookies-from-browser` or `--cookies`. `cookiesJsonToNetscapeFile()` converts JSON exports (Puppeteer, Cookie-Editor) to the Netscape format yt-dlp needs, cached by path + mtime. `/api/browser-profiles` lists real Chrome / Edge / Firefox profiles. `/api/check-cookies-file` validates a file. |
| **Proxy** | `buildProxyArgs()` builds `http://`, `socks4://id@` or `socks5://user:pass@` URLs, plus `--no-check-certificate`. |
| **`/api/pick-file`** | Windows only: PowerShell + WinForms `OpenFileDialog` shown from a hidden topmost owner form. |
| **`/api/resolve`** | `runJson()` runs `yt-dlp -J`. A flat-playlist probe first (full list, no cap); if it isn't a collection, a single-video probe returns the real, de-duplicated format list. |
| **WebSocket** | `wss` at `/ws`. A client sends `{type:"subscribe", jobId}`; `broadcast()` fans messages out to that job's subscribers. |
| **`parseLine()`** | Regexes over yt-dlp's `--newline` output: progress / speed / ETA, playlist `item N of M`, `Destination:` paths, merge and "already downloaded" lines. |
| **`/api/download`** | Builds the output template, archive file, format selector, `--playlist-items`, retries, then spawns yt-dlp and streams parsed events. Tracks `runningChildren`, `stoppedJobs` and `jobMeta`. |
| **`/api/stop`** | `taskkill /T /F` on Windows or `SIGTERM` elsewhere. `mode:"pause"` keeps the partial file; `mode:"cancel"` calls `cleanupPartial()` to delete it. |

Key yt-dlp choices:

- `--download-archive <folder>/.archive-<mode>.txt` gives skip-if-done while failed items stay retryable (they are never recorded).
- `--continue` makes Stop → Resume work.
- Output template: `%(channel,uploader|NA)s/%(playlist_title,title)s/%(title)s.%(ext)s`.
- No forced `--merge-output-format mp4`, to avoid VP9 + Opus muxing failures; mp4/m4a streams are preferred with an `.mkv` fallback.
- MP3: `-x --audio-format mp3 --audio-quality 0 | 320K | 192K | 128K`.
- `--retries 20 --fragment-retries 20 --socket-timeout 30` for flaky routes.

### `public/app.js`, section by section

| Section | What it does |
|---|---|
| **`browseForFile()`** | Asks the server for a native file dialog, with a graceful fallback hint. |
| **Proxy / cookies panels** | Load and save settings in `localStorage`; `getProxyConfig()` / `getCookieConfig()` read live values at request time. |
| **`setupBinaryOverride()`** | One routine used for both yt-dlp and ffmpeg: path box, Browse, Scan, and the ✓ / ✗ candidate chips. |
| **`checkHealth()`** | Calls `/api/health`, colours the pills, shows the real error. |
| **Updates** | `runStreamedUpdate()` POSTs, subscribes to the returned job id, and appends log chunks. |
| **WebSocket handler** | Routes messages by `jobId` to update logs or queue rows (`progress`, `file`, `status`, `done`, `stopped`, `cancelled`, `error`). |
| **`renderResult()`** | Builds the result panel: checklist, Video / MP3 toggle, quality grid, **Start download**. |
| **`addQueueRow()`** | One queue row with meter, stats, Stop / Cancel / Resume / Retry. |

---

## 📡 HTTP and WebSocket reference

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | yt-dlp / ffmpeg status, real errors, the `PATH` the server sees |
| `GET` | `/api/find-binary?name=` | Scan and verify copies of `ffmpeg` or `yt-dlp` |
| `POST` | `/api/update-ytdlp` | Update yt-dlp; returns `{jobId}`, streams a log |
| `POST` | `/api/update-ffmpeg` | Update ffmpeg; returns `{jobId}`, streams a log |
| `POST` | `/api/resolve` | Inspect a URL: video + formats, or collection + entries |
| `POST` | `/api/download` | Start a download; returns `{jobId, baseDir}` |
| `POST` | `/api/stop` | `{jobId, mode:"pause"\|"cancel"}` |
| `GET` | `/api/config` | Default download folder |
| `POST` | `/api/open-folder` | Open a folder in the OS file manager |
| `POST` | `/api/pick-file` | Native file dialog (Windows) |
| `GET` | `/api/browser-profiles?browser=` | Chrome / Edge / Firefox profiles |
| `GET` | `/api/check-cookies-file?path=` | Validate a cookies `.txt` / `.json` |
| `GET` | `/browse?path=` | Directory listing (allowlisted folders only) |
| `GET` | `/file?path=` | Download a file (allowlisted folders only) |

**WebSocket** `ws://localhost:4700/ws`: send `{"type":"subscribe","jobId":"…"}`. Messages received:

| `type` | Fields |
|---|---|
| `progress` | `percent`, `totalSize`, `speed`, `eta` |
| `playlist-item` | `index`, `total` |
| `file` | `filename`, `fullPath` |
| `status` | `status`, `busy?` |
| `done` | `dir` |
| `stopped` / `cancelled` | none |
| `error` | `message` |
| `update-log` / `update-done` | `text` / `ok` |

---

## ⚙️ Configuration

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `4700` | Port to listen on |
| `HOST` | `127.0.0.1` | Interface to bind. Leave it unless you know why. |

---

## 🔒 Security notes

- The server can open folders, show file dialogs and run package updates **on the computer it runs on**. That's why it listens on `127.0.0.1` only. Don't expose it to a network or the internet.
- File browsing and downloads are limited to an allowlist of folders you have used.
- Cookie files contain your logged-in session. Keep them private, don't commit them (they are not in this repo), and delete exports you no longer need.

---

## 🏗️ Building binaries yourself

Releases are built by GitHub Actions when you push a version tag:

```bash
git tag v1.2.0
git push origin v1.2.0
```

To build locally with [`@yao-pkg/pkg`](https://github.com/yao-pkg/pkg):

```bash
npm install
npx pkg . --targets node22-win-x64 --out-path dist       # Windows
npx pkg . --targets node22-linux-x64 --out-path dist     # Linux
```

macOS binaries must be built **on a Mac** (or by the CI workflow): unsigned macOS executables are killed on launch, and pkg signs them ad hoc only there.

---

## 🌐 Publishing the website

The site in `docs/` deploys through GitHub Actions. One-time setup: **Settings → Pages → Build and deployment → Source: GitHub Actions**. After that, every push that touches `docs/` redeploys it to `https://nissay87.github.io/youtube-spooler/`.

---

## ⚖️ Legal

Released under the [MIT License](LICENSE).

Spooler is a front end for [yt-dlp](https://github.com/yt-dlp/yt-dlp) and [ffmpeg](https://ffmpeg.org), which have their own licences. Only download content you own, that is licensed for it, or that you otherwise have the right to save, and respect YouTube's Terms of Service and the laws where you live. This project is not affiliated with YouTube or Google.
