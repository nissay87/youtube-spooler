import express from "express";
import path from "path";
import fs from "fs";
import os from "os";
import { spawn } from "child_process";
import { WebSocketServer } from "ws";
import { v4 as uuid } from "uuid";
import http from "http";
import { fileURLToPath } from "url";
import crypto from "crypto";

const THIS_FILE = fileURLToPath(import.meta.url);
const HERE = path.dirname(THIS_FILE);

const app = express();
app.use(express.json());
app.use(express.static(path.join(HERE, "public")));

// When packaged as a standalone binary (pkg), HERE is a read-only virtual
// snapshot, so downloads go next to the executable instead. From source, they
// stay in ./downloads inside the project.
const APP_HOME = process.pkg ? path.dirname(process.execPath) : HERE;
const DOWNLOAD_DIR = path.join(APP_HOME, "downloads");
if (!fs.existsSync(DOWNLOAD_DIR)) fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });

// Folders this server is allowed to list/serve from: the built-in default,
// plus any custom download folder the user has actually used. Keeping an
// allowlist (instead of serving any path a URL asks for) means a stray query
// string can't be used to browse the rest of the machine's filesystem.
const allowedRoots = new Set([path.resolve(DOWNLOAD_DIR)]);

function resolveDownloadDir(requested) {
  const custom = (requested || "").trim();
  if (!custom) return DOWNLOAD_DIR;
  const abs = path.resolve(custom);
  fs.mkdirSync(abs, { recursive: true }); // throws (caught by caller) if the path is unusable
  allowedRoots.add(abs);
  return abs;
}

function isUnderAllowedRoot(p) {
  const resolved = path.resolve(p);
  for (const root of allowedRoots) {
    const rel = path.relative(root, resolved);
    if (rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel))) return true;
  }
  return false;
}

function bytesToSize(bytes) {
  if (!bytes && bytes !== 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(1)}${units[i]}`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// A simple, dark-themed directory listing — plain express.static doesn't
// render a folder index at all (that's the "Cannot GET" you'd otherwise see
// when opening a finished download's folder).
app.get("/browse", (req, res) => {
  const target = (req.query.path || "").trim();
  if (!target) return res.status(400).send("Missing path");
  const abs = path.resolve(target);
  if (!isUnderAllowedRoot(abs)) return res.status(403).send("That folder isn't one this app has downloaded into.");

  let stat;
  try {
    stat = fs.statSync(abs);
  } catch (e) {
    return res.status(404).send("That folder doesn't exist yet — it's created once a download for it actually starts.");
  }
  if (!stat.isDirectory()) return res.status(400).send("Not a folder.");

  let entries;
  try {
    entries = fs.readdirSync(abs, { withFileTypes: true });
  } catch (e) {
    return res.status(500).send("Couldn't read that folder: " + e.message);
  }
  entries.sort((a, b) => (a.isDirectory() === b.isDirectory() ? a.name.localeCompare(b.name) : a.isDirectory() ? -1 : 1));

  const parent = path.dirname(abs);
  const parentLink =
    parent !== abs && isUnderAllowedRoot(parent)
      ? `<a href="/browse?path=${encodeURIComponent(parent)}">.. (up)</a><br/>`
      : "";

  const rows = entries
    .filter((e) => !e.name.startsWith(".archive-"))
    .map((e) => {
      const full = path.join(abs, e.name);
      if (e.isDirectory()) {
        return `<a href="/browse?path=${encodeURIComponent(full)}">${escapeHtml(e.name)}/</a>`;
      }
      let size = "";
      try {
        size = ` <span class="dim">(${bytesToSize(fs.statSync(full).size)})</span>`;
      } catch (_) {}
      return `<a href="/file?path=${encodeURIComponent(full)}">${escapeHtml(e.name)}</a>${size}`;
    })
    .join("<br/>\n");

  res.type("html").send(`<!doctype html>
<html><head><meta charset="utf-8"><title>${escapeHtml(path.basename(abs) || abs)}</title>
<style>
  body { background:#17181b; color:#e9e6df; font-family: ui-monospace, "IBM Plex Mono", monospace; padding: 24px; line-height: 2; }
  a { color:#baff5e; text-decoration:none; }
  a:hover { text-decoration:underline; }
  h1 { font-size: 0.85rem; color:#97968f; font-weight: normal; word-break: break-all; margin-bottom: 20px; }
  .dim { color:#97968f; }
</style></head>
<body>
<h1>${escapeHtml(abs)}</h1>
${parentLink}
${rows || '<span class="dim">(empty)</span>'}
</body></html>`);
});

app.get("/file", (req, res) => {
  const target = (req.query.path || "").trim();
  if (!target) return res.status(400).send("Missing path");
  const abs = path.resolve(target);
  if (!isUnderAllowedRoot(abs)) return res.status(403).send("Not allowed.");
  res.download(abs, (err) => {
    if (err && !res.headersSent) res.status(404).send("File not found.");
  });
});

app.get("/api/config", (req, res) => {
  res.json({ defaultDownloadDir: path.resolve(DOWNLOAD_DIR) });
});

// Opens a folder in the real native file manager (Explorer / Finder / the
// desktop's file manager). Only meaningful because this server and the
// browser viewing it are expected to be on the same machine (it's a local
// tool) — restricted to folders this app has actually downloaded into.
app.post("/api/open-folder", (req, res) => {
  const target = (req.body?.path || "").trim();
  if (!target) return res.status(400).json({ error: "Missing path" });
  const abs = path.resolve(target);
  if (!isUnderAllowedRoot(abs)) {
    return res.status(403).json({ error: "That folder isn't one this app has downloaded into." });
  }
  if (!fs.existsSync(abs)) {
    return res.status(404).json({ error: "That folder doesn't exist yet." });
  }

  let opener;
  let args;
  if (process.platform === "win32") {
    opener = "explorer";
    args = [abs];
  } else if (process.platform === "darwin") {
    opener = "open";
    args = [abs];
  } else {
    opener = "xdg-open";
    args = [abs];
  }

  try {
    const child = spawn(opener, args, { detached: true, stdio: "ignore" });
    child.unref();
    // explorer.exe in particular can report a non-zero exit even on total
    // success, so we don't treat that as failure — firing the command is
    // the best signal we have.
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: `Couldn't open a file manager: ${e.message}` });
  }
});

// ---- binary checks (yt-dlp / ffmpeg), with an optional manual ffmpeg path -

// Returns { ok, error } instead of a plain boolean, so a failure can say
// *why* — "ENOENT" (path doesn't exist / isn't runnable), "EACCES"
// (permissions), a non-zero exit with its stderr, etc. — rather than just
// "missing", which was otherwise indistinguishable from a dozen different
// real causes.
// ffmpeg does NOT use GNU-style "--version" — its own flag is single-dash
// "-version". Passing "--version" makes a perfectly working ffmpeg exit
// non-zero with "Unrecognized option '-version'", which is exactly the
// false "missing" result this was causing. yt-dlp (Python/argparse) does
// use "--version". Default to the yt-dlp style and let ffmpeg override it.
function checkBinary(bin, versionFlag = "--version") {
  return new Promise((resolve) => {
    let p;
    try {
      p = spawn(bin, [versionFlag]);
    } catch (e) {
      return resolve({ ok: false, error: e.message });
    }
    let stderr = "";
    p.stderr?.on("data", (d) => {
      stderr = (stderr + d.toString()).slice(-500);
    });
    p.on("error", (e) => resolve({ ok: false, error: e.message }));
    p.on("exit", (code) => {
      if (code === 0) resolve({ ok: true, error: null });
      else resolve({ ok: false, error: stderr.trim() || `exited with code ${code}` });
    });
  });
}

// A path the user gives us (typed or from a file picker) might be the binary
// itself, or the folder containing it (e.g. a Scoop/winget install dir).
// Resolve a folder down to the actual executable before testing/using it.
function resolveBinaryPath(given, names) {
  const p = (given || "").trim();
  if (!p) return "";
  try {
    const stat = fs.statSync(p);
    if (stat.isDirectory()) {
      for (const name of names) {
        const full = path.join(p, name);
        if (fs.existsSync(full)) return full;
      }
      return p; // nothing matched; let the caller's check fail informatively
    }
  } catch (_) {
    // doesn't exist yet / not stat-able — fall through and let checkBinary report it missing
  }
  return p;
}

function resolveFfmpeg(given) {
  return resolveBinaryPath(given, ["ffmpeg.exe", "ffmpeg"]);
}
function resolveYtdlp(given) {
  return resolveBinaryPath(given, ["yt-dlp.exe", "yt-dlp"]);
}

// Looks for an executable by walking a folder tree up to a depth limit —
// used to search install trees like WinGet's packages folder, where the
// exe can be nested a few levels under a versioned package folder.
function findExeDeep(rootDir, exeName, maxDepth) {
  const results = [];
  function walk(dir, depth) {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (_) {
      return;
    }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        walk(full, depth + 1);
      } else if (e.isFile() && e.name.toLowerCase() === exeName.toLowerCase()) {
        results.push(full);
      }
    }
  }
  walk(rootDir, 0);
  return results;
}

// Finds every copy of a binary this server can locate: every folder on
// PATH, any folders the user listed manually, and (on Windows) the usual
// Scoop/WinGet install locations — so "found it, but the app still says
// missing" has a self-service fix instead of only a manual path.
function findBinaryCandidates(name, extraDirs) {
  const exeNames = process.platform === "win32" ? [`${name}.exe`, name] : [name];
  const found = new Set();

  const pathDirs = (process.env.PATH || process.env.Path || "").split(path.delimiter).filter(Boolean);
  for (const dir of pathDirs) {
    for (const exe of exeNames) {
      const full = path.join(dir, exe);
      if (fs.existsSync(full)) found.add(full);
    }
  }

  for (const dir of extraDirs || []) {
    const d = (dir || "").trim();
    if (!d) continue;
    try {
      const stat = fs.statSync(d);
      if (stat.isDirectory()) {
        for (const exe of exeNames) {
          const full = path.join(d, exe);
          if (fs.existsSync(full)) found.add(full);
        }
        for (const hit of findExeDeep(d, exeNames[0], 3)) found.add(hit);
      } else if (stat.isFile()) {
        found.add(d);
      }
    } catch (_) {}
  }

  if (process.platform === "win32") {
    const home = os.homedir();
    const roots = [
      path.join(home, "scoop", "apps", name, "current"),
      path.join(process.env.LOCALAPPDATA || "", "Microsoft", "WinGet", "Packages"),
      path.join(process.env.LOCALAPPDATA || "", "Microsoft", "WinGet", "Links"),
    ];
    for (const root of roots) {
      if (!root || !fs.existsSync(root)) continue;
      for (const exe of exeNames) {
        for (const hit of findExeDeep(root, exe, 4)) found.add(hit);
      }
    }
  }

  return Array.from(found).slice(0, 12);
}

app.get("/api/health", async (req, res) => {
  const ffmpegPath = resolveFfmpeg(req.query.ffmpegPath);
  const ytdlpPath = resolveYtdlp(req.query.ytdlpPath);

  const [ytdlpDefault, ffmpegDefault] = await Promise.all([
    checkBinary("yt-dlp"),
    checkBinary("ffmpeg", "-version"),
  ]);
  const [ytdlpCustom, ffmpegCustom] = await Promise.all([
    ytdlpPath ? checkBinary(ytdlpPath) : Promise.resolve(null),
    ffmpegPath ? checkBinary(ffmpegPath, "-version") : Promise.resolve(null),
  ]);

  const ytdlpResult = ytdlpPath ? ytdlpCustom : ytdlpDefault;
  const ffmpegResult = ffmpegPath ? ffmpegCustom : ffmpegDefault;

  res.json({
    ytdlp: ytdlpResult.ok,
    ytdlpError: ytdlpResult.ok ? null : ytdlpResult.error,
    ffmpeg: ffmpegResult.ok,
    ffmpegError: ffmpegResult.ok ? null : ffmpegResult.error,
    // The PATH this already-running server process sees. If ffmpeg/yt-dlp
    // were just installed, this can be stale even though a NEW terminal
    // window would see them fine — Node only reads PATH once, when it
    // starts, so "Recheck" alone can't pick up a PATH change. Restarting
    // the server (stop it, open a fresh terminal, `npm start` again) is
    // what actually refreshes this.
    pathSeen: process.env.PATH || process.env.Path || process.env.path || "",
  });
});

app.get("/api/find-binary", async (req, res) => {
  const name = (req.query.name || "").trim();
  if (name !== "ffmpeg" && name !== "yt-dlp") {
    return res.status(400).json({ error: "name must be ffmpeg or yt-dlp" });
  }
  let extraDirs = [];
  try {
    extraDirs = JSON.parse(req.query.extra || "[]");
  } catch (_) {}
  const paths = findBinaryCandidates(name, extraDirs);

  // Actually run each candidate rather than just listing paths that merely
  // "look right" — a stale shim, a 32-bit build that silently exits, or a
  // broken install would otherwise be indistinguishable from a real,
  // working copy, leaving the person to guess which one to pick.
  const versionFlag = name === "ffmpeg" ? "-version" : "--version";
  const checked = await Promise.all(
    paths.map(async (p) => {
      const result = await checkBinary(p, versionFlag);
      return { path: p, ok: result.ok, error: result.ok ? null : result.error };
    })
  );
  checked.sort((a, b) => (a.ok === b.ok ? 0 : a.ok ? -1 : 1));

  res.json({ candidates: checked });
});

// Streams each output chunk of a command to the given jobId over the
// WebSocket as it arrives, instead of only returning the full text at the
// end — so an update that takes a while (pip resolving, winget downloading)
// shows what's actually happening instead of a frozen "Updating…" button.
function streamCmd(jobId, bin, args) {
  broadcast(jobId, { type: "update-log", text: `$ ${bin} ${args.join(" ")}\n` });
  return new Promise((resolve) => {
    let p;
    try {
      p = spawn(bin, args);
    } catch (e) {
      broadcast(jobId, { type: "update-log", text: `${e.message}\n` });
      return resolve({ code: -1, output: e.message });
    }
    let out = "";
    const onData = (d) => {
      const text = d.toString();
      out += text;
      broadcast(jobId, { type: "update-log", text });
    };
    p.stdout?.on("data", onData);
    p.stderr?.on("data", onData);
    p.on("error", (e) => {
      broadcast(jobId, { type: "update-log", text: `${e.message}\n` });
      resolve({ code: -1, output: out.trim() || e.message });
    });
    p.on("exit", (code) => resolve({ code, output: out.trim() }));
  });
}

// Pulls every Python version tag (e.g. "3.11", "3.10") out of `py -0p`'s
// listing, however that particular py-launcher build formats it ("-3.11-64",
// "-V:3.11 *", etc.) — used below to sweep every installed Python rather
// than guess which one "python"/"yt-dlp" on PATH actually resolves to.
function parsePyVersions(output) {
  const versions = new Set();
  const re = /-(?:V:)?(\d+\.\d+)(?:-\d+)?/g;
  let m;
  while ((m = re.exec(output))) versions.add(m[1]);
  return [...versions];
}

// YouTube changes its bot-check logic often enough that a yt-dlp build from
// even a few months ago can fail to get past it with cookies that are
// perfectly valid — the fix in that case is a newer yt-dlp, not different
// cookies. yt-dlp ships a built-in self-updater, but that updater refuses to
// run for a pip/wheel install ("You installed yt-dlp with pip ... use that
// to update") — which is exactly how most Windows installs get it. In that
// case, fall back to a pip upgrade — but with several Python installs on one
// machine, each can have its own separate copy of yt-dlp, and whichever
// one's Scripts folder happens to come FIRST on PATH is the one that
// actually runs when you type "yt-dlp" — not necessarily the newest or the
// one you'd guess. Rather than pick one interpreter and hope, ask the
// Windows `py` launcher which versions are installed (`py -0p`) and run the
// pip upgrade in every one that already has yt-dlp installed, so whichever
// is on PATH ends up current too, no matter which that turns out to be.
// Returns a jobId immediately and streams progress over the WebSocket
// (type: "update-log" for each output chunk, "update-done" at the end) —
// the same mechanism download jobs use — rather than making the request
// hang silently until the whole thing finishes.
app.post("/api/update-ytdlp", (req, res) => {
  const ytdlpPath = resolveYtdlp(req.body?.ytdlpPath);
  const bin = ytdlpPath || "yt-dlp";
  const jobId = uuid();
  res.json({ jobId });

  (async () => {
    const direct = await streamCmd(jobId, bin, ["-U"]);
    const needsPip = /installed .*with pip|use that to update/i.test(direct.output);
    if (direct.code === 0 || !needsPip) {
      return broadcast(jobId, { type: "update-done", ok: direct.code === 0 });
    }

    broadcast(jobId, {
      type: "update-log",
      text: "\nyt-dlp's own updater won't run for a pip install — upgrading via pip instead.\n",
    });

    if (process.platform === "win32") {
      const listResult = await streamCmd(jobId, "py", ["-0p"]);
      const versions = parsePyVersions(listResult.output);
      if (versions.length) {
        let upgradedAny = false;
        for (const v of versions) {
          const probe = await streamCmd(jobId, "py", [`-${v}`, "-m", "pip", "show", "yt-dlp"]);
          if (probe.code !== 0) {
            broadcast(jobId, { type: "update-log", text: `(Python ${v}: yt-dlp isn't installed here — skipping)\n` });
            continue;
          }
          const upgrade = await streamCmd(jobId, "py", [`-${v}`, "-m", "pip", "install", "--upgrade", "yt-dlp"]);
          if (upgrade.code === 0) upgradedAny = true;
        }
        broadcast(jobId, { type: "update-done", ok: upgradedAny });
        return;
      }
      broadcast(jobId, { type: "update-log", text: "(`py -0p` found no installed versions — falling back to plain `python`.)\n" });
    }

    // No `py` launcher (or it reported nothing) — fall back to whatever
    // "python"/"python3" on PATH resolves to.
    const pipAttempts =
      process.platform === "win32"
        ? [["python", ["-m", "pip", "install", "--upgrade", "yt-dlp"]]]
        : [
            ["python3", ["-m", "pip", "install", "--upgrade", "yt-dlp"]],
            ["pip3", ["install", "--upgrade", "yt-dlp"]],
          ];
    for (const [cmd, args] of pipAttempts) {
      const result = await streamCmd(jobId, cmd, args);
      if (result.code === 0) return broadcast(jobId, { type: "update-done", ok: true });
    }
    broadcast(jobId, { type: "update-done", ok: false });
  })();
});

// ffmpeg has no built-in self-updater, so this is best-effort: try the
// package manager that most likely installed it (Scoop, then WinGet on
// Windows; Homebrew on macOS; apt on Debian/Ubuntu Linux), streaming
// progress the same way as the yt-dlp updater above. Both winget and scoop
// exit non-zero for "nothing to upgrade" as well as for "not found", so
// that has to be told apart from a real failure before reporting "no
// package manager found" — otherwise an already-up-to-date ffmpeg gets
// wrongly reported as if no updater exists at all.
app.post("/api/update-ffmpeg", (req, res) => {
  const jobId = uuid();
  res.json({ jobId });
  const upToDatePattern = /no applicable update|no available upgrade|no newer package|no installed package|already.*(latest|up.to.date|current|installed)/i;

  (async () => {
    const attempts =
      process.platform === "win32"
        ? [
            ["scoop", ["update", "ffmpeg"]],
            ["winget", ["upgrade", "--id", "Gyan.FFmpeg", "-e", "--silent", "--accept-package-agreements", "--accept-source-agreements"]],
          ]
        : process.platform === "darwin"
        ? [["brew", ["upgrade", "ffmpeg"]]]
        : [["sudo", ["-n", "apt-get", "install", "--only-upgrade", "-y", "ffmpeg"]]];

    for (const [cmd, args] of attempts) {
      const result = await streamCmd(jobId, cmd, args);
      if (result.code === 0) return broadcast(jobId, { type: "update-done", ok: true });
      if (upToDatePattern.test(result.output)) {
        broadcast(jobId, { type: "update-log", text: `\n${cmd} ran fine — ffmpeg is already the newest version available from it.\n` });
        return broadcast(jobId, { type: "update-done", ok: true });
      }
    }
    broadcast(jobId, {
      type: "update-log",
      text:
        "\nNo package manager that installed ffmpeg was found (or none of them are on PATH for this server " +
        "process). Download a fresh build from https://www.gyan.dev/ffmpeg/builds/ and point the ffmpeg box " +
        "above at it, or reinstall via Scoop (`scoop update ffmpeg`) / WinGet (`winget upgrade Gyan.FFmpeg`) yourself.\n",
    });
    broadcast(jobId, { type: "update-done", ok: false });
  })();
});

// Scans the usual install locations for each browser's cookie-profile
// folders, so the cookies panel can offer real profile names instead of
// leaving the person to guess one. Returns [] (not an error) for a browser
// with no profiles found — that just means "use the default."
function findBrowserProfiles(browser) {
  const home = os.homedir();
  const localAppData = process.env.LOCALAPPDATA || path.join(home, "AppData", "Local");
  const roamingAppData = process.env.APPDATA || path.join(home, "AppData", "Roaming");
  const plat = process.platform;

  function listChromiumProfiles(userDataDir) {
    if (!userDataDir || !fs.existsSync(userDataDir)) return [];
    let entries;
    try {
      entries = fs.readdirSync(userDataDir, { withFileTypes: true });
    } catch (_) {
      return [];
    }
    return entries
      .filter((e) => e.isDirectory() && (e.name === "Default" || /^Profile \d+$/.test(e.name)))
      .filter((e) => fs.existsSync(path.join(userDataDir, e.name, "Preferences")))
      .map((e) => e.name);
  }

  function chromiumUserDataDir(winFolder, macFolder, linuxFolder) {
    if (plat === "win32") return path.join(localAppData, ...winFolder);
    if (plat === "darwin") return path.join(home, "Library", "Application Support", ...macFolder);
    return path.join(home, ...linuxFolder);
  }

  function listFirefoxProfiles() {
    const iniPath =
      plat === "win32"
        ? path.join(roamingAppData, "Mozilla", "Firefox", "profiles.ini")
        : plat === "darwin"
        ? path.join(home, "Library", "Application Support", "Firefox", "profiles.ini")
        : path.join(home, ".mozilla", "firefox", "profiles.ini");
    if (!fs.existsSync(iniPath)) return [];
    let text;
    try {
      text = fs.readFileSync(iniPath, "utf8");
    } catch (_) {
      return [];
    }
    const names = [];
    for (const section of text.split(/\[Profile\d+\]/).slice(1)) {
      const m = section.match(/^Name=(.+)$/m);
      if (m) names.push(m[1].trim());
    }
    return names;
  }

  switch (browser) {
    case "chrome":
      return listChromiumProfiles(chromiumUserDataDir(["Google", "Chrome", "User Data"], ["Google", "Chrome"], [".config", "google-chrome"]));
    case "edge":
      return listChromiumProfiles(chromiumUserDataDir(["Microsoft", "Edge", "User Data"], ["Microsoft Edge"], [".config", "microsoft-edge"]));
    case "firefox":
      return listFirefoxProfiles();
    default:
      return [];
  }
}

app.get("/api/browser-profiles", (req, res) => {
  const browser = (req.query.browser || "").trim();
  try {
    res.json({ profiles: findBrowserProfiles(browser) });
  } catch (e) {
    res.json({ profiles: [], error: e.message });
  }
});

// Quick feedback for the cookies-file box: does the path exist, and does it
// parse as something usable — without actually starting a download. This is
// what answers "did my change to the path box actually take" directly,
// instead of only finding out at download time.
app.get("/api/check-cookies-file", (req, res) => {
  const file = (req.query.path || "").trim();
  if (!file) return res.json({ ok: false, error: "No path given." });
  let stat;
  try {
    stat = fs.statSync(file);
  } catch (e) {
    return res.json({ ok: false, error: `Not found: ${file}` });
  }
  if (!stat.isFile()) return res.json({ ok: false, error: "That path is a folder, not a file." });

  try {
    if (/\.json$/i.test(file)) {
      let data = JSON.parse(fs.readFileSync(file, "utf8"));
      if (!Array.isArray(data) && Array.isArray(data?.cookies)) data = data.cookies;
      if (!Array.isArray(data)) throw new Error("expected an array of cookie objects");
      return res.json({ ok: true, format: "json", count: data.length });
    }
    const lines = fs
      .readFileSync(file, "utf8")
      .split("\n")
      .filter((l) => l.trim() && !l.trim().startsWith("#"));
    return res.json({ ok: true, format: "txt", count: lines.length });
  } catch (e) {
    return res.json({ ok: false, error: `Found the file, but couldn't read it as cookies: ${e.message}` });
  }
});

// A plain web page's file input can never hand back the real filesystem
// path of what you picked (that's a deliberate browser security rule — it
// isn't a bug and doesn't vary by browser the way the old "Chrome/Edge
// only" hint claimed). Since the server and the browser are expected to be
// the same local machine here, open an actual native file-picker dialog
// from the server process instead and read back the path it returns — on
// Windows via a small PowerShell/WinForms script. There's no equivalent
// wired up for macOS/Linux yet, so this just reports that plainly and lets
// the client fall back to "paste the path".
app.post("/api/pick-file", async (req, res) => {
  if (process.platform !== "win32") {
    return res.json({ error: "Native file picker isn't wired up for this OS yet — paste the path manually." });
  }
  const filterLabel = (req.body?.filterLabel || "All files").replace(/['"]/g, "");
  const filterPattern = (req.body?.filterPattern || "*.*").replace(/['"]/g, "");
  // OpenFileDialog itself has no Topmost property (that's a Form thing) —
  // passing a hidden, topmost owner form into ShowDialog() is what actually
  // brings the dialog to the front instead of popping up behind the
  // terminal/browser window.
  const psScript =
    "Add-Type -AssemblyName System.Windows.Forms; " +
    "$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; StartPosition = 'CenterScreen'; Width = 0; Height = 0 }; " +
    "$f = New-Object System.Windows.Forms.OpenFileDialog; " +
    `$f.Filter = '${filterLabel} (${filterPattern})|${filterPattern}|All files (*.*)|*.*'; ` +
    "if ($f.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $f.FileName }; " +
    "$owner.Dispose()";

  let p;
  try {
    p = spawn("powershell", ["-NoProfile", "-NonInteractive", "-Command", psScript]);
  } catch (e) {
    return res.json({ error: e.message });
  }
  let out = "";
  let err = "";
  p.stdout.on("data", (d) => (out += d));
  p.stderr.on("data", (d) => (err += d));
  p.on("error", (e) => res.json({ error: e.message }));
  p.on("exit", (code) => {
    const picked = out.trim().split(/\r?\n/).pop();
    if (code === 0 && picked) return res.json({ path: picked });
    if (code === 0) return res.json({ path: null }); // dialog opened, user cancelled
    res.json({ error: err.trim() || `Dialog exited with code ${code}` });
  });
});

// ---- Proxy + ffmpeg-location arg builders ----------------------------------

function buildProxyArgs(proxy) {
  const extra = proxy?.insecure ? ["--no-check-certificate"] : [];
  if (!proxy || !proxy.type || proxy.type === "none") return extra;
  const host = proxy.host || "127.0.0.1";
  const port = proxy.port;
  if (!port) return extra;

  let url;
  if (proxy.type === "http") {
    url = `http://${host}:${port}`;
  } else if (proxy.type === "socks4") {
    url = proxy.id ? `socks4://${encodeURIComponent(proxy.id)}@${host}:${port}` : `socks4://${host}:${port}`;
  } else if (proxy.type === "socks5") {
    url =
      proxy.username && proxy.password
        ? `socks5://${encodeURIComponent(proxy.username)}:${encodeURIComponent(proxy.password)}@${host}:${port}`
        : `socks5://${host}:${port}`;
  } else {
    return extra;
  }
  return ["--proxy", url, ...extra];
}

function buildFfmpegArgs(ffmpegPath) {
  const p = resolveFfmpeg(ffmpegPath);
  return p ? ["--ffmpeg-location", p] : [];
}

// yt-dlp's --cookies only understands the old Netscape cookies.txt format.
// Most browser cookie-export extensions (the Puppeteer JSON exporter, Cookie
// Editor, etc.) export JSON instead, each with a slightly different field
// layout. This converts a JSON export into a Netscape-format file yt-dlp can
// read, handling the field names the common exporters use:
//   - Puppeteer-style: name, value, domain, path, expires, secure, httpOnly
//   - Cookie Editor-style: ...expirationDate, hostOnly... instead of
//     expires/domain-only
// The converted file is cached by a hash of the source path + its mtime, so
// repeat requests reuse it instead of littering the temp folder.
function cookiesJsonToNetscapeFile(jsonFilePath) {
  const stat = fs.statSync(jsonFilePath); // throws if missing — caller reports it
  const key = crypto
    .createHash("md5")
    .update(`${path.resolve(jsonFilePath)}|${stat.mtimeMs}`)
    .digest("hex");
  const outPath = path.join(os.tmpdir(), `spooler-cookies-${key}.txt`);
  if (fs.existsSync(outPath)) return outPath;

  let data = JSON.parse(fs.readFileSync(jsonFilePath, "utf8"));
  if (!Array.isArray(data) && Array.isArray(data?.cookies)) data = data.cookies;
  if (!Array.isArray(data)) {
    throw new Error(
      "Didn't recognize this JSON file's shape (expected an array of cookie objects, " +
        "like Puppeteer's or Cookie Editor's export format)."
    );
  }

  const lines = ["# Netscape HTTP Cookie File", "# Generated by YouTube Spooler from a JSON cookie export", ""];
  for (const c of data) {
    if (!c || !c.name || !c.domain) continue;
    const hostOnly = c.hostOnly === true; // Cookie Editor sets this explicitly
    const domain = c.domain.startsWith(".") ? c.domain : hostOnly ? c.domain : `.${c.domain}`;
    const includeSubdomains = domain.startsWith(".") ? "TRUE" : "FALSE";
    const cookiePath = c.path || "/";
    const secure = c.secure ? "TRUE" : "FALSE";
    const rawExpiry = c.expirationDate ?? c.expires ?? c.expiry;
    const expiry = typeof rawExpiry === "number" && rawExpiry > 0 ? Math.round(rawExpiry) : 0;
    lines.push([domain, includeSubdomains, cookiePath, secure, expiry, c.name, c.value ?? ""].join("\t"));
  }
  fs.writeFileSync(outPath, lines.join("\n") + "\n", "utf8");
  return outPath;
}

// YouTube sometimes demands proof the request isn't a bot ("Sign in to
// confirm you're not a bot"), which yt-dlp can only get past by sending real
// browser cookies: either --cookies-from-browser (reads them straight out of
// an installed browser's cookie store) or --cookies pointing at a cookies
// file exported from one — either the old Netscape .txt format yt-dlp
// expects natively, or a .json export, which gets converted first.
function buildCookieArgs(cookies) {
  if (!cookies || !cookies.mode || cookies.mode === "none") return [];
  if (cookies.mode === "browser" && cookies.browser) {
    // Optional "browser:profile" form, e.g. "chrome:Default", lets yt-dlp
    // find a non-default profile.
    const spec = cookies.profile ? `${cookies.browser}:${cookies.profile}` : cookies.browser;
    return ["--cookies-from-browser", spec];
  }
  if (cookies.mode === "file" && cookies.file) {
    const file = cookies.file.trim();
    if (/\.json$/i.test(file)) {
      try {
        return ["--cookies", cookiesJsonToNetscapeFile(file)];
      } catch (e) {
        throw new Error(`Couldn't use that cookies JSON file: ${e.message}`);
      }
    }
    return ["--cookies", file];
  }
  return [];
}

function getYtdlpBin(ytdlpPath) {
  return resolveYtdlp(ytdlpPath) || "yt-dlp";
}

// ---- Resolve a URL: single video (full formats) or playlist/channel -------

function runJson(args, ytdlpBin = "yt-dlp") {
  return new Promise((resolve, reject) => {
    const p = spawn(ytdlpBin, args);
    let out = "";
    let err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", (e) => reject(e));
    p.on("exit", (code) => {
      if (code !== 0 && !out) return reject(new Error(err || `yt-dlp exited ${code}`));
      let parsed;
      try {
        parsed = JSON.parse(out);
      } catch (e) {
        return reject(new Error("Could not parse yt-dlp output: " + e.message));
      }
      if (!parsed || typeof parsed !== "object") {
        const detail = err.trim() ? ` yt-dlp said: ${err.trim().slice(-500)}` : "";
        return reject(new Error(`yt-dlp returned no usable data for this URL.${detail}`));
      }
      resolve(parsed);
    });
  });
}

app.post("/api/resolve", async (req, res) => {
  const { url, proxy, ffmpegPath, ytdlpPath, cookies } = req.body;
  if (!url) return res.status(400).json({ error: "Missing url" });
  let extraArgs;
  try {
    extraArgs = [...buildProxyArgs(proxy), ...buildFfmpegArgs(ffmpegPath), ...buildCookieArgs(cookies)];
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
  const ytdlpBin = getYtdlpBin(ytdlpPath);

  try {
    // Fast, flat probe first to see if this is a playlist/channel.
    const flat = await runJson([...extraArgs, "-J", "--flat-playlist", "--no-warnings", url], ytdlpBin);

    if (Array.isArray(flat?.entries)) {
      // Playlist or channel — return every entry, not just the first page.
      return res.json({
        kind: "collection",
        title: flat.title || "Playlist",
        uploader: flat.uploader || flat.channel || null,
        count: flat.entries.length,
        entries: flat.entries.map((e) => ({ id: e.id, title: e.title })),
      });
    }

    // Single video: fetch full format list so the user can pick real available qualities.
    const full = await runJson([...extraArgs, "-J", "--no-warnings", url], ytdlpBin);
    const seen = new Set();
    const formats = (full.formats || [])
      .filter((f) => f.vcodec && f.vcodec !== "none" && f.height)
      .filter((f) => {
        const key = `${f.height}-${f.ext}-${f.fps || ""}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => (b.height || 0) - (a.height || 0))
      .map((f) => ({
        format_id: f.format_id,
        height: f.height,
        fps: f.fps,
        ext: f.ext,
        filesize: f.filesize || f.filesize_approx || null,
        note: f.format_note || "",
      }));

    return res.json({
      kind: "video",
      title: full.title,
      uploader: full.uploader || full.channel || null,
      duration: full.duration,
      thumbnail: full.thumbnail || null,
      formats,
    });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// ---- Download with live progress over WebSocket ----------------------------

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

const subscribers = new Map();

wss.on("connection", (ws) => {
  ws.on("message", (raw) => {
    try {
      const msg = JSON.parse(raw);
      if (msg.type === "subscribe" && msg.jobId) {
        if (!subscribers.has(msg.jobId)) subscribers.set(msg.jobId, new Set());
        subscribers.get(msg.jobId).add(ws);
        ws.on("close", () => subscribers.get(msg.jobId)?.delete(ws));
      }
    } catch (_) {}
  });
});

function broadcast(jobId, payload) {
  const set = subscribers.get(jobId);
  if (!set) return;
  const data = JSON.stringify({ jobId, ...payload });
  for (const ws of set) {
    if (ws.readyState === ws.OPEN) ws.send(data);
  }
}

function parseLine(line) {
  let m = line.match(
    /\[download\]\s+(\d{1,3}(?:\.\d+)?)%\s+of\s+~?\s*([\d.]+\w+)\s+at\s+([\d.]+\w+\/s|Unknown speed)\s+ETA\s+([\d:]+|Unknown)/
  );
  if (m) {
    return {
      type: "progress",
      percent: parseFloat(m[1]),
      totalSize: m[2],
      speed: m[3].replace("Unknown speed", "-"),
      eta: m[4].replace("Unknown", "-"),
    };
  }

  m = line.match(/\[download\]\s+100%\s+of\s+~?\s*([\d.]+\w+)\s+in\s+([\d:]+)/);
  if (m) return { type: "progress", percent: 100, totalSize: m[1], speed: "-", eta: "0:00" };

  m = line.match(/\[download\]\s+Downloading (?:item|video) (\d+) of (\d+)/);
  if (m) return { type: "playlist-item", index: parseInt(m[1], 10), total: parseInt(m[2], 10) };

  m = line.match(/\[download\]\s+Destination:\s+(.+)/);
  if (m) return { type: "file", filename: path.basename(m[1]), fullPath: m[1] };

  m = line.match(/\[ExtractAudio\]\s+Destination:\s+(.+)/);
  if (m) return { type: "file", filename: path.basename(m[1]), fullPath: m[1] };

  if (line.includes("[Merger]")) return { type: "status", status: "Merging audio + video…", busy: true };
  if (line.includes("has already been downloaded")) return { type: "status", status: "Already downloaded — skipped" };
  if (line.includes("has already been recorded in the archive")) {
    return { type: "status", status: "Already downloaded — skipped" };
  }

  return null;
}

// Lines that indicate a distinct "conversion" phase separate from the raw download.
function parseConversionStart(line) {
  if (line.startsWith("[ExtractAudio]")) return { type: "status", status: "Converting to MP3…", busy: true };
  return null;
}

// jobId -> running child process, so /api/stop can kill it.
const runningChildren = new Map();
// jobId -> "pause" | "cancel" — set right before killing, read once the
// process actually exits, so the exit handler knows this wasn't a real
// failure and which of the two the user asked for.
const stoppedJobs = new Map();
// jobId -> { baseDir, lastDir, lastFile } — tracks the real folder (and,
// for lastFile, the exact file) yt-dlp is writing, read straight from its
// own "Destination:" lines, so "open folder" / cancel-cleanup never have
// to guess a name.
const jobMeta = new Map();

// Best-effort cleanup for a fully-cancelled (not just paused) download:
// removes the destination file plus any of yt-dlp's in-progress sidecar
// files for it (".part", ".ytdl", fragment pieces), so "cancel" actually
// leaves nothing behind for Retry to build on top of.
function cleanupPartial(meta) {
  if (!meta?.lastFile) return;
  const dir = path.dirname(meta.lastFile);
  const base = path.basename(meta.lastFile);
  let siblings;
  try {
    siblings = fs.readdirSync(dir);
  } catch (_) {
    return;
  }
  for (const name of siblings) {
    if (name === base || name.startsWith(base + ".")) {
      try {
        fs.unlinkSync(path.join(dir, name));
      } catch (_) {}
    }
  }
}

app.post("/api/stop", (req, res) => {
  const { jobId, mode } = req.body; // mode: "pause" (default) or "cancel"
  const child = runningChildren.get(jobId);
  if (!child) return res.status(404).json({ error: "That download isn't running (already finished, failed, or stopped)." });

  stoppedJobs.set(jobId, mode === "cancel" ? "cancel" : "pause");
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
  } else {
    child.kill("SIGTERM");
  }
  res.json({ ok: true });
});

app.post("/api/download", (req, res) => {
  const { url, mode, formatId, heightCap, isCollection, selectedIndices, proxy, ffmpegPath, ytdlpPath, audioQuality, downloadDir, cookies } = req.body;
  if (!url || !mode) return res.status(400).json({ error: "Missing url or mode" });
  if (isCollection && (!Array.isArray(selectedIndices) || selectedIndices.length === 0)) {
    return res.status(400).json({ error: "Pick at least one video from the list" });
  }

  let baseDir;
  try {
    baseDir = resolveDownloadDir(downloadDir);
  } catch (e) {
    return res.status(400).json({ error: `Couldn't use that download folder: ${e.message}` });
  }

  const jobId = uuid();

  // <base>/<channel>/<playlist title>/<title>.<ext> for playlists/channels,
  // <base>/<channel>/<title>.<ext> for a standalone single video.
  const outTemplate = isCollection
    ? path.join(baseDir, "%(channel,uploader|NA)s", "%(playlist_title,title)s", "%(title)s.%(ext)s")
    : path.join(baseDir, "%(channel,uploader|NA)s", "%(title)s.%(ext)s");

  let cookieArgs;
  try {
    cookieArgs = buildCookieArgs(cookies);
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }

  const args = [
    ...buildProxyArgs(proxy),
    ...buildFfmpegArgs(ffmpegPath),
    ...cookieArgs,
    "--newline",
    "--no-warnings",
    "--no-overwrites",
    "--continue",
    // The actual video/audio bytes come straight from Google's googlevideo.com
    // CDN, separately from youtube.com itself — some ISPs throttle or
    // intermittently block that CDN specifically even when youtube.com and
    // cookies work fine, which shows up as "Read timed out ... Giving up
    // after N retries" with no auth error at all. These don't fix a hard
    // block, but make yt-dlp retry harder and longer before giving up
    // instead of bailing after the default (much shorter) limits, which
    // covers the common case of a slow/congested route rather than an
    // outright one. A real block there still needs a proxy that can reach
    // googlevideo.com (the Proxy panel above applies to this too).
    "--retries", "20",
    "--fragment-retries", "20",
    "--socket-timeout", "30",
    "-o", outTemplate,
  ];

  // Skip-if-already-downloaded, but still retry anything that previously
  // failed (failed items are never recorded in the archive, so they're not
  // skipped). Kept separate per mode so grabbing the MP3 of a video doesn't
  // block separately grabbing the video, and vice versa. Kept inside the
  // chosen base folder, so switching download folders doesn't cross-skip.
  const archivePath = path.join(baseDir, `.archive-${mode}.txt`);
  args.push("--download-archive", archivePath);

  if (mode === "audio") {
    // audioQuality is either "0" (VBR best) or a fixed bitrate like "320K"/"192K"/"128K".
    args.push("-x", "--audio-format", "mp3", "--audio-quality", audioQuality || "0");
  } else if (mode === "video") {
    // No forced --merge-output-format: some codec pairs (e.g. VP9 video +
    // Opus audio) can't be muxed into .mp4 without re-encoding. Prefer
    // mp4/m4a-native streams (so you usually still get .mp4), and let
    // yt-dlp fall back to .mkv when the best streams don't fit mp4.
    if (formatId) {
      args.push("-f", `${formatId}+bestaudio[ext=m4a]/bestaudio`);
    } else if (heightCap) {
      args.push(
        "-f",
        `bestvideo[height<=${heightCap}][ext=mp4]+bestaudio[ext=m4a]/best[height<=${heightCap}]`
      );
    } else {
      args.push("-f", "bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best");
    }
  } else {
    return res.status(400).json({ error: "mode must be 'audio' or 'video'" });
  }

  if (isCollection) {
    args.push("--playlist-items", selectedIndices.join(","));
  }

  args.push(url);

  res.json({ jobId, baseDir });
  jobMeta.set(jobId, { baseDir, lastDir: baseDir, lastFile: null });

  // Log (and try to tell the queue row) exactly which cookie source is in
  // effect for this job — the earlier "it's not working" reports turned out
  // to be YouTube's bot-check rejecting even valid cookies, not a cookie-
  // binding bug, and this line is how to tell the two apart at a glance
  // instead of guessing: if this never prints, the UI isn't sending
  // cookies; if it does print and the download still gets the bot-check
  // error, the cookies themselves (or the yt-dlp version) are the problem.
  if (cookieArgs.length) {
    const fromBrowserIdx = cookieArgs.indexOf("--cookies-from-browser");
    const fromFileIdx = cookieArgs.indexOf("--cookies");
    const note =
      fromBrowserIdx !== -1
        ? `Using cookies from browser: ${cookieArgs[fromBrowserIdx + 1]}`
        : fromFileIdx !== -1
        ? `Using cookies file: ${cookieArgs[fromFileIdx + 1]}`
        : null;
    if (note) {
      console.log(`[${jobId}] ${note}`);
      broadcast(jobId, { type: "status", status: note });
    }
  }

  const child = spawn(getYtdlpBin(ytdlpPath), args);
  runningChildren.set(jobId, child);
  child.stdout.setEncoding("utf8");
  let buffer = "";
  child.stdout.on("data", (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r|\n/);
    buffer = lines.pop();
    for (const line of lines) {
      const evt = parseLine(line);
      if (evt) {
        if (evt.type === "file" && evt.fullPath) {
          const meta = jobMeta.get(jobId);
          if (meta) {
            meta.lastDir = path.dirname(evt.fullPath);
            meta.lastFile = evt.fullPath;
          }
        }
        broadcast(jobId, evt);
      }
      const convEvt = parseConversionStart(line);
      if (convEvt) broadcast(jobId, convEvt);
    }
  });

  let stderrTail = "";
  child.stderr.on("data", (d) => {
    stderrTail = (stderrTail + d.toString()).slice(-2000);
  });

  child.on("error", (e) => {
    runningChildren.delete(jobId);
    broadcast(jobId, { type: "error", message: e.message });
  });

  child.on("exit", (code) => {
    runningChildren.delete(jobId);
    const meta = jobMeta.get(jobId);
    jobMeta.delete(jobId);
    if (stoppedJobs.has(jobId)) {
      const stopMode = stoppedJobs.get(jobId);
      stoppedJobs.delete(jobId);
      if (stopMode === "cancel") {
        cleanupPartial(meta);
        broadcast(jobId, { type: "cancelled" });
      } else {
        broadcast(jobId, { type: "stopped" });
      }
      return;
    }
    if (code === 0) broadcast(jobId, { type: "done", dir: meta?.lastDir || baseDir });
    else broadcast(jobId, { type: "error", message: stderrTail || `yt-dlp exited with code ${code}` });
  });
});

const PORT = process.env.PORT || 4700;
// Bound to loopback by default: this app can open folders, pop file dialogs and
// run package updates on the machine it runs on, so it must not be reachable
// from the network. Set HOST=0.0.0.0 only if you understand that trade-off.
const HOST = process.env.HOST || "127.0.0.1";
server.listen(PORT, HOST, () => {
  console.log(`youtube-spooler running at http://localhost:${PORT}`);
  console.log(`serving static files from: ${path.join(HERE, "public")}`);
  console.log(`default download folder: ${DOWNLOAD_DIR}`);
});
