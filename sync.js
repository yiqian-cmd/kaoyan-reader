/* ============================================================
   词境 · 背词进度与阅读历史云同步
   通过 GitHub Gist 在手机 / 电脑之间同步背词进度和阅读历史。
   不上传 API Key、模型设置。
   ============================================================ */
(function () {
  "use strict";

  const CORE = window.CIJING_SYNC_CORE;
  const STORE_KEY = "cijing.sync.v1";
  const SYNC_FILE = "cijing-study-sync.json";
  const GIST_DESC = "词境 · 红宝书背词进度（自动生成，勿手动修改）";
  const API_ROOT = "https://api.github.com";
  const $ = function (sel) { return document.querySelector(sel); };

  let cfg = loadConfig();
  let status = { kind: "idle", text: "" };
  let syncing = false;
  let applying = false;
  let retryPending = false;
  let debounceTimer = null;
  let lastSyncStart = 0;
  let modalEls = null;

  function makeId() {
    try {
      if (window.crypto && typeof window.crypto.getRandomValues === "function") {
        const bytes = new Uint8Array(8);
        window.crypto.getRandomValues(bytes);
        return "d" + Array.prototype.map.call(bytes, function (b) {
          return ("0" + b.toString(16)).slice(-2);
        }).join("");
      }
    } catch (err) { /* fall through */ }
    return "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  function loadConfig() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || "null"); } catch (err) { raw = null; }
    const conf = Object.assign(
      { token: "", gistId: "", lastSyncAt: 0, lastError: "", deviceId: "" },
      raw && typeof raw === "object" ? raw : {}
    );
    if (!conf.deviceId) conf.deviceId = makeId();
    conf.token = String(conf.token || "").trim();
    conf.gistId = String(conf.gistId || "").trim();
    return conf;
  }

  function saveConfig() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(cfg)); } catch (err) { /* ignore */ }
  }

  function pad(n) { return String(n).padStart(2, "0"); }

  function timeLabel(ms) {
    if (!ms) return "";
    const d = new Date(ms);
    if (isNaN(d.getTime())) return "";
    const hm = pad(d.getHours()) + ":" + pad(d.getMinutes());
    const now = new Date();
    if (d.toDateString() === now.toDateString()) return hm;
    return (d.getMonth() + 1) + "/" + d.getDate() + " " + hm;
  }

  function readStudy() {
    const study = window.CIJING_STUDY;
    if (!study || typeof study.exportState !== "function") return null;
    return study.exportState();
  }

  function readHistory() {
    const ci = window.CIJING;
    if (!ci || typeof ci.getHistoryState !== "function") {
      return { history: [], deleted: {}, clearedAt: 0 };
    }
    const snapshot = ci.getHistoryState() || {};
    return {
      history: Array.isArray(snapshot.history) ? snapshot.history : [],
      deleted: snapshot.deleted && typeof snapshot.deleted === "object" && !Array.isArray(snapshot.deleted) ? snapshot.deleted : {},
      clearedAt: Number(snapshot.clearedAt) || 0
    };
  }

  /* ---------- GitHub API ---------- */

  async function gh(path, options) {
    const opts = options || {};
    const headers = {
      "Accept": "application/vnd.github+json",
      "Authorization": "Bearer " + cfg.token
    };
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetch(API_ROOT + path, {
      method: opts.method || "GET",
      headers: headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      cache: "no-store"
    });
    let text = "";
    try { text = await res.text(); } catch (err) { text = ""; }
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch (err) { data = null; }
    }
    if (!res.ok) {
      const error = new Error((data && data.message) || text || ("HTTP " + res.status));
      error.status = res.status;
      throw error;
    }
    return data;
  }

  async function findGistByFile() {
    for (let page = 1; page <= 5; page++) {
      const list = await gh("/gists?per_page=100&page=" + page);
      if (!Array.isArray(list) || !list.length) break;
      for (let i = 0; i < list.length; i++) {
        const gist = list[i];
        if (gist && gist.files && Object.prototype.hasOwnProperty.call(gist.files, SYNC_FILE)) return gist;
      }
      if (list.length < 100) break;
    }
    return null;
  }

  async function resolveGist() {
    if (cfg.gistId) {
      try {
        return await gh("/gists/" + encodeURIComponent(cfg.gistId));
      } catch (err) {
        if (err.status === 404) {
          cfg.gistId = "";
          saveConfig();
        } else {
          throw err;
        }
      }
    }
    const found = await findGistByFile();
    if (found) {
      cfg.gistId = found.id;
      saveConfig();
      // 列表接口不保证带完整文件内容，拿到 ID 后再取一次详情
      return await gh("/gists/" + encodeURIComponent(found.id));
    }
    return null;
  }

  async function readRemoteData(gist) {
    if (!gist) return null;
    const file = gist.files && gist.files[SYNC_FILE];
    if (!file) return null;
    let content = typeof file.content === "string" ? file.content : "";
    if (file.truncated || !content) {
      if (!file.raw_url) throw new Error("云端进度文件不完整，且无法获取原始内容");
      const res = await fetch(file.raw_url, { cache: "no-store" });
      if (!res.ok) throw new Error("读取云端进度失败（HTTP " + res.status + "）");
      content = await res.text();
    }
    let data = null;
    try { data = JSON.parse(content); } catch (err) {
      throw new Error("云端进度不是合法 JSON，已停止同步以保护本地数据");
    }
    if (!data || typeof data !== "object") return null;
    const emptyHistory = { history: [], deleted: {}, clearedAt: 0 };
    if (data.study && typeof data.study === "object") {
      return {
        study: data.study,
        historyState: {
          history: Array.isArray(data.history) ? data.history : [],
          deleted: data.historyDeleted && typeof data.historyDeleted === "object" && !Array.isArray(data.historyDeleted) ? data.historyDeleted : {},
          clearedAt: Number(data.historyClearedAt) || 0
        }
      };
    }
    if (data.plan || data.progress) return { study: data, historyState: emptyHistory };
    return null;
  }

  async function writeRemoteData(gistId, study, historyState) {
    const envelope = {
      version: 2,
      updatedAt: Date.now(),
      deviceId: cfg.deviceId,
      study: study,
      history: historyState.history,
      historyDeleted: historyState.deleted,
      historyClearedAt: historyState.clearedAt
    };
    const files = {};
    files[SYNC_FILE] = { content: JSON.stringify(envelope) };
    if (!gistId) {
      const created = await gh("/gists", {
        method: "POST",
        body: { description: GIST_DESC, public: false, files: files }
      });
      if (!created || !created.id) throw new Error("创建 Gist 失败");
      return created.id;
    }
    await gh("/gists/" + encodeURIComponent(gistId), {
      method: "PATCH",
      body: { files: files }
    });
    return gistId;
  }

  /* ---------- sync ---------- */

  function friendlyError(err) {
    const code = err && err.status;
    const message = String((err && err.message) || "");
    if (code === 401) return "GitHub Token 无效或已过期";
    if (code === 403) {
      if (/rate limit/i.test(message)) return "GitHub API 请求过于频繁，请稍后再试";
      return "Token 没有 gist 权限，或 GitHub 拒绝了请求";
    }
    if (code === 404) return "找不到 Gist，请检查 Gist ID";
    if (code === 422) return "GitHub 拒绝写入，请确认 Token 有 gist 读写权限";
    if (/Failed to fetch|NetworkError|Load failed|fetch/i.test(message)) return "无法连接 GitHub，请检查网络";
    return message || "未知错误";
  }

  async function runSync(options) {
    const opts = options || {};
    if (!cfg.token) {
      if (opts.manual) openSyncModal();
      return { ok: false, skipped: true };
    }
    if (syncing) {
      retryPending = true;
      return { ok: false, busy: true };
    }
    syncing = true;
    lastSyncStart = Date.now();
    setStatus("syncing", "正在与 GitHub 同步…");
    try {
      const localStudy = readStudy();
      if (!localStudy) throw new Error("背词模块还没有准备好，请稍后再试");
      const localHistory = readHistory();
      const gist = await resolveGist();
      const remote = gist ? await readRemoteData(gist) : null;
      const remoteStudy = remote ? remote.study : null;
      const remoteHistory = remote ? remote.historyState : { history: [], deleted: {}, clearedAt: 0 };
      const mergedStudy = CORE.mergeStates(localStudy, remoteStudy);
      const mergedHistory = CORE.mergeHistoryStates(localHistory, remoteHistory);
      const localStudyChanged = CORE.stableStringify(localStudy) !== CORE.stableStringify(mergedStudy);
      const localHistoryChanged = CORE.stableStringify(localHistory) !== CORE.stableStringify(mergedHistory);
      const remoteStudyChanged = !gist || !remoteStudy || CORE.stableStringify(remoteStudy) !== CORE.stableStringify(mergedStudy);
      const remoteHistoryChanged = !gist || !remote || CORE.stableStringify(remoteHistory) !== CORE.stableStringify(mergedHistory);
      if (localStudyChanged) {
        applying = true;
        try {
          window.CIJING_STUDY.importState(mergedStudy);
        } finally {
          applying = false;
        }
      }
      if (localHistoryChanged && window.CIJING && typeof window.CIJING.applyHistoryState === "function") {
        applying = true;
        try {
          window.CIJING.applyHistoryState(mergedHistory);
        } finally {
          applying = false;
        }
      }
      let gistId = gist ? gist.id : "";
      if (remoteStudyChanged || remoteHistoryChanged) {
        gistId = await writeRemoteData(gistId, mergedStudy, mergedHistory);
        cfg.gistId = gistId;
      } else if (gistId && cfg.gistId !== gistId) {
        cfg.gistId = gistId;
      }
      cfg.lastSyncAt = Date.now();
      cfg.lastError = "";
      saveConfig();
      setStatus("ok", "已同步 · " + timeLabel(cfg.lastSyncAt));
      if (opts.manual && window.CIJING && typeof window.CIJING.toast === "function") {
        window.CIJING.toast("云同步完成");
      }
      return { ok: true };
    } catch (err) {
      const message = friendlyError(err);
      cfg.lastError = message;
      saveConfig();
      setStatus("bad", "同步失败：" + message);
      if (opts.manual && window.CIJING && typeof window.CIJING.toast === "function") {
        window.CIJING.toast("同步失败：" + message, "error");
      }
      return { ok: false, error: message };
    } finally {
      syncing = false;
      renderStatus();
      if (retryPending) {
        retryPending = false;
        schedule(1800);
      }
    }
  }

  function schedule(delay) {
    if (!cfg.token) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function () {
      debounceTimer = null;
      runSync();
    }, delay == null ? 2200 : delay);
  }

  /* ---------- UI ---------- */

  function setStatus(kind, text) {
    status = { kind: kind, text: text };
    renderStatus();
  }

  function statusText() {
    if (status.kind === "syncing") return status.text;
    if (status.kind === "ok") return status.text;
    if (status.kind === "bad") return status.text;
    if (!cfg.token) return "未开启云同步。填写 GitHub Token 后点「保存并同步」。";
    if (cfg.lastSyncAt) return "已开启 · 上次同步 " + timeLabel(cfg.lastSyncAt);
    return "已开启，等待同步。";
  }

  function renderStatus() {
    if (modalEls) {
      const cls = status.kind === "ok" ? " ok" : status.kind === "bad" ? " bad" : "";
      modalEls.status.className = "conn-status" + cls;
      modalEls.status.textContent = statusText();
      if (document.activeElement !== modalEls.gistId) modalEls.gistId.value = cfg.gistId || "";
      modalEls.save.disabled = syncing;
      modalEls.disconnect.disabled = syncing || !cfg.token;
      modalEls.syncNow.disabled = syncing || !cfg.token;
    }
    const summary = document.getElementById("syncPlanSummary");
    if (summary) {
      if (!cfg.token) {
        summary.textContent = "未开启。开启后手机和电脑可以各自背词、读文章，背词进度和阅读历史自动合并（不含 API Key）。";
      } else if (status.kind === "syncing") {
        summary.textContent = "正在同步背词进度和阅读历史…";
      } else if (status.kind === "bad") {
        summary.textContent = "同步异常：" + (cfg.lastError || "请打开同步设置查看");
      } else {
        summary.textContent = "已开启 · 上次同步 " + (timeLabel(cfg.lastSyncAt) || "—");
      }
    }
    const planNow = document.getElementById("syncPlanNow");
    if (planNow) planNow.disabled = syncing || !cfg.token;
    const planOpen = document.getElementById("syncPlanOpen");
    if (planOpen) planOpen.disabled = syncing;
  }

  function openSyncModal() {
    if (!modalEls) return;
    document.querySelectorAll(".modal").forEach(function (m) { m.hidden = true; });
    modalEls.modal.hidden = false;
    document.body.classList.add("modal-open");
    modalEls.token.value = cfg.token || "";
    modalEls.token.type = "password";
    if (modalEls.toggle) modalEls.toggle.textContent = "显示";
    modalEls.gistId.value = cfg.gistId || "";
    renderStatus();
  }

  function closeSyncModal() {
    if (!modalEls) return;
    modalEls.modal.hidden = true;
    const anyOpen = Array.prototype.some.call(document.querySelectorAll(".modal"), function (m) {
      return !m.hidden;
    });
    if (!anyOpen) document.body.classList.remove("modal-open");
  }

  function saveAndSync() {
    const token = modalEls.token.value.trim();
    const gistId = modalEls.gistId.value.trim();
    if (!token) {
      modalEls.status.className = "conn-status bad";
      modalEls.status.textContent = "请先填写 GitHub Token。";
      modalEls.token.focus();
      return;
    }
    const tokenChanged = token !== cfg.token;
    cfg.token = token;
    cfg.gistId = gistId;
    if (tokenChanged) {
      cfg.lastSyncAt = 0;
      cfg.lastError = "";
    }
    saveConfig();
    status = { kind: "idle", text: "" };
    renderStatus();
    runSync({ manual: true });
  }

  function disconnectSync() {
    if (!window.confirm("断开云同步？本地背词进度会保留，云端 Gist 不会被删除。")) return;
    cfg.token = "";
    cfg.gistId = "";
    cfg.lastSyncAt = 0;
    cfg.lastError = "";
    saveConfig();
    if (modalEls) {
      modalEls.token.value = "";
      modalEls.gistId.value = "";
    }
    setStatus("idle", "");
    if (window.CIJING && typeof window.CIJING.toast === "function") {
      window.CIJING.toast("已断开云同步");
    }
  }

  function init() {
    modalEls = {
      modal: document.getElementById("syncModal"),
      token: document.getElementById("syncToken"),
      gistId: document.getElementById("syncGistId"),
      toggle: document.getElementById("toggleSyncToken"),
      status: document.getElementById("syncStatus"),
      save: document.getElementById("syncSave"),
      disconnect: document.getElementById("syncDisconnect"),
      syncNow: document.getElementById("syncNow")
    };
    if (!modalEls.modal || !modalEls.token) return;

    if (modalEls.toggle) {
      modalEls.toggle.addEventListener("click", function () {
        const show = modalEls.token.type === "password";
        modalEls.token.type = show ? "text" : "password";
        modalEls.toggle.textContent = show ? "隐藏" : "显示";
      });
    }
    modalEls.save.addEventListener("click", saveAndSync);
    modalEls.disconnect.addEventListener("click", disconnectSync);
    modalEls.syncNow.addEventListener("click", function () { runSync({ manual: true }); });
    modalEls.token.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); saveAndSync(); }
    });

    const openBtn = document.getElementById("syncPlanOpen");
    if (openBtn) openBtn.addEventListener("click", openSyncModal);
    const planNow = document.getElementById("syncPlanNow");
    if (planNow) {
      planNow.addEventListener("click", function () {
        if (!cfg.token) openSyncModal();
        else runSync({ manual: true });
      });
    }
    const planModal = document.getElementById("planModal");
    if (planModal) {
      // 打开计划弹窗时刷新同步状态文字（状态文字本身也会在同步前后更新）
      planModal.addEventListener("click", function (e) {
        if (e.target === planModal) renderStatus();
      });
    }

    window.addEventListener("cijing:studychange", function () {
      if (applying || !cfg.token) return;
      schedule(2200);
    });
    window.addEventListener("cijing:historychange", function () {
      if (applying || !cfg.token) return;
      schedule(2200);
    });
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState !== "visible" || !cfg.token) return;
      if (Date.now() - lastSyncStart < 15000) return;
      schedule(500);
    });
    window.addEventListener("online", function () {
      if (cfg.token) schedule(700);
    });

    if (cfg.token) {
      if (cfg.lastError) setStatus("bad", "上次同步失败：" + cfg.lastError);
      else if (cfg.lastSyncAt) setStatus("ok", "已同步 · " + timeLabel(cfg.lastSyncAt));
      else setStatus("idle", "");
      schedule(900);
    } else {
      setStatus("idle", "");
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  window.CIJING_SYNC = {
    syncNow: function () { return runSync({ manual: true }); },
    openSettings: openSyncModal,
    get config() { return cfg; }
  };
})();
