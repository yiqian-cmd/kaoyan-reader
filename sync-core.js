/* ============================================================
   词境 · 云同步合并逻辑（纯函数，可在浏览器和 Node 中共用）
   ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CIJING_SYNC_CORE = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const DEFAULT_PLAN = {
    dailyNew: 100,
    intervals: [1, 2, 4, 7, 15, 30],
    order: "book",
    scopes: ["必考词", "基础词"],
    spelling: false,
    speak: true
  };

  function clone(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function isObject(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
  }

  function stableStringify(value) {
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) return "[" + value.map(stableStringify).join(",") + "]";
    const keys = Object.keys(value).sort();
    return "{" + keys.map(function (key) {
      return JSON.stringify(key) + ":" + stableStringify(value[key]);
    }).join(",") + "}";
  }

  function normalizePlan(raw) {
    const plan = Object.assign({}, DEFAULT_PLAN, isObject(raw) ? raw : {});
    if (!Array.isArray(plan.intervals) || plan.intervals.length !== 6) {
      plan.intervals = DEFAULT_PLAN.intervals.slice();
    }
    if (!Array.isArray(plan.scopes) || !plan.scopes.length) {
      plan.scopes = DEFAULT_PLAN.scopes.slice();
    }
    return plan;
  }

  function normalizeProgress(raw) {
    const progress = Object.assign(
      { cursor: 0, words: {}, days: {}, startedAt: null, totals: { new: 0, review: 0 } },
      isObject(raw) ? raw : {}
    );
    if (!isObject(progress.words)) progress.words = {};
    if (!isObject(progress.days)) progress.days = {};
    if (!isObject(progress.totals)) progress.totals = { new: 0, review: 0 };
    return progress;
  }

  function wordTimestamp(rec) {
    if (!rec) return 0;
    const updated = Number(rec.updatedAt);
    return isFinite(updated) && updated > 0 ? updated : 0;
  }

  /* 同一词在两台设备上都有记录时，选“最后一次操作”的那条。
     旧数据没有 updatedAt，按 last 日期、seen、stage 依次比较，最后用稳定序列化保证两端结果一致。 */
  function pickWord(a, b) {
    if (!a) return b;
    if (!b) return a;
    const ua = wordTimestamp(a);
    const ub = wordTimestamp(b);
    if (ua !== ub) return ua > ub ? a : b;
    const la = String(a.last || "");
    const lb = String(b.last || "");
    if (la !== lb) return la > lb ? a : b;
    const sa = Number(a.seen) || 0;
    const sb = Number(b.seen) || 0;
    if (sa !== sb) return sa > sb ? a : b;
    const ta = Number(a.stage) || 0;
    const tb = Number(b.stage) || 0;
    if (ta !== tb) return ta > tb ? a : b;
    return stableStringify(a) >= stableStringify(b) ? a : b;
  }

  function mergeDay(a, b) {
    if (!a) return clone(b);
    if (!b) return clone(a);
    const out = {};
    const keys = {};
    Object.keys(a).forEach(function (key) { keys[key] = true; });
    Object.keys(b).forEach(function (key) { keys[key] = true; });
    Object.keys(keys).forEach(function (key) {
      out[key] = Math.max(Number(a[key]) || 0, Number(b[key]) || 0);
    });
    return out;
  }

  function localDateKey(ms) {
    const date = new Date(ms);
    const pad = function (n) { return String(n).padStart(2, "0"); };
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
  }

  function mergePlan(a, b) {
    const pa = normalizePlan(a);
    const pb = normalizePlan(b);
    const ua = Number(pa.updatedAt) || 0;
    const ub = Number(pb.updatedAt) || 0;
    if (ua !== ub) return clone(ua > ub ? pa : pb);
    return stableStringify(pa) >= stableStringify(pb) ? clone(pa) : clone(pb);
  }

  function mergeProgress(a, b) {
    const pa = normalizeProgress(a);
    const pb = normalizeProgress(b);
    const resetA = Number(pa.resetAt) || 0;
    const resetB = Number(pb.resetAt) || 0;
    const cutoff = Math.max(resetA, resetB);
    const resetSide = resetA >= resetB ? pa : pb;

    const words = {};
    const wordKeys = {};
    Object.keys(pa.words).forEach(function (word) { wordKeys[word] = true; });
    Object.keys(pb.words).forEach(function (word) { wordKeys[word] = true; });
    Object.keys(wordKeys).forEach(function (word) {
      const picked = pickWord(pa.words[word], pb.words[word]);
      if (!picked) return;
      // 重置进度（resetAt）之前的记录一律丢弃，避免另一台设备把旧数据“复活”
      if (cutoff > 0 && wordTimestamp(picked) < cutoff) return;
      words[word] = clone(picked);
    });

    const days = {};
    const resetDate = cutoff > 0 ? localDateKey(cutoff) : "";
    const dayKeys = {};
    Object.keys(pa.days).forEach(function (key) { dayKeys[key] = true; });
    Object.keys(pb.days).forEach(function (key) { dayKeys[key] = true; });
    Object.keys(dayKeys).forEach(function (key) {
      let value = null;
      if (!cutoff || key > resetDate) {
        value = mergeDay(pa.days[key], pb.days[key]);
      } else if (key === resetDate) {
        // 重置当天两台设备的计数无法区分先后，只取执行重置那一侧的数据
        value = clone(resetSide.days[key]);
      }
      if (value) days[key] = value;
    });

    const merged = {
      cursor: Math.max(Number(pa.cursor) || 0, Number(pb.cursor) || 0),
      words: words,
      days: days,
      totals: cutoff ? clone(resetSide.totals) : mergeDay(pa.totals, pb.totals),
      startedAt: cutoff
        ? (resetSide.startedAt || null)
        : (!pa.startedAt ? pb.startedAt : !pb.startedAt ? pa.startedAt : (pa.startedAt < pb.startedAt ? pa.startedAt : pb.startedAt))
    };
    if (cutoff > 0) merged.resetAt = cutoff;
    return merged;
  }

  function mergeCarry(a, b) {
    const validA = Array.isArray(a) && typeof a[0] === "string";
    const validB = Array.isArray(b) && typeof b[0] === "string";
    if (!validA && !validB) return [];
    if (!validA) return clone(b);
    if (!validB) return clone(a);
    const da = a[0];
    const db = b[0];
    if (da !== db) return da > db ? clone(a) : clone(b);
    const seen = {};
    const words = [];
    (Array.isArray(a[1]) ? a[1] : []).concat(Array.isArray(b[1]) ? b[1] : []).forEach(function (word) {
      if (typeof word !== "string" || seen[word]) return;
      seen[word] = true;
      words.push(word);
    });
    words.sort();
    return [da, words.slice(0, 400)];
  }

  function mergeStates(local, remote) {
    const l = isObject(local) ? local : {};
    const r = isObject(remote) ? remote : {};
    return {
      plan: mergePlan(l.plan, r.plan),
      progress: mergeProgress(l.progress, r.progress),
      carry: mergeCarry(l.carry, r.carry)
    };
  }

  return {
    mergeStates: mergeStates,
    mergePlan: mergePlan,
    mergeProgress: mergeProgress,
    mergeCarry: mergeCarry,
    stableStringify: stableStringify,
    wordTimestamp: wordTimestamp,
    pickWord: pickWord
  };
});
