const resolveForm = document.getElementById("resolveForm");
const urlInput = document.getElementById("urlInput");
const resolveBtn = document.getElementById("resolveBtn");
const resolveStatus = document.getElementById("resolveStatus");
const resultPanel = document.getElementById("resultPanel");
const queueList = document.getElementById("queueList");
const queueEmpty = document.getElementById("queueEmpty");

// A plain web page's file input never gets the real filesystem path of a
// picked file — that's a deliberate browser security rule, not something
// that varies by browser, despite the old "Chrome/Edge only" hint here. The
// server and the browser are the same local machine, though, so ask the
// server to pop a real native file dialog instead (Windows only for now)
// and use the path it reports. If that's unavailable (wrong OS, or the
// dialog itself errored), fall back to the old hidden-<input> flow, which
// at least still lets the person pick a file to confirm the name even
// though its path still has to be typed.
async function browseForFile({ filterLabel, filterPattern, onPicked, fallbackInput, hintEl }) {
  try {
    const res = await fetch("/api/pick-file", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filterLabel, filterPattern }),
    });
    const data = await res.json();
    if (data.error) {
      if (hintEl) {
        hintEl.hidden = false;
        hintEl.textContent = `${data.error} Falling back to the browser's own file picker — you'll likely need to paste the path afterwards.`;
      }
      fallbackInput?.click();
      return;
    }
    if (data.path) onPicked(data.path); // user picked a file
    // data.path === null means the dialog opened and the person cancelled — do nothing
  } catch (e) {
    if (hintEl) {
      hintEl.hidden = false;
      hintEl.textContent = `Couldn't reach the server to open a file dialog (${e.message}). Paste the path manually.`;
    }
    fallbackInput?.click();
  }
}

let lastResolved = null;
let selectedFormatId = null;
let selectedHeightCap = 1080;
let checkedIndices = new Set(); // 1-based positions within lastResolved.entries
let selectedDownloadMode = "video"; // "video" or "audio" — chosen before pressing Start
let selectedMp3Quality = "0"; // "0" (VBR best) or "320K"/"192K"/"128K"

const MP3_QUALITIES = [
  { label: "Maximum", value: "0" },
  { label: "320 kbps", value: "320K" },
  { label: "192 kbps", value: "192K" },
  { label: "128 kbps", value: "128K" },
];

// ---- Proxy settings --------------------------------------------------

const proxyTypeEl = document.getElementById("proxyType");
const proxyFieldsEl = document.getElementById("proxyFields");
const proxyHostEl = document.getElementById("proxyHost");
const proxyPortEl = document.getElementById("proxyPort");
const proxyIdEl = document.getElementById("proxyId");
const proxyUserEl = document.getElementById("proxyUser");
const proxyPassEl = document.getElementById("proxyPass");
const proxyInsecureEl = document.getElementById("proxyInsecure");

const DEFAULT_PORTS = { http: "8087", socks4: "8088", socks5: "8088" };

function loadProxySettings() {
  try {
    const saved = JSON.parse(localStorage.getItem("spooler-proxy") || "{}");
    proxyTypeEl.value = saved.type || "none";
    proxyHostEl.value = saved.host || "127.0.0.1";
    proxyPortEl.value = saved.port || "";
    proxyIdEl.value = saved.id || "";
    proxyUserEl.value = saved.username || "";
    proxyPassEl.value = saved.password || "";
    proxyInsecureEl.checked = !!saved.insecure;
  } catch (_) {}
  applyProxyVisibility();
}

function saveProxySettings() {
  const cfg = getProxyConfig();
  try {
    localStorage.setItem("spooler-proxy", JSON.stringify(cfg));
  } catch (_) {}
}

function applyProxyVisibility() {
  const type = proxyTypeEl.value;
  proxyFieldsEl.hidden = type === "none";
  proxyIdEl.hidden = type !== "socks4";
  proxyUserEl.hidden = type !== "socks5";
  proxyPassEl.hidden = type !== "socks5";
  if (type !== "none" && !proxyPortEl.value) {
    proxyPortEl.value = DEFAULT_PORTS[type] || "";
  }
}

function getProxyConfig() {
  return {
    type: proxyTypeEl.value,
    host: proxyHostEl.value.trim() || "127.0.0.1",
    port: proxyPortEl.value.trim(),
    id: proxyIdEl.value.trim(),
    username: proxyUserEl.value.trim(),
    password: proxyPassEl.value,
    insecure: proxyInsecureEl.checked,
  };
}

proxyTypeEl.addEventListener("change", () => {
  applyProxyVisibility();
  saveProxySettings();
});
[proxyHostEl, proxyPortEl, proxyIdEl, proxyUserEl, proxyPassEl, proxyInsecureEl].forEach((el) =>
  el.addEventListener("change", saveProxySettings)
);

loadProxySettings();

// ---- Cookies (YouTube "sign in to confirm you're not a bot") ----------

const cookiesModeEl = document.getElementById("cookiesMode");
const cookiesBrowserFieldsEl = document.getElementById("cookiesBrowserFields");
const cookiesFileFieldsEl = document.getElementById("cookiesFileFields");
const cookiesBrowserEl = document.getElementById("cookiesBrowser");
const cookiesProfileEl = document.getElementById("cookiesProfile");
const cookiesFilePathEl = document.getElementById("cookiesFilePath");
const cookiesBrowseBtn = document.getElementById("cookiesBrowseBtn");
const cookiesFileInput = document.getElementById("cookiesFileInput");
const cookiesBrowseHint = document.getElementById("cookiesBrowseHint");
const cookiesCheckBtn = document.getElementById("cookiesCheckBtn");
const cookiesCheckResult = document.getElementById("cookiesCheckResult");
const cookiesProfileResults = document.getElementById("cookiesProfileResults");

function loadCookieSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem("spooler-cookies") || "{}");
    cookiesModeEl.value = saved.mode || "none";
    cookiesBrowserEl.value = saved.browser || "chrome";
    cookiesProfileEl.value = saved.profile || "";
    cookiesFilePathEl.value = saved.file || "";
  } catch (_) {}
  applyCookieVisibility();
  if (cookiesModeEl.value === "browser") loadBrowserProfiles();
}

function saveCookieSettings() {
  try {
    localStorage.setItem("spooler-cookies", JSON.stringify(getCookieConfig()));
  } catch (_) {}
}

function applyCookieVisibility() {
  const mode = cookiesModeEl.value;
  cookiesBrowserFieldsEl.hidden = mode !== "browser";
  cookiesFileFieldsEl.hidden = mode !== "file";
}

function getCookieConfig() {
  return {
    mode: cookiesModeEl.value,
    browser: cookiesBrowserEl.value,
    profile: cookiesProfileEl.value.trim(),
    file: cookiesFilePathEl.value.trim(),
  };
}

cookiesModeEl.addEventListener("change", () => {
  applyCookieVisibility();
  saveCookieSettings();
  if (cookiesModeEl.value === "browser") loadBrowserProfiles();
});
cookiesBrowserEl.addEventListener("change", () => {
  saveCookieSettings();
  loadBrowserProfiles();
});
[cookiesProfileEl, cookiesFilePathEl].forEach((el) => el.addEventListener("change", saveCookieSettings));
// Save as-you-type too, not just on blur — typing a path and immediately
// clicking "Check file" (no blur in between) shouldn't read a stale value.
[cookiesProfileEl, cookiesFilePathEl].forEach((el) => el.addEventListener("input", saveCookieSettings));

async function loadBrowserProfiles() {
  cookiesProfileResults.innerHTML = "";
  try {
    const res = await fetch(`/api/browser-profiles?browser=${encodeURIComponent(cookiesBrowserEl.value)}`);
    const { profiles } = await res.json();
    if (!profiles || profiles.length === 0) {
      cookiesProfileResults.textContent =
        "No extra profiles detected automatically — leave Profile blank to use the default one.";
      return;
    }
    profiles.forEach((name) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "format-chip";
      chip.textContent = name;
      chip.title = "Click to use this profile";
      chip.addEventListener("click", () => {
        cookiesProfileEl.value = name === "Default" ? "" : name;
        saveCookieSettings();
      });
      cookiesProfileResults.appendChild(chip);
    });
  } catch (_) {
    cookiesProfileResults.textContent = "Couldn't check for profiles.";
  }
}

cookiesBrowseBtn.addEventListener("click", () => {
  browseForFile({
    filterLabel: "Cookies files",
    filterPattern: "*.txt;*.json",
    fallbackInput: cookiesFileInput,
    hintEl: cookiesBrowseHint,
    onPicked: (filePath) => {
      cookiesFilePathEl.value = filePath;
      saveCookieSettings();
      cookiesBrowseHint.hidden = true;
    },
  });
});
cookiesFileInput.addEventListener("change", () => {
  const f = cookiesFileInput.files[0];
  if (f && f.path) {
    cookiesFilePathEl.value = f.path;
    saveCookieSettings();
    cookiesBrowseHint.hidden = true;
  } else {
    cookiesBrowseHint.hidden = false;
    cookiesBrowseHint.textContent = `You picked "${f?.name || "a file"}", but the browser never hands a page the real file path (that's a security rule, not a bug) — paste the full path to it into the box above instead.`;
  }
});

cookiesCheckBtn.addEventListener("click", async () => {
  const file = cookiesFilePathEl.value.trim();
  cookiesCheckResult.hidden = false;
  if (!file) {
    cookiesCheckResult.textContent = "Paste or browse to a path first.";
    return;
  }
  cookiesCheckResult.textContent = "Checking…";
  try {
    const res = await fetch(`/api/check-cookies-file?path=${encodeURIComponent(file)}`);
    const { ok, count, format, error } = await res.json();
    cookiesCheckResult.textContent = ok
      ? `✓ Found ${count} cookie${count === 1 ? "" : "s"} (${format === "json" ? "JSON — converts automatically" : "Netscape .txt"}).`
      : `✗ ${error}`;
  } catch (e) {
    cookiesCheckResult.textContent = `✗ Couldn't reach the server: ${e.message}`;
  }
});

loadCookieSettings();

// ---- yt-dlp / ffmpeg manual path override + health check ----------------

const ytdlpStatusEl = document.getElementById("ytdlpStatus");
const ffmpegStatusEl = document.getElementById("ffmpegStatus");
const recheckBtn = document.getElementById("recheckBtn");

function setupBinaryOverride({
  overrideId, pathInputId, browseBtnId, fileInputId, hintId, storageKey, label,
  binaryName, extraDirsId, scanBtnId, resultsId,
}) {
  const overrideEl = document.getElementById(overrideId);
  const pathInput = document.getElementById(pathInputId);
  const browseBtn = document.getElementById(browseBtnId);
  const fileInput = document.getElementById(fileInputId);
  const hintEl = document.getElementById(hintId);
  const extraDirsEl = document.getElementById(extraDirsId);
  const scanBtn = document.getElementById(scanBtnId);
  const resultsEl = document.getElementById(resultsId);

  try {
    pathInput.value = localStorage.getItem(storageKey) || "";
    extraDirsEl.value = localStorage.getItem(storageKey + "-extra-dirs") || "";
  } catch (_) {}

  const save = () => {
    try {
      localStorage.setItem(storageKey, pathInput.value.trim());
    } catch (_) {}
  };
  extraDirsEl.addEventListener("change", () => {
    try {
      localStorage.setItem(storageKey + "-extra-dirs", extraDirsEl.value);
    } catch (_) {}
  });

  browseBtn.addEventListener("click", () => {
    browseForFile({
      filterLabel: label,
      filterPattern: `${binaryName}.exe;${binaryName}`,
      fallbackInput: fileInput,
      hintEl,
      onPicked: (filePath) => {
        pathInput.value = filePath;
        save();
        hintEl.hidden = true;
        checkHealth();
      },
    });
  });
  fileInput.addEventListener("change", () => {
    const f = fileInput.files[0];
    if (f && f.path) {
      pathInput.value = f.path;
      save();
      hintEl.hidden = true;
      checkHealth();
    } else {
      hintEl.hidden = false;
      hintEl.textContent = `You picked "${f?.name || "a file"}", but the browser never hands a page the real file path (that's a security rule, not a bug) — please paste the path to ${label} into the box above instead.`;
    }
  });
  pathInput.addEventListener("change", () => {
    save();
    checkHealth();
  });

  scanBtn.addEventListener("click", async () => {
    scanBtn.disabled = true;
    scanBtn.textContent = "Scanning…";
    resultsEl.innerHTML = "";
    try {
      const extraDirs = extraDirsEl.value
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      const params = new URLSearchParams({ name: binaryName, extra: JSON.stringify(extraDirs) });
      const res = await fetch(`/api/find-binary?${params}`);
      const { candidates, error } = await res.json();
      if (error) throw new Error(error);
      if (!candidates || candidates.length === 0) {
        resultsEl.textContent = "Nothing found. Try listing the folder it's installed in above, then Scan again.";
      } else {
        const working = candidates.find((c) => c.ok);
        candidates.forEach((c) => {
          const chip = document.createElement("button");
          chip.type = "button";
          chip.className = "format-chip " + (c.ok ? "candidate-ok" : "candidate-bad");
          chip.textContent = c.ok ? `✓ ${c.path}` : `✗ ${c.path}`;
          chip.title = c.ok
            ? "Verified working — click to use this one"
            : `Found this file, but running it failed: ${c.error || "unknown error"}`;
          chip.addEventListener("click", () => {
            pathInput.value = c.path;
            save();
            checkHealth();
          });
          resultsEl.appendChild(chip);
        });
        // If scan found exactly one verified-working candidate, use it
        // automatically instead of making the person guess among chips.
        if (working && candidates.filter((c) => c.ok).length === 1 && !pathInput.value.trim()) {
          pathInput.value = working.path;
          save();
          checkHealth();
        }
        if (!working) {
          const note = document.createElement("p");
          note.className = "hint";
          note.textContent =
            "None of the paths found actually ran successfully — hover a chip to see why. The real fix is usually to close your terminal completely and restart the server (see the note below).";
          resultsEl.appendChild(note);
        }
      }
    } catch (e) {
      resultsEl.textContent = `Scan failed: ${e.message}`;
    } finally {
      scanBtn.disabled = false;
      scanBtn.textContent = `Scan for ${binaryName}`;
    }
  });

  return {
    getPath: () => pathInput.value.trim(),
    setVisible: (missing) => {
      overrideEl.hidden = !missing;
    },
  };
}

const ytdlpOverride = setupBinaryOverride({
  overrideId: "ytdlpOverride",
  pathInputId: "ytdlpPathInput",
  browseBtnId: "ytdlpBrowseBtn",
  fileInputId: "ytdlpFileInput",
  hintId: "ytdlpBrowseHint",
  storageKey: "spooler-ytdlp-path",
  label: "yt-dlp(.exe)",
  binaryName: "yt-dlp",
  extraDirsId: "ytdlpExtraDirs",
  scanBtnId: "ytdlpScanBtn",
  resultsId: "ytdlpScanResults",
});
const ffmpegOverride = setupBinaryOverride({
  overrideId: "ffmpegOverride",
  pathInputId: "ffmpegPathInput",
  browseBtnId: "ffmpegBrowseBtn",
  fileInputId: "ffmpegFileInput",
  hintId: "ffmpegBrowseHint",
  storageKey: "spooler-ffmpeg-path",
  label: "ffmpeg(.exe)",
  binaryName: "ffmpeg",
  extraDirsId: "ffmpegExtraDirs",
  scanBtnId: "ffmpegScanBtn",
  resultsId: "ffmpegScanResults",
});

function getYtdlpPath() {
  return ytdlpOverride.getPath();
}
function getFfmpegPath() {
  return ffmpegOverride.getPath();
}

// ---- Custom download folder --------------------------------------------

const downloadDirInput = document.getElementById("downloadDirInput");
const downloadDirOpenBtn = document.getElementById("downloadDirOpenBtn");
const downloadDirHint = document.getElementById("downloadDirHint");
const defaultDirHint = document.getElementById("defaultDirHint");

let defaultDownloadDir = "";

try {
  downloadDirInput.value = localStorage.getItem("spooler-download-dir") || "";
} catch (_) {}

downloadDirInput.addEventListener("change", () => {
  try {
    localStorage.setItem("spooler-download-dir", downloadDirInput.value.trim());
  } catch (_) {}
});

function getDownloadDir() {
  return downloadDirInput.value.trim();
}

async function openInExplorer(absPath) {
  try {
    const res = await fetch("/api/open-folder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: absPath }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Couldn't open that folder.");
    return true;
  } catch (e) {
    return e.message || "Couldn't open that folder.";
  }
}

downloadDirOpenBtn.addEventListener("click", async () => {
  const target = getDownloadDir() || defaultDownloadDir;
  if (!target) return;
  downloadDirHint.hidden = true;
  const result = await openInExplorer(target);
  if (result !== true) {
    downloadDirHint.hidden = false;
    downloadDirHint.textContent = result;
  }
});

fetch("/api/config")
  .then((r) => r.json())
  .then((data) => {
    defaultDownloadDir = data.defaultDownloadDir;
    defaultDirHint.textContent = `Default: ${defaultDownloadDir}`;
  })
  .catch(() => {
    defaultDirHint.textContent = "Default: (couldn't reach the server)";
  });

recheckBtn.addEventListener("click", checkHealth);

// jobId -> { logEl, onDone } for the yt-dlp/ffmpeg update jobs below.
// Populated here, consumed by the WebSocket message handler further down —
// updates stream over the same jobId/subscribe mechanism download rows use,
// so a slow pip/winget step shows live output instead of a frozen button.
const updateJobs = new Map();

function runStreamedUpdate({ url, body, btn, label, logEl }) {
  btn.disabled = true;
  btn.textContent = "Updating…";
  logEl.hidden = false;
  logEl.textContent = "";
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  })
    .then((res) => res.json())
    .then(({ jobId, error }) => {
      if (error || !jobId) {
        logEl.textContent = `Couldn't start: ${error || "no job id returned"}`;
        btn.disabled = false;
        btn.textContent = label;
        return;
      }
      updateJobs.set(jobId, {
        logEl,
        onDone: (ok) => {
          btn.disabled = false;
          btn.textContent = label;
          if (ok) checkHealth();
        },
      });
      ws.send(JSON.stringify({ type: "subscribe", jobId }));
    })
    .catch((e) => {
      logEl.textContent = `Couldn't start: ${e.message}`;
      btn.disabled = false;
      btn.textContent = label;
    });
}

const updateYtdlpBtn = document.getElementById("updateYtdlpBtn");
const updateYtdlpLog = document.getElementById("updateYtdlpLog");

updateYtdlpBtn.addEventListener("click", () => {
  runStreamedUpdate({
    url: "/api/update-ytdlp",
    body: { ytdlpPath: getYtdlpPath() },
    btn: updateYtdlpBtn,
    label: "Update yt-dlp",
    logEl: updateYtdlpLog,
  });
});

const updateFfmpegBtn = document.getElementById("updateFfmpegBtn");
const updateFfmpegLog = document.getElementById("updateFfmpegLog");

updateFfmpegBtn.addEventListener("click", () => {
  runStreamedUpdate({
    url: "/api/update-ffmpeg",
    btn: updateFfmpegBtn,
    label: "Update ffmpeg",
    logEl: updateFfmpegLog,
  });
});

let lastPathSeen = "";

const ytdlpErrorEl = document.getElementById("ytdlpErrorDetail");
const ffmpegErrorEl = document.getElementById("ffmpegErrorDetail");

async function checkHealth() {
  ytdlpStatusEl.textContent = "yt-dlp: checking…";
  ffmpegStatusEl.textContent = "ffmpeg: checking…";
  ytdlpStatusEl.className = "health-pill";
  ffmpegStatusEl.className = "health-pill";
  ytdlpErrorEl.hidden = true;
  ffmpegErrorEl.hidden = true;

  try {
    const params = new URLSearchParams();
    const ytdlpPath = getYtdlpPath();
    const ffmpegPath = getFfmpegPath();
    if (ytdlpPath) params.set("ytdlpPath", ytdlpPath);
    if (ffmpegPath) params.set("ffmpegPath", ffmpegPath);
    const qs = params.toString() ? `?${params}` : "";
    const res = await fetch(`/api/health${qs}`);
    const { ytdlp, ytdlpError, ffmpeg, ffmpegError, pathSeen } = await res.json();
    lastPathSeen = pathSeen || "(empty)";

    ytdlpStatusEl.textContent = ytdlp ? "yt-dlp: found" : "yt-dlp: missing";
    ytdlpStatusEl.classList.add(ytdlp ? "ok" : "bad");
    ytdlpOverride.setVisible(!ytdlp);
    if (!ytdlp && ytdlpError) {
      ytdlpErrorEl.hidden = false;
      ytdlpErrorEl.textContent = `Reason: ${ytdlpError}`;
    }

    ffmpegStatusEl.textContent = ffmpeg ? "ffmpeg: found" : "ffmpeg: missing";
    ffmpegStatusEl.classList.add(ffmpeg ? "ok" : "bad");
    ffmpegOverride.setVisible(!ffmpeg);
    if (!ffmpeg && ffmpegError) {
      ffmpegErrorEl.hidden = false;
      ffmpegErrorEl.textContent = `Reason: ${ffmpegError}`;
    }
  } catch (_) {
    ytdlpStatusEl.textContent = "yt-dlp: couldn't check";
    ffmpegStatusEl.textContent = "ffmpeg: couldn't check";
  }
}

function setupPathDebug(buttonId, preId) {
  const btn = document.getElementById(buttonId);
  const pre = document.getElementById(preId);
  btn.addEventListener("click", () => {
    pre.hidden = !pre.hidden;
    if (!pre.hidden) {
      pre.textContent =
        "This is the PATH environment variable the already-running server " +
        "process sees. If the folder holding ffmpeg/yt-dlp isn't listed here " +
        "(even though a fresh terminal finds them fine), the server process " +
        "itself still has to be restarted — fully close the terminal/window " +
        "running \"npm start\" and run it again in a brand-new terminal " +
        "opened after you installed them, then click Recheck.\n\n" + lastPathSeen;
    }
  });
}
setupPathDebug("ytdlpPathDebugBtn", "ytdlpPathDebug");
setupPathDebug("ffmpegPathDebugBtn", "ffmpegPathDebug");

checkHealth();

// ---- WebSocket for progress --------------------------------------------

const ws = new WebSocket(`${location.origin.replace("http", "ws")}/ws`);
const rowsByJob = new Map();

ws.addEventListener("message", (ev) => {
  const msg = JSON.parse(ev.data);

  const updateJob = updateJobs.get(msg.jobId);
  if (updateJob) {
    if (msg.type === "update-log") {
      updateJob.logEl.textContent += msg.text;
      updateJob.logEl.scrollTop = updateJob.logEl.scrollHeight;
    } else if (msg.type === "update-done") {
      updateJobs.delete(msg.jobId);
      updateJob.onDone(msg.ok);
    }
    return;
  }

  const row = rowsByJob.get(msg.jobId);
  if (!row) return;

  if (msg.type === "progress") {
    row.el.classList.remove("error");
    row.meter.classList.remove("indeterminate");
    row.fill.style.width = `${msg.percent}%`;
    row.stats.textContent = `${msg.percent.toFixed(1)}%  ·  ${msg.speed}  ·  ETA ${msg.eta}  ·  ${msg.totalSize}`;
  } else if (msg.type === "playlist-item") {
    row.status.textContent = `Item ${msg.index} of ${msg.total}`;
  } else if (msg.type === "file") {
    row.filename.textContent = msg.filename;
    row.currentFile = msg.filename;
  } else if (msg.type === "status") {
    row.status.textContent = msg.status;
    if (msg.busy) {
      row.meter.classList.add("indeterminate");
      row.stats.textContent = msg.status;
    }
  } else if (msg.type === "done") {
    row.meter.classList.remove("indeterminate");
    row.el.classList.add("done");
    row.status.textContent = "Done";
    row.stats.textContent = "100%";
    row.stopBtn.hidden = true;
    row.cancelBtn.hidden = true;
    row.resumeBtn.hidden = true;
    if (msg.dir) {
      const explorerBtn = document.createElement("button");
      explorerBtn.type = "button";
      explorerBtn.className = "select-link";
      explorerBtn.textContent = "Open in File Explorer";
      explorerBtn.addEventListener("click", () => openInExplorer(msg.dir));

      const browseLink = document.createElement("a");
      browseLink.className = "dl-link";
      browseLink.href = `/browse?path=${encodeURIComponent(msg.dir)}`;
      browseLink.target = "_blank";
      browseLink.rel = "noopener";
      browseLink.textContent = "View in browser →";

      const linkRow = document.createElement("div");
      linkRow.className = "queue-controls";
      linkRow.appendChild(explorerBtn);
      linkRow.appendChild(browseLink);
      row.el.appendChild(linkRow);
    }
  } else if (msg.type === "stopped") {
    row.meter.classList.remove("indeterminate");
    row.el.classList.add("stopped");
    row.status.textContent = "Stopped — click Resume to continue from where it left off";
    row.stopBtn.hidden = true;
    row.cancelBtn.hidden = true;
    row.resumeBtn.hidden = false;
    row.resumeBtn.textContent = "Resume";
  } else if (msg.type === "cancelled") {
    row.meter.classList.remove("indeterminate");
    row.el.classList.add("stopped");
    row.status.textContent = "Cancelled — partial file removed. Click Retry to start over.";
    row.stopBtn.hidden = true;
    row.cancelBtn.hidden = true;
    row.resumeBtn.hidden = false;
    row.resumeBtn.textContent = "Retry";
  } else if (msg.type === "error") {
    row.meter.classList.remove("indeterminate");
    row.el.classList.add("error");
    row.status.classList.add("error");
    row.status.textContent = `Error: ${msg.message.slice(0, 300)}`;
    row.stopBtn.hidden = true;
    row.cancelBtn.hidden = true;
    row.resumeBtn.hidden = false;
    row.resumeBtn.textContent = "Retry";
  }
});

// ---- Resolve URL ---------------------------------------------------------

resolveForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const url = urlInput.value.trim();
  if (!url) return;

  resolveBtn.disabled = true;
  resolveStatus.textContent = "Reading metadata…";
  resolveStatus.classList.remove("error");
  resultPanel.hidden = true;

  try {
    const res = await fetch("/api/resolve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url,
        proxy: getProxyConfig(),
        ffmpegPath: getFfmpegPath(),
        ytdlpPath: getYtdlpPath(),
        cookies: getCookieConfig(),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to resolve URL");

    lastResolved = { ...data, url };
    resolveStatus.textContent = "";
    renderResult(lastResolved);
  } catch (err) {
    resolveStatus.textContent = err.message;
    resolveStatus.classList.add("error");
  } finally {
    resolveBtn.disabled = false;
  }
});

function bytesToSize(bytes) {
  if (!bytes) return "";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(1)}${units[i]}`;
}

function renderResult(data) {
  resultPanel.hidden = false;
  resultPanel.innerHTML = "";

  const head = document.createElement("div");
  head.className = "result-head";

  if (data.kind === "video" && data.thumbnail) {
    const img = document.createElement("img");
    img.className = "result-thumb";
    img.src = data.thumbnail;
    head.appendChild(img);
  }

  const info = document.createElement("div");
  const title = document.createElement("p");
  title.className = "result-title";
  title.textContent = data.title;
  info.appendChild(title);

  const meta = document.createElement("p");
  meta.className = "result-meta";
  if (data.kind === "collection") {
    meta.textContent = `${data.uploader ? data.uploader + " · " : ""}${data.count} videos in this playlist/channel`;
  } else {
    meta.textContent = `${data.uploader ? data.uploader + " · " : ""}${
      data.duration ? Math.round(data.duration / 60) + " min" : ""
    }`;
  }
  info.appendChild(meta);
  head.appendChild(info);
  resultPanel.appendChild(head);

  if (data.kind === "collection") {
    checkedIndices = new Set(data.entries.map((_, i) => i + 1)); // default: all checked

    const listLabel = document.createElement("p");
    listLabel.className = "section-label";
    listLabel.textContent = `Videos (${data.entries.length})`;
    resultPanel.appendChild(listLabel);

    const selectRow = document.createElement("div");
    selectRow.className = "select-row";
    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = "select-link";
    allBtn.textContent = "Select all";
    const noneBtn = document.createElement("button");
    noneBtn.type = "button";
    noneBtn.className = "select-link";
    noneBtn.textContent = "Select none";
    const countLabel = document.createElement("span");
    countLabel.className = "select-count";
    selectRow.appendChild(allBtn);
    selectRow.appendChild(noneBtn);
    selectRow.appendChild(countLabel);
    resultPanel.appendChild(selectRow);

    const list = document.createElement("div");
    list.className = "video-list";

    function updateCount() {
      countLabel.textContent = `${checkedIndices.size} of ${data.entries.length} selected`;
    }

    data.entries.forEach((entry, i) => {
      const idx = i + 1;
      const row = document.createElement("label");
      row.className = "video-row";

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = true;
      cb.addEventListener("change", () => {
        if (cb.checked) checkedIndices.add(idx);
        else checkedIndices.delete(idx);
        updateCount();
      });

      const title = document.createElement("span");
      title.textContent = entry.title || `Video ${idx}`;

      row.appendChild(cb);
      row.appendChild(title);
      list.appendChild(row);
    });

    allBtn.addEventListener("click", () => {
      checkedIndices = new Set(data.entries.map((_, i) => i + 1));
      list.querySelectorAll("input[type=checkbox]").forEach((cb) => (cb.checked = true));
      updateCount();
    });
    noneBtn.addEventListener("click", () => {
      checkedIndices.clear();
      list.querySelectorAll("input[type=checkbox]").forEach((cb) => (cb.checked = false));
      updateCount();
    });

    updateCount();
    resultPanel.appendChild(list);
  }

  // Mode toggle: pick MP3 or Video first, then its quality, then press Start.
  selectedDownloadMode = "video";
  selectedMp3Quality = "0";

  const modeLabel = document.createElement("p");
  modeLabel.className = "section-label";
  modeLabel.textContent = "Download as";
  resultPanel.appendChild(modeLabel);

  const modeGrid = document.createElement("div");
  modeGrid.className = "format-grid";
  const videoModeChip = document.createElement("button");
  videoModeChip.type = "button";
  videoModeChip.className = "format-chip selected";
  videoModeChip.textContent = "Video";
  const mp3ModeChip = document.createElement("button");
  mp3ModeChip.type = "button";
  mp3ModeChip.className = "format-chip";
  mp3ModeChip.textContent = "MP3";
  modeGrid.appendChild(videoModeChip);
  modeGrid.appendChild(mp3ModeChip);
  resultPanel.appendChild(modeGrid);

  // Video quality section
  const qLabel = document.createElement("p");
  qLabel.className = "section-label";
  qLabel.textContent = data.kind === "video" ? "Video quality (available for this video)" : "Video quality cap (applies to whole playlist)";
  resultPanel.appendChild(qLabel);

  const grid = document.createElement("div");
  grid.className = "format-grid";

  if (data.kind === "video") {
    selectedFormatId = data.formats[0]?.format_id || null;
    data.formats.forEach((f, idx) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "format-chip" + (idx === 0 ? " selected" : "");
      chip.textContent = `${f.height}p${f.fps > 30 ? f.fps : ""} ${f.ext}${
        f.filesize ? " · " + bytesToSize(f.filesize) : ""
      }`;
      chip.addEventListener("click", () => {
        selectedFormatId = f.format_id;
        grid.querySelectorAll(".format-chip").forEach((c) => c.classList.remove("selected"));
        chip.classList.add("selected");
      });
      grid.appendChild(chip);
    });
  } else {
    selectedHeightCap = 1080;
    [2160, 1440, 1080, 720, 480, 360].forEach((cap) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "format-chip" + (cap === 1080 ? " selected" : "");
      chip.textContent = `≤ ${cap}p`;
      chip.addEventListener("click", () => {
        selectedHeightCap = cap;
        grid.querySelectorAll(".format-chip").forEach((c) => c.classList.remove("selected"));
        chip.classList.add("selected");
      });
      grid.appendChild(chip);
    });
  }
  resultPanel.appendChild(grid);

  // MP3 quality section (hidden until MP3 mode is chosen)
  const mp3Label = document.createElement("p");
  mp3Label.className = "section-label";
  mp3Label.textContent = "MP3 quality";
  mp3Label.hidden = true;
  resultPanel.appendChild(mp3Label);

  const mp3Grid = document.createElement("div");
  mp3Grid.className = "format-grid";
  mp3Grid.hidden = true;
  MP3_QUALITIES.forEach((q, idx) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "format-chip" + (idx === 0 ? " selected" : "");
    chip.textContent = q.label;
    chip.addEventListener("click", () => {
      selectedMp3Quality = q.value;
      mp3Grid.querySelectorAll(".format-chip").forEach((c) => c.classList.remove("selected"));
      chip.classList.add("selected");
    });
    mp3Grid.appendChild(chip);
  });
  resultPanel.appendChild(mp3Grid);

  function setMode(mode) {
    selectedDownloadMode = mode;
    videoModeChip.classList.toggle("selected", mode === "video");
    mp3ModeChip.classList.toggle("selected", mode === "audio");
    qLabel.hidden = mode !== "video";
    grid.hidden = mode !== "video";
    mp3Label.hidden = mode !== "audio";
    mp3Grid.hidden = mode !== "audio";
  }
  videoModeChip.addEventListener("click", () => setMode("video"));
  mp3ModeChip.addEventListener("click", () => setMode("audio"));

  const actions = document.createElement("div");
  actions.className = "action-row";

  const startBtn = document.createElement("button");
  startBtn.className = "primary";
  startBtn.textContent = "Start Download";
  startBtn.addEventListener("click", () => startDownload(selectedDownloadMode));

  actions.appendChild(startBtn);
  resultPanel.appendChild(actions);
}

// ---- Kick off a download, register a queue row ---------------------------

async function startDownload(mode) {
  if (!lastResolved) return;
  const isCollection = lastResolved.kind === "collection";

  if (isCollection && checkedIndices.size === 0) {
    resolveStatus.textContent = "Pick at least one video from the list first.";
    resolveStatus.classList.add("error");
    return;
  }

  const body = {
    url: lastResolved.url,
    mode,
    isCollection,
    proxy: getProxyConfig(),
    ffmpegPath: getFfmpegPath(),
    ytdlpPath: getYtdlpPath(),
    downloadDir: getDownloadDir(),
    cookies: getCookieConfig(),
  };
  if (isCollection) body.selectedIndices = Array.from(checkedIndices).sort((a, b) => a - b);
  if (mode === "video") {
    if (isCollection) body.heightCap = selectedHeightCap;
    else body.formatId = selectedFormatId;
  }
  if (mode === "audio") body.audioQuality = selectedMp3Quality;

  const res = await fetch("/api/download", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const { jobId, error } = await res.json();
  if (error) {
    resolveStatus.textContent = error;
    resolveStatus.classList.add("error");
    return;
  }

  ws.send(JSON.stringify({ type: "subscribe", jobId }));
  addQueueRow(jobId, lastResolved, mode, isCollection, body);
}

function addQueueRow(jobId, data, mode, isCollection, originalBody) {
  queueEmpty.hidden = true;
  queueEmpty.style.display = "none";

  const el = document.createElement("div");
  el.className = "queue-item";

  const top = document.createElement("div");
  top.className = "queue-item-top";

  const filename = document.createElement("span");
  filename.className = "queue-filename";
  filename.textContent = `${data.title} (${mode === "audio" ? "mp3" : "video"})`;

  const stats = document.createElement("span");
  stats.className = "queue-stats";
  stats.textContent = "Starting…";

  top.appendChild(filename);
  top.appendChild(stats);
  el.appendChild(top);

  const meter = document.createElement("div");
  meter.className = "meter";
  const fill = document.createElement("div");
  fill.className = "meter-fill";
  meter.appendChild(fill);
  el.appendChild(meter);

  const status = document.createElement("div");
  status.className = "queue-status";
  el.appendChild(status);

  const controls = document.createElement("div");
  controls.className = "queue-controls";

  // Stop = pause (keep the partial file, Resume continues it).
  const stopBtn = document.createElement("button");
  stopBtn.type = "button";
  stopBtn.className = "secondary small";
  stopBtn.textContent = "Stop";

  // Cancel = abort and discard the partial file (Retry starts clean).
  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "secondary small danger";
  cancelBtn.textContent = "Cancel";

  // Re-labeled to "Resume" or "Retry" depending on how the job stopped — see
  // the "stopped" / "cancelled" / "error" branches of the WebSocket handler
  // above. Same re-issue-the-download action either way.
  const resumeBtn = document.createElement("button");
  resumeBtn.type = "button";
  resumeBtn.className = "secondary small";
  resumeBtn.textContent = "Resume";
  resumeBtn.hidden = true;

  controls.appendChild(stopBtn);
  controls.appendChild(cancelBtn);
  controls.appendChild(resumeBtn);
  el.appendChild(controls);

  queueList.prepend(el);

  const row = {
    el,
    filename,
    stats,
    meter,
    fill,
    status,
    jobId,
    originalBody,
    stopBtn,
    cancelBtn,
    resumeBtn,
  };

  async function sendStop(mode) {
    stopBtn.disabled = true;
    cancelBtn.disabled = true;
    try {
      await fetch("/api/stop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: row.jobId, mode }),
      });
    } finally {
      stopBtn.disabled = false;
      cancelBtn.disabled = false;
    }
  }

  stopBtn.addEventListener("click", () => sendStop("pause"));
  cancelBtn.addEventListener("click", () => sendStop("cancel"));

  resumeBtn.addEventListener("click", async () => {
    resumeBtn.disabled = true;
    row.el.classList.remove("error", "done", "stopped");
    row.status.classList.remove("error");
    row.status.textContent = "Resuming…";
    try {
      const res = await fetch("/api/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(row.originalBody),
      });
      const { jobId: newJobId, error } = await res.json();
      if (error) {
        row.status.textContent = error;
        row.status.classList.add("error");
        return;
      }
      rowsByJob.delete(row.jobId);
      row.jobId = newJobId;
      rowsByJob.set(newJobId, row);
      ws.send(JSON.stringify({ type: "subscribe", jobId: newJobId }));
      resumeBtn.hidden = true;
      stopBtn.hidden = false;
      cancelBtn.hidden = false;
    } finally {
      resumeBtn.disabled = false;
    }
  });

  rowsByJob.set(jobId, row);
}
