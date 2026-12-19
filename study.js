/* ============================================================
   词境 · 背单词模式
   艾宾浩斯调度 + 每日 100 新词 + 与语境阅读联动
   ============================================================ */
(function () {
  "use strict";

  const STORE = {
    plan: "cijing.study.plan.v1",
    progress: "cijing.study.progress.v1",
    session: "cijing.study.session.v1",
    carry: "cijing.study.carry.v1"
  };

  const DEFAULT_PLAN = {
    dailyNew: 100,
    intervals: [1, 2, 4, 7, 15, 30],
    order: "book",
    scopes: ["必考词", "基础词"],
    spelling: false,
    speak: true
  };

  const STATUS = {
    known: { label: "认识", key: "1", cls: "known" },
    fuzzy: { label: "模糊", key: "2", cls: "fuzzy" },
    unknown: { label: "生词", key: "3", cls: "unknown" }
  };

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));

  /* ---------- date helpers ---------- */
  function pad(n) { return String(n).padStart(2, "0"); }
  // 学习日每天凌晨 2:00 切换：0:00–1:59 仍算前一天，方便熬夜党
  const DAY_RESET_HOUR = 2;
  function calendarDateKey(d) {
    const x = d ? new Date(d) : new Date();
    return x.getFullYear() + "-" + pad(x.getMonth() + 1) + "-" + pad(x.getDate());
  }
  function studyDateKey(d) {
    const x = d ? new Date(d) : new Date();
    x.setHours(x.getHours() - DAY_RESET_HOUR);
    return calendarDateKey(x);
  }
  function addDays(key, days) {
    const [y, m, d] = key.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + days);
    return calendarDateKey(dt);
  }
  function daysBetween(a, b) {
    const [y1, m1, d1] = a.split("-").map(Number);
    const [y2, m2, d2] = b.split("-").map(Number);
    return Math.round((new Date(y2, m2 - 1, d2) - new Date(y1, m1 - 1, d1)) / 86400000);
  }
  function fmtCN(key) {
    const [y, m, d] = key.split("-").map(Number);
    return y + " 年 " + m + " 月 " + d + " 日";
  }

  /* ---------- storage ---------- */
  function load(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return JSON.parse(JSON.stringify(fallback));
      const data = JSON.parse(raw);
      if (!data || typeof data !== "object") return JSON.parse(JSON.stringify(fallback));
      return data;
    } catch (err) {
      return JSON.parse(JSON.stringify(fallback));
    }
  }
  function save(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      if (key === STORE.progress || key === STORE.plan || key === STORE.carry || key === STORE.session) {
        try {
          window.dispatchEvent(new CustomEvent("cijing:studychange", { detail: { key: key } }));
        } catch (err) { /* ignore */ }
      }
      return true;
    } catch (err) {
      return false;
    }
  }

  /* ---------- bank ---------- */
  const BANK = Array.isArray(window.REDBOOK) ? window.REDBOOK : [];
  const BY_WORD = new Map();
  BANK.forEach(function (row, index) {
    BY_WORD.set(row[0], {
      w: row[0], m: row[1] || "", p: row[2] || "",
      c: row[3] || "", f: row[4] || 0, u: row[5] || 0, i: index
    });
  });

  /* ---------- state ---------- */
  function normalizePlan(raw) {
    const p = Object.assign({}, DEFAULT_PLAN, raw || {});
    if (!Array.isArray(p.intervals) || p.intervals.length !== 6) p.intervals = DEFAULT_PLAN.intervals.slice();
    if (!Array.isArray(p.scopes) || !p.scopes.length) p.scopes = DEFAULT_PLAN.scopes.slice();
    return p;
  }

  function normalizeProgress(raw) {
    const p = Object.assign({ cursor: 0, words: {}, days: {}, startedAt: null, totals: { new: 0, review: 0 } }, raw || {});
    if (!p.words || typeof p.words !== "object" || Array.isArray(p.words)) p.words = {};
    if (!p.days || typeof p.days !== "object" || Array.isArray(p.days)) p.days = {};
    if (!p.totals || typeof p.totals !== "object") p.totals = { new: 0, review: 0 };
    return p;
  }

  let plan = normalizePlan(load(STORE.plan, {}));
  let progress = normalizeProgress(load(STORE.progress, {}));

  const state = {
    mode: "study",
    queue: [],
    index: 0,
    revealed: false,
    session: null,
    spellingValue: "",
    lastSpoken: ""
  };

  /* ---------- ordering ---------- */
  let orderedCache = null;
  function orderedBank() {
    if (orderedCache) return orderedCache;
    const scope = new Set(plan.scopes);
    let list = BANK.filter(function (row) { return scope.has(row[3]); });
    if (plan.order === "frequency") {
      // 词频来自书里的"真题词频"，个别数字（如 he=17659）是排版串列，做上限截断
      const score = function (row) { return Math.min(row[4] || 0, 300); };
      list = list.slice().sort(function (a, b) {
        const sa = score(a);
        const sb = score(b);
        if (sb !== sa) return sb - sa;
        return a[0].localeCompare(b[0]);
      });
    }
    orderedCache = list.map(function (row) { return BY_WORD.get(row[0]); });
    return orderedCache;
  }

  /* ---------- 同义辨析：按相同词性 + 共享中文义项匹配，避免匹配到无关词 ---------- */
  const SYN_POS_GROUP = {
    n: "n", adj: "adj", adv: "adv", v: "v", vt: "v", vi: "v",
    prep: "prep", conj: "conj", pron: "pron", num: "num",
    art: "art", int: "int", aux: "aux", abbr: "abbr"
  };
  const SYN_POS_MARK = /(?:^|[\s；;，,。])((?:adj|adv|n|v|vt|vi|prep|conj|pron|num|art|int|aux|abbr)\.)\s*/gi;
  let synIndex = null;
  const synCache = new Map();

  function synGlossTokens(text) {
    const source = String(text || "").replace(/[（(][^）)]*[）)]/g, " ");
    const parts = source.split(/[；;，,、。\/\s]+/).map(function (part) { return part.trim(); }).filter(Boolean);
    const tokens = new Set();
    parts.forEach(function (token) {
      if (token.length < 2) return;
      tokens.add(token);
      const normalized = token.replace(/[的地得性化]+$/u, "");
      if (normalized.length >= 2) tokens.add(normalized);
    });
    return tokens;
  }

  function synParseSections(meaning) {
    const text = String(meaning || "");
    const marks = [];
    let match;
    SYN_POS_MARK.lastIndex = 0;
    while ((match = SYN_POS_MARK.exec(text)) !== null) {
      const label = match[1];
      const raw = label.slice(0, -1).toLowerCase();
      marks.push({
        group: SYN_POS_GROUP[raw] || raw,
        label: label,
        markerStart: match.index + match[0].indexOf(label),
        end: SYN_POS_MARK.lastIndex
      });
    }
    const rawSections = [];
    if (!marks.length) {
      rawSections.push({ group: "", label: "", text: text.trim() });
    } else {
      if (marks[0].markerStart > 0) {
        const pre = text.slice(0, marks[0].markerStart).trim();
        if (pre) rawSections.push({ group: "", label: "", text: pre });
      }
      marks.forEach(function (mark, index) {
        const end = index + 1 < marks.length ? marks[index + 1].markerStart : text.length;
        rawSections.push({ group: mark.group, label: mark.label, text: text.slice(mark.end, end).trim() });
      });
    }
    const byGroup = new Map();
    rawSections.forEach(function (section) {
      if (!byGroup.has(section.group)) {
        byGroup.set(section.group, {
          group: section.group,
          label: section.label,
          rawTexts: [],
          tokens: new Set()
        });
      }
      const merged = byGroup.get(section.group);
      if (section.text) merged.rawTexts.push(section.text);
      synGlossTokens(section.text).forEach(function (token) { merged.tokens.add(token); });
    });
    return Array.from(byGroup.values()).map(function (section) {
      return {
        group: section.group,
        label: section.label,
        text: section.rawTexts.join("；"),
        tokens: section.tokens
      };
    });
  }

  function buildSynIndex() {
    const parsed = [];
    const index = new Map();
    BANK.forEach(function (row, rowIndex) {
      const sections = synParseSections(row[1]);
      parsed.push(sections);
      sections.forEach(function (section) {
        if (!section.group) return;
        section.tokens.forEach(function (token) {
          const key = section.group + "|" + token;
          let list = index.get(key);
          if (!list) {
            list = [];
            index.set(key, list);
          }
          if (list[list.length - 1] !== rowIndex) list.push(rowIndex);
        });
      });
    });
    synIndex = { parsed: parsed, index: index };
  }

  function findSynonym(item) {
    if (!item || !item.w) return null;
    const cacheKey = String(item.w).toLowerCase();
    if (synCache.has(cacheKey)) return synCache.get(cacheKey);
    if (!synIndex) buildSynIndex();
    const rowIndex = typeof item.i === "number" ? item.i : -1;
    const ownSections = synIndex.parsed[rowIndex];
    if (!ownSections) {
      synCache.set(cacheKey, null);
      return null;
    }
    const scores = new Map();
    ownSections.forEach(function (section) {
      if (!section.group) return;
      section.tokens.forEach(function (token) {
        const list = synIndex.index.get(section.group + "|" + token) || [];
        list.forEach(function (candidateIndex) {
          if (candidateIndex === rowIndex || BANK[candidateIndex][0] === item.w) return;
          scores.set(candidateIndex, (scores.get(candidateIndex) || 0) + token.length);
        });
      });
    });
    if (!scores.size) {
      synCache.set(cacheKey, null);
      return null;
    }
    const ranked = Array.from(scores.entries()).sort(function (a, b) {
      if (b[1] !== a[1]) return b[1] - a[1];
      const fa = Number(BANK[a[0]][4]) || 0;
      const fb = Number(BANK[b[0]][4]) || 0;
      if (fb !== fa) return fb - fa;
      return String(BANK[a[0]][0]).localeCompare(String(BANK[b[0]][0]));
    });
    const bestIndex = ranked[0][0];
    const candidate = BANK[bestIndex];
    const candidateSections = synIndex.parsed[bestIndex];
    const ownByGroup = {};
    ownSections.forEach(function (section) {
      if (section.group) ownByGroup[section.group] = section;
    });
    let bestSection = null;
    let bestShared = [];
    let bestWeight = -1;
    candidateSections.forEach(function (section) {
      if (!section.group) return;
      const own = ownByGroup[section.group];
      if (!own) return;
      const shared = [];
      let weight = 0;
      section.tokens.forEach(function (token) {
        if (own.tokens.has(token)) {
          shared.push(token);
          weight += token.length;
        }
      });
      if (shared.length && weight > bestWeight) {
        bestSection = section;
        bestShared = shared;
        bestWeight = weight;
      }
    });
    if (!bestSection) {
      synCache.set(cacheKey, null);
      return null;
    }
    const clauses = bestSection.text.split(/[；;]/).map(function (clause) { return clause.trim(); }).filter(Boolean);
    const picked = clauses.filter(function (clause) {
      return bestShared.some(function (token) { return clause.indexOf(token) >= 0; });
    });
    const gloss = (picked.length ? picked : clauses).slice(0, 2).join("；") || bestSection.text;
    const result = { word: String(candidate[0]), pos: bestSection.label || "", gloss: gloss };
    synCache.set(cacheKey, result);
    return result;
  }

  function record(word) {
    return progress.words[word] || null;
  }

  function speakWord(word) {
    const text = String(word || "").trim();
    if (!text) return;
    if (typeof window.CIJING_SPEAK === "function") {
      window.CIJING_SPEAK(text);
      return;
    }
  }

  function isLearned(word) {
    return !!progress.words[word];
  }

  /* ---------- plan for today ---------- */
  function todayKey() { return studyDateKey(); }

  function dueReviews(today) {
    const todayStr = today || todayKey();
    return Object.keys(progress.words).filter(function (w) {
      const rec = progress.words[w];
      return rec && rec.due && rec.due <= todayStr;
    }).sort(function (a, b) {
      const ra = progress.words[a], rb = progress.words[b];
      if (ra.due !== rb.due) return ra.due.localeCompare(rb.due);
      return (ra.stage || 0) - (rb.stage || 0);
    });
  }

  function nextNewWords(count) {
    const list = orderedBank();
    const picked = [];
    let i = progress.cursor || 0;
    while (i < list.length && picked.length < count) {
      const item = list[i];
      if (item && !isLearned(item.w)) picked.push(item.w);
      i++;
    }
    return { words: picked, cursor: i };
  }

  function buildPlan() {
    const today = todayKey();
    const head = todayKey();
    const reviews = dueReviews(head);
    const newInfo = nextNewWords(plan.dailyNew);
    // 没背完的新词顺延到当天任务里，避免"今天学 100、只背 30"被跳过
    const carried = load(STORE.carry, []);
    const carriedToday = Array.isArray(carried) && carried[0] === head ? carried[1] : [];
    const newSet = [];
    const seenNew = new Set();
    carriedToday.concat(newInfo.words).forEach(function (w) {
      if (seenNew.has(w) || isLearned(w)) return;
      seenNew.add(w);
      newSet.push(w);
    });
    return {
      date: today,
      reviews: reviews,
      newWords: newSet,
      cursorAfter: newInfo.cursor
    };
  }

  /* ---------- grading ---------- */
  function grade(word, status) {
    const today = todayKey();
    const rec = progress.words[word] || {
      stage: 0, due: today, seen: 0, known: 0, fuzzy: 0, unknown: 0, first: today
    };
    rec.seen = (rec.seen || 0) + 1;
    const currentStage = Math.min(rec.stage || 0, plan.intervals.length - 1);
    // 复习间隔取"本次所在的阶段"，再决定下次进入哪个阶段
    const gap = plan.intervals[currentStage] || 1;
    if (status === "known") {
      rec.known = (rec.known || 0) + 1;
      rec.stage = Math.min(currentStage + 1, plan.intervals.length);
    } else if (status === "fuzzy") {
      rec.fuzzy = (rec.fuzzy || 0) + 1;
      rec.stage = Math.max(0, currentStage - 1);
    } else {
      rec.unknown = (rec.unknown || 0) + 1;
      rec.stage = 0;
    }
    rec.last = today;
    rec.lastStatus = status;
    rec.updatedAt = Date.now();
    if (rec.stage >= plan.intervals.length) {
      rec.due = "9999-12-31";
      rec.mastered = true;
    } else {
      rec.due = addDays(today, gap);
      rec.mastered = false;
    }
    progress.words[word] = rec;

    const day = progress.days[today] || { new: 0, review: 0, known: 0, fuzzy: 0, unknown: 0, done: 0 };
    if (state.session && state.session.newSet.has(word)) day.new += 1;
    else day.review += 1;
    day[status] = (day[status] || 0) + 1;
    day.done = (day.done || 0) + 1;
    progress.days[today] = day;
    save(STORE.progress, progress);
    return rec;
  }

  /* ---------- session ---------- */
  function startSession() {
    const p = buildPlan();
    if (!p.reviews.length && !p.newWords.length) {
      const learnedToday = (progress.days[todayKey()] || {}).done || 0;
      renderSessionEmpty(
        learnedToday
          ? "今天的任务已经完成了，共背了 " + learnedToday + " 个词。明天再来，或去「语境阅读」把今天的词读一遍。"
          : "目前没有到期任务：词库范围内已经没有新词，复习也排到了以后。可以到「调整计划」里扩大词库范围。",
        { noStart: true }
      );
      return;
    }
    state.queue = p.reviews.concat(p.newWords);
    state.index = 0;
    state.revealed = false;
    state.spellingValue = "";
    state.lastSpoken = "";
    state.session = {
      plan: p,
      newSet: new Set(p.newWords),
      total: state.queue.length,
      startReviews: p.reviews.length,
      startNew: p.newWords.length,
      results: { known: 0, fuzzy: 0, unknown: 0 },
      mistakes: []
    };
    save(STORE.session, {
      date: p.date,
      queue: state.queue,
      index: 0,
      plan: p
    });
    renderCard();
  }

  function resumeSession() {
    const saved = load(STORE.session, null);
    if (!saved || saved.date !== todayKey() || !Array.isArray(saved.queue) || !saved.queue.length) return false;
    state.queue = saved.queue;
    state.index = saved.index || 0;
    state.lastSpoken = "";
    state.session = {
      plan: saved.plan || buildPlan(),
      newSet: new Set((saved.plan && saved.plan.newWords) || []),
      total: saved.queue.length,
      startReviews: (saved.plan && saved.plan.reviews.length) || 0,
      startNew: (saved.plan && saved.plan.newWords.length) || 0,
      results: { known: 0, fuzzy: 0, unknown: 0 },
      mistakes: []
    };
    if (state.index >= state.queue.length) {
      finishSession();
      return true;
    }
    renderCard();
    return true;
  }

  function currentWord() {
    const w = state.queue[state.index];
    return w ? BY_WORD.get(w) : null;
  }

  function advance() {
    state.index += 1;
    state.revealed = false;
    state.spellingValue = "";
    save(STORE.session, {
      date: todayKey(),
      queue: state.queue,
      index: state.index,
      plan: state.session ? state.session.plan : null
    });
    if (state.index >= state.queue.length) {
      finishSession();
      return;
    }
    renderCard();
  }

  function answer(status) {
    const word = state.queue[state.index];
    if (!word || !state.session) return;
    grade(word, status);
    state.session.results[status] += 1;
    if (status !== "known") {
      const item = BY_WORD.get(word);
      state.session.mistakes.push({ word: word, meaning: item ? item.m : "", status: status });
    }
    renderProgress();
    renderSide();
    advance();
  }

  function finishSession() {
    // 把今天没背到的新词顺延，明天（或重新开始时）继续，不丢词
    if (state.session && state.session.plan) {
      const left = state.session.plan.newWords.filter(function (w) { return !isLearned(w); });
      save(STORE.carry, [todayKey(), left.slice(0, 400)]);
    }
    renderSummary();
    renderProgress();
    renderSide();
  }

  /* ---------- rendering ---------- */
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function renderSessionEmpty(message, options) {
    const opts = options || {};
    const stage = $("#studyStage");
    stage.innerHTML = "";
    const box = el("div", "study-empty");
    const p = el("p", null, message);
    box.appendChild(p);
    stage.appendChild(box);
    $("#studyActions").innerHTML = "";
    if (!opts.noStart) {
      const btn = el("button", "action-btn primary", opts.startLabel || "开始今天的 " + plan.dailyNew + " 词");
      btn.type = "button";
      btn.addEventListener("click", startSession);
      $("#studyActions").appendChild(btn);
    }
    const planBtn = el("button", "action-btn", "调整计划");
    planBtn.type = "button";
    planBtn.addEventListener("click", openPlan);
    $("#studyActions").appendChild(planBtn);
  }

  function renderCard() {
    const item = currentWord();
    if (!item) { finishSession(); return; }
    const rec = record(item.w);
    const isNew = !rec || (state.session && state.session.newSet.has(item.w));
    const stage = rec ? (rec.stage || 0) : 0;

    const stageBox = $("#studyStage");
    stageBox.innerHTML = "";

    const card = el("div", "flashcard");

    const badge = el("span", "fc-badge " + (isNew ? "new" : "review"));
    badge.textContent = isNew ? "新词 · 第 1 次" : "复习 · 第 " + (stage + 1) + " 次";
    card.appendChild(badge);

    const word = el("div", "fc-word", item.w);
    card.appendChild(word);

    if (item.p) card.appendChild(el("div", "fc-phon", "[" + item.p + "]"));

    const speakBtn = el("button", "fc-speak", "朗读");
    speakBtn.type = "button";
    speakBtn.title = "朗读单词";
    speakBtn.setAttribute("aria-label", "朗读 " + item.w);
    speakBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      speakWord(item.w);
    });
    card.appendChild(speakBtn);

    const speakKey = state.index + "|" + item.w;
    if (plan.speak !== false && state.lastSpoken !== speakKey) {
      state.lastSpoken = speakKey;
      speakWord(item.w);
    }

    card.appendChild(el("div", "fc-divider"));

    const meaning = el("div", "fc-meaning");
    if (state.revealed || !state.session) {
      const parts = String(item.m || "").split(/[；;]/).filter(Boolean);
      if (!parts.length) {
        meaning.textContent = "（暂无释义，可到「语境阅读」里查）";
      } else {
        parts.forEach(function (part, idx) {
          const posMatch = part.match(/^\s*((?:adj|adv|n|v|vt|vi|prep|conj|pron|num|art|int|aux)\.)\s*/i);
          if (idx > 0) meaning.appendChild(document.createTextNode("；"));
          if (posMatch) {
            meaning.appendChild(el("span", "pos", posMatch[1]));
            meaning.appendChild(document.createTextNode(part.slice(posMatch[0].length)));
          } else {
            meaning.appendChild(document.createTextNode(part));
          }
        });
      }
    } else {
      meaning.innerHTML = '<span class="fc-hidden-hint">先回忆一下，再显示释义</span>';
    }
    card.appendChild(meaning);

    if (state.revealed) {
      const synonym = findSynonym(item);
      if (synonym) {
        card.appendChild(el("div", "fc-example", "同义辨析：" + synonym.word + " — " + synonym.pos + " " + synonym.gloss));
      }
    }

    stageBox.appendChild(card);

    const actions = $("#studyActions");
    actions.innerHTML = "";

    if (!state.revealed) {
      if (plan.spelling) {
        const input = document.createElement("input");
        input.className = "spell-input";
        input.type = "text";
        input.placeholder = "按读音拼出这个单词，回车确认";
        input.autocomplete = "off";
        input.spellcheck = false;
        input.value = state.spellingValue;
        input.addEventListener("input", function () {
          state.spellingValue = input.value;
          input.classList.remove("bad", "good");
        });
        input.addEventListener("keydown", function (e) {
          if (e.key !== "Enter") return;
          const guess = input.value.trim().toLowerCase();
          if (!guess) return;
          if (guess === item.w.toLowerCase()) {
            input.classList.add("good");
            state.revealed = true;
            setTimeout(function () { answer("known"); }, 380);
          } else {
            input.classList.add("bad");
            state.revealed = true;
            setTimeout(renderCard, 620);
          }
        });
        stageBox.appendChild(input);
        setTimeout(function () { input.focus(); }, 30);
      }

      const showBtn = el("button", "action-btn primary", "显示释义");
      showBtn.type = "button";
      showBtn.addEventListener("click", function () {
        state.revealed = true;
        renderCard();
      });
      actions.appendChild(showBtn);

      const skip = el("button", "action-btn unknown", "不认识");
      skip.type = "button";
      skip.addEventListener("click", function () { answer("unknown"); });
      actions.appendChild(skip);
      return;
    }

    Object.keys(STATUS).forEach(function (key) {
      const meta = STATUS[key];
      const btn = el("button", "action-btn " + meta.cls, meta.label + " ");
      btn.type = "button";
      const kbd = el("kbd", null, meta.key);
      btn.appendChild(kbd);
      btn.addEventListener("click", function () { answer(key); });
      actions.appendChild(btn);
    });
  }

  function renderSummary() {
    if (!state.session) return;
    const s = state.session;
    const stageBox = $("#studyStage");
    stageBox.innerHTML = "";

    const wrap = el("div", "flashcard");
    wrap.appendChild(el("div", "session-title", "今天这一轮完成了"));

    const total = s.results.known + s.results.fuzzy + s.results.unknown;
    const rate = total ? Math.round((s.results.known / total) * 100) : 0;
    wrap.appendChild(el("div", "session-sub",
      "共 " + total + " 个词：新学 " + s.startNew + " 个，复习 " + s.startReviews +
      " 个。认识率 " + rate + "%。" + (rate >= 80 ? "状态很好，记得明天回来看复习。" : "把「生词」多过两遍，效果更稳。")));

    const grid = el("div", "result-grid");
    [["known", "认识"], ["fuzzy", "模糊"], ["unknown", "生词"]].forEach(function (pair) {
      const box = el("div", "result-card " + pair[0]);
      box.appendChild(el("b", null, String(s.results[pair[0]] || 0)));
      box.appendChild(el("span", null, pair[1]));
      grid.appendChild(box);
    });
    wrap.appendChild(grid);

    if (s.mistakes.length) {
      const list = el("div", "session-errors");
      s.mistakes.slice(0, 12).forEach(function (m) {
        const row = el("div");
        row.appendChild(el("b", null, m.word));
        row.appendChild(el("span", null, (STATUS[m.status] ? STATUS[m.status].label : "") + " · " + (m.meaning || "")));
        list.appendChild(row);
      });
      wrap.appendChild(list);
    }

    stageBox.appendChild(wrap);

    const actions = $("#studyActions");
    actions.innerHTML = "";
    const readBtn = el("button", "action-btn primary", "用这些词生成阅读");
    readBtn.type = "button";
    readBtn.addEventListener("click", sendToReader);
    actions.appendChild(readBtn);

    const again = el("button", "action-btn", "再背一轮复习");
    again.type = "button";
    again.addEventListener("click", startSession);
    actions.appendChild(again);
  }

  /* ---------- progress / side ---------- */
  function ringSVG(percent) {
    const r = 34;
    const c = 2 * Math.PI * r;
    const offset = c * (1 - Math.min(1, Math.max(0, percent / 100)));
    return '<svg viewBox="0 0 84 84" aria-hidden="true">' +
      '<defs><linearGradient id="ringGradient" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0%" stop-color="#bf8f3c"/><stop offset="100%" stop-color="#a63d2c"/>' +
      "</linearGradient></defs>" +
      '<circle class="track" cx="42" cy="42" r="' + r + '"/>' +
      '<circle class="bar" cx="42" cy="42" r="' + r + '" stroke-dasharray="' + c.toFixed(1) +
      '" stroke-dashoffset="' + offset.toFixed(1) + '"/></svg>' +
      "<b>" + Math.round(percent) + "%</b>";
  }

  // 今天任务的总数：优先用今天会话开始时的计划（已完成的复习词已不在 buildPlan 里），
  // 再和剩余任务、今日已完成计数取较大值，避免 "204 / 0" 或进度环超过 100%。
  function todayTaskTotals(planToday, day) {
    const today = todayKey();
    const d = day || {};
    let newTotal = planToday && planToday.newWords ? planToday.newWords.length : 0;
    let reviewTotal = planToday && planToday.reviews ? planToday.reviews.length : 0;
    const saved = load(STORE.session, null);
    if (saved && saved.date === today && saved.plan) {
      if (Array.isArray(saved.plan.newWords)) newTotal = Math.max(newTotal, saved.plan.newWords.length);
      if (Array.isArray(saved.plan.reviews)) reviewTotal = Math.max(reviewTotal, saved.plan.reviews.length);
    }
    newTotal = Math.max(newTotal, Number(d.new) || 0);
    reviewTotal = Math.max(reviewTotal, Number(d.review) || 0);
    return { newWords: newTotal, reviews: reviewTotal };
  }

  function renderProgress() {
    const today = todayKey();
    const learnedTotal = Object.keys(progress.words).length;
    const day = progress.days[today] || { done: 0, new: 0 };
    const planToday = buildPlan();
    const totals = todayTaskTotals(planToday, day);
    const target = totals.newWords + totals.reviews;
    const percent = target ? Math.min(100, (day.done / target) * 100) : 100;

    $("#studyDate").textContent = fmtCN(today) + " · 词库 " + BANK.length + " 词 · 已学 " + learnedTotal + " 词";

    const box = $("#studyProgress");
    box.innerHTML = "";
    const ring = el("div", "ring");
    ring.innerHTML = ringSVG(percent);
    box.appendChild(ring);

    const stats = [
      ["今日新词", totals.newWords, "个"],
      ["今日复习", totals.reviews, "个"],
      ["连续打卡", streak(), "天"]
    ];
    stats.forEach(function (s) {
      const b = el("div", "stat-box");
      b.appendChild(el("span", null, s[0]));
      const strong = el("strong", null, String(s[1]));
      strong.appendChild(el("em", null, " " + s[2]));
      b.appendChild(strong);
      box.appendChild(b);
    });
  }

  function streak() {
    const days = Object.keys(progress.days).filter(function (k) { return progress.days[k].done > 0; }).sort();
    if (!days.length) return 0;
    let cursor = todayKey();
    if (!progress.days[cursor] || !progress.days[cursor].done) cursor = addDays(cursor, -1);
    let count = 0;
    while (progress.days[cursor] && progress.days[cursor].done) {
      count++;
      cursor = addDays(cursor, -1);
    }
    return count;
  }

  function renderSide() {
    const planToday = buildPlan();
    const today = todayKey();
    const day = progress.days[today] || { new: 0, review: 0, done: 0 };
    const totals = todayTaskTotals(planToday, day);

    const taskList = $("#taskList");
    taskList.innerHTML = "";
    const tasks = [
      ["新学 " + totals.newWords + " 词", day.new || 0, totals.newWords],
      ["复习 " + totals.reviews + " 词", day.review || 0, totals.reviews]
    ];
    tasks.forEach(function (t) {
      const li = el("li", t[1] >= t[2] && t[2] > 0 ? "done" : "");
      li.appendChild(el("span", "tick", "✓"));
      li.appendChild(document.createTextNode(t[0]));
      li.appendChild(el("b", null, t[1] + " / " + t[2]));
      taskList.appendChild(li);
    });
    const knownLi = el("li", "");
    knownLi.appendChild(el("span", "tick", "✓"));
    knownLi.appendChild(document.createTextNode("今日认识率"));
    const totalToday = (day.known || 0) + (day.fuzzy || 0) + (day.unknown || 0);
    knownLi.appendChild(el("b", null, totalToday ? Math.round(((day.known || 0) / totalToday) * 100) + "%" : "—"));
    taskList.appendChild(knownLi);

    const studiedCountEl = $("#studiedCount");
    const pendingCountEl = $("#pendingCount");
    if (studiedCountEl) studiedCountEl.textContent = String(todayStudiedDetails().length);
    if (pendingCountEl) pendingCountEl.textContent = String(todayPendingDetails().length);

    // heatmap: last 14 weeks
    const heat = $("#heatmap");
    heat.innerHTML = "";
    const cells = 14 * 7;
    for (let i = cells - 1; i >= 0; i--) {
      const key = addDays(today, -i);
      const d = progress.days[key];
      const done = d ? d.done : 0;
      const cell = el("div", "heat-cell" + (done >= 60 ? " l3" : done >= 25 ? " l2" : done > 0 ? " l1" : "") + (key === today ? " today" : ""));
      cell.title = key + (done ? " · " + done + " 词" : " · 未学习");
      heat.appendChild(cell);
    }

    // review plan for next days
    const planBox = $("#reviewPlan");
    planBox.innerHTML = "";
    let overdue = 0;
    const upcoming = {};
    Object.keys(progress.words).forEach(function (w) {
      const rec = progress.words[w];
      if (!rec.due || rec.due === "9999-12-31") return;
      if (rec.due < today) { overdue++; return; }
      upcoming[rec.due] = (upcoming[rec.due] || 0) + 1;
    });
    if (overdue) {
      const row = el("div");
      row.appendChild(el("span", null, "已过期"));
      const b = el("b", null, overdue + " 词");
      b.style.color = "var(--danger)";
      row.appendChild(b);
      planBox.appendChild(row);
    }
    const keys = Object.keys(upcoming).sort().slice(0, 5);
    if (!keys.length && !overdue) {
      planBox.appendChild(el("div", null, "暂无待复习"));
    } else {
      keys.forEach(function (k) {
        const row = el("div");
        row.appendChild(el("span", null, k === today ? "今天" : k.slice(5).replace("-", " / ")));
        row.appendChild(el("b", null, upcoming[k] + " 词"));
        planBox.appendChild(row);
      });
    }
  }

  /* ---------- plan modal ---------- */
  function openPlan() {
    $("#dailyNewSeg").querySelectorAll("button").forEach(function (b) {
      b.classList.toggle("active", Number(b.dataset.value) === Number(plan.dailyNew));
    });
    $("#orderSeg").querySelectorAll("button").forEach(function (b) {
      b.classList.toggle("active", b.dataset.value === plan.order);
    });
    $$("#intervalInputs input").forEach(function (input, idx) {
      input.value = plan.intervals[idx] || DEFAULT_PLAN.intervals[idx];
    });
    $$("#scopeChecks input").forEach(function (input) {
      input.checked = plan.scopes.indexOf(input.value) >= 0;
    });
    $("#spellingToggle").checked = !!plan.spelling;
    $("#speakToggle").checked = plan.speak !== false;
    $("#bankStatus").textContent = "当前词库 " + BANK.length + " 词，已学 " + Object.keys(progress.words).length + " 词。";

    const modal = $("#planModal");
    $$(".modal").forEach(function (m) { if (m !== modal) m.hidden = true; });
    modal.hidden = false;
    document.body.classList.add("modal-open");
  }

  function savePlan() {
    const daily = Number($("#dailyNewSeg").querySelector("button.active") && $("#dailyNewSeg").querySelector("button.active").dataset.value) || plan.dailyNew;
    const order = $("#orderSeg").querySelector("button.active") ? $("#orderSeg").querySelector("button.active").dataset.value : plan.order;
    const intervals = $$("#intervalInputs input").map(function (input) {
      const v = Number(input.value);
      return Number.isFinite(v) && v > 0 && v <= 60 ? Math.round(v) : 1;
    });
    // keep intervals non-decreasing
    for (let i = 1; i < intervals.length; i++) {
      if (intervals[i] <= intervals[i - 1]) intervals[i] = intervals[i - 1] + 1;
    }
    const scopes = $$("#scopeChecks input:checked").map(function (input) { return input.value; });
    if (!scopes.length) { alert("至少选择一个词库范围"); return; }

    plan.dailyNew = daily;
    plan.order = order;
    plan.intervals = intervals;
    plan.scopes = scopes;
    plan.spelling = $("#spellingToggle").checked;
    plan.speak = $("#speakToggle").checked;
    plan.updatedAt = Date.now();

    save(STORE.plan, plan);
    orderedCache = null;
    closeModals();
    renderProgress();
    renderSide();
    renderSessionEmpty("计划已更新：" + daily + " 词/天，复习间隔 " + intervals.join(" / ") + " 天。");
  }

  function resetProgress() {
    if (!window.confirm("重置全部背词进度？单词标记、阅读历史不会删除。")) return;
    progress.cursor = 0;
    progress.words = {};
    progress.days = {};
    progress.totals = { new: 0, review: 0 };
    progress.startedAt = todayKey();
    progress.resetAt = Date.now();
    save(STORE.progress, progress);
    localStorage.removeItem(STORE.session);
    orderedCache = null;
    closeModals();
    renderProgress();
    renderSide();
    renderSessionEmpty("进度已重置，从第一个词重新开始。");
  }

  function closeModals() {
    $$(".modal").forEach(function (m) { m.hidden = true; });
    document.body.classList.remove("modal-open");
  }

  /* ---------- bridge to reading mode ---------- */
  const TODAY_STATUS_RANK = { unknown: 0, fuzzy: 1, known: 2 };

  function studiedTodayWords() {
    const today = todayKey();
    const list = Object.keys(progress.words).filter(function (w) {
      const rec = progress.words[w];
      return rec && rec.last === today;
    });
    list.sort(function (a, b) {
      const ra = progress.words[a];
      const rb = progress.words[b];
      const pa = Object.prototype.hasOwnProperty.call(TODAY_STATUS_RANK, ra.lastStatus) ? TODAY_STATUS_RANK[ra.lastStatus] : 3;
      const pb = Object.prototype.hasOwnProperty.call(TODAY_STATUS_RANK, rb.lastStatus) ? TODAY_STATUS_RANK[rb.lastStatus] : 3;
      if (pa !== pb) return pa - pb;
      const ta = Number(ra.updatedAt) || 0;
      const tb = Number(rb.updatedAt) || 0;
      if (ta !== tb) return ta - tb;
      return a.localeCompare(b);
    });
    return list;
  }

  // 今天的任务词：优先用今天这次学习开始时保存的队列（新词 + 复习词），
  // 这样即使已经背了一部分，阅读词单仍然包含今天原计划的全部新词和复习词。
  function todayTaskPlan() {
    const today = todayKey();
    const saved = load(STORE.session, null);
    if (saved && saved.date === today) {
      if (saved.plan && (Array.isArray(saved.plan.reviews) || Array.isArray(saved.plan.newWords))) {
        return {
          reviews: Array.isArray(saved.plan.reviews) ? saved.plan.reviews : [],
          newWords: Array.isArray(saved.plan.newWords) ? saved.plan.newWords : []
        };
      }
      if (Array.isArray(saved.queue)) {
        return { reviews: [], newWords: saved.queue };
      }
    }
    const p = buildPlan();
    return { reviews: p.reviews || [], newWords: p.newWords || [] };
  }

  function allTodayWords() {
    const picked = [];
    const seen = new Set();
    const task = todayTaskPlan();
    // 先放今天的复习词，再放今天的新词（一次全部加入，不按是否背过拆分）
    task.reviews.concat(task.newWords).forEach(function (w) {
      if (!seen.has(w)) {
        seen.add(w);
        picked.push(w);
      }
    });
    // 兜底：今天背过但不在当前任务里的词（例如中途改过计划），也补进来
    studiedTodayWords().forEach(function (w) {
      if (!seen.has(w)) {
        seen.add(w);
        picked.push(w);
      }
    });
    return picked;
  }

  const TODAY_WORD_LIMIT = 400;

  function todayWords(limit) {
    const max = limit == null ? TODAY_WORD_LIMIT : Math.max(1, Number(limit) || TODAY_WORD_LIMIT);
    return allTodayWords().slice(0, max).map(function (w) {
      const item = BY_WORD.get(w);
      return { word: w, meaning: item ? item.m : "" };
    });
  }

  function todayWordTotal() {
    return allTodayWords().length;
  }

  function todayTaskCounts() {
    const task = todayTaskPlan();
    return {
      reviews: task.reviews.length,
      newWords: task.newWords.length,
      total: allTodayWords().length
    };
  }

  /* ---------- 今日已背 / 今天没背的词表 ---------- */
  const STUDY_STATUS_LABEL = { known: "认识", fuzzy: "模糊", unknown: "生词" };
  const STUDY_STATUS_ORDER = { unknown: 0, fuzzy: 1, known: 2 };

  function todayStudiedDetails() {
    const today = todayKey();
    return Object.keys(progress.words).filter(function (w) {
      return progress.words[w] && progress.words[w].last === today;
    }).map(function (w) {
      const rec = progress.words[w];
      const item = BY_WORD.get(w) || {};
      return {
        word: w,
        phonetic: item.p || "",
        meaning: item.m || "",
        status: rec.lastStatus || "",
        statusLabel: STUDY_STATUS_LABEL[rec.lastStatus] || "已背",
        statusClass: rec.lastStatus || ""
      };
    }).sort(function (a, b) {
      const ra = Object.prototype.hasOwnProperty.call(STUDY_STATUS_ORDER, a.status) ? STUDY_STATUS_ORDER[a.status] : 3;
      const rb = Object.prototype.hasOwnProperty.call(STUDY_STATUS_ORDER, b.status) ? STUDY_STATUS_ORDER[b.status] : 3;
      if (ra !== rb) return ra - rb;
      return a.word.localeCompare(b.word);
    });
  }

  function todayPendingDetails() {
    const today = todayKey();
    const task = todayTaskPlan();
    const seen = new Set();
    const out = [];
    function add(word, kind) {
      if (!word || seen.has(word)) return;
      seen.add(word);
      const rec = progress.words[word];
      if (rec && rec.last === today) return;
      const item = BY_WORD.get(word) || {};
      out.push({ word: word, phonetic: item.p || "", meaning: item.m || "", kind: kind });
    }
    task.reviews.forEach(function (w) { add(w, "review"); });
    task.newWords.forEach(function (w) { add(w, "new"); });
    return out;
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function openTodayWordsModal(mode) {
    const modal = $("#todayWordsModal");
    if (!modal) return;
    const studied = mode !== "pending";
    const list = studied ? todayStudiedDetails() : todayPendingDetails();
    const titleEl = $("#todayWordsTitle");
    const noteEl = $("#todayWordsNote");
    const box = $("#todayWordList");
    if (titleEl) titleEl.textContent = studied ? "今日已背单词" : "今日没背的单词";
    if (noteEl) {
      noteEl.textContent = studied
        ? "今天已经背过的全部单词，共 " + list.length + " 个（生词 → 模糊 → 认识）。"
        : "今天任务里还没有背的单词，共 " + list.length + " 个（复习词在前，新词在后）。";
    }
    if (box) {
      if (!list.length) {
        box.innerHTML = '<div class="today-word-empty">' +
          (studied ? "今天还没有背词记录。点「开始今天的 " + plan.dailyNew + " 词」开始吧。" : "今天的任务词已经全部背完了。") +
          "</div>";
      } else {
        box.innerHTML = list.map(function (w) {
          const tag = studied
            ? '<span class="today-word-tag ' + escapeHtml(w.statusClass) + '">' + escapeHtml(w.statusLabel) + "</span>"
            : '<span class="today-word-tag kind">' + (w.kind === "review" ? "复习" : "新词") + "</span>";
          return '<div class="today-word-row">' +
            '<div class="today-word-top"><span class="today-word-main"><strong>' + escapeHtml(w.word) + "</strong>" +
            (w.phonetic ? '<span class="today-word-phon">[' + escapeHtml(w.phonetic) + "]</span>" : "") +
            "</span>" + tag + "</div>" +
            '<div class="today-word-meaning">' + escapeHtml(w.meaning || "（暂无释义）") + "</div>" +
            "</div>";
        }).join("");
      }
    }
    $$(".modal").forEach(function (m) { if (m !== modal) m.hidden = true; });
    modal.hidden = false;
    document.body.classList.add("modal-open");
  }

  function sendToReader() {
    const words = todayWords(TODAY_WORD_LIMIT);
    if (!words.length) {
      alert("今天没有需要背的新词或到期的复习词。可以先去「计划」调整每日新学量或词库范围。");
      return;
    }
    if (window.CIJING && typeof window.CIJING.fillWordList === "function") {
      window.CIJING.fillWordList(words);
      window.CIJING.setMode("read");
      const total = todayWordTotal();
      window.CIJING.toast(
        total > words.length
          ? "今天共有 " + total + " 个任务词，一次最多填入 " + words.length + " 个，已填入前 " + words.length + " 个"
          : "已填入今天的新词和复习词，共 " + words.length + " 个，点「生成今日阅读」"
      );
    }
  }

  /* ---------- cloud sync bridge ---------- */
  function cloneJSON(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function isSessionActive() {
    return !!(state.session && state.index < state.queue.length);
  }

  function exportState() {
    return {
      plan: cloneJSON(plan),
      progress: cloneJSON(progress),
      carry: load(STORE.carry, []),
      session: cloneJSON(load(STORE.session, null))
    };
  }

  // 把合并后的会话（今天的队列和进行位置）应用到本机，让手机和电脑停在同一张卡片
  function applySessionState(nextSession) {
    const today = todayKey();
    const valid = nextSession && typeof nextSession === "object" && nextSession.date === today &&
      Array.isArray(nextSession.queue) && nextSession.queue.length;
    if (!valid) {
      const saved = load(STORE.session, null);
      if (saved && saved.date !== today) {
        try { localStorage.removeItem(STORE.session); } catch (err) { /* ignore */ }
        if (state.session) { state.session = null; state.queue = []; state.index = 0; }
      }
      return false;
    }
    const index = Math.min(Math.max(0, Number(nextSession.index) || 0), nextSession.queue.length);
    const saved = load(STORE.session, null);
    const sameQueue = saved && Array.isArray(saved.queue) &&
      JSON.stringify(saved.queue) === JSON.stringify(nextSession.queue);
    if (sameQueue && Number(saved.index) === index && state.session) {
      // 队列和位置都没变，不打断当前界面，只更新存档
      save(STORE.session, { date: nextSession.date, queue: nextSession.queue, index: index, plan: nextSession.plan || null });
      return false;
    }
    const planForSession = nextSession.plan || buildPlan();
    save(STORE.session, { date: nextSession.date, queue: nextSession.queue, index: index, plan: planForSession });
    state.queue = nextSession.queue.slice();
    state.index = index;
    state.revealed = false;
    state.spellingValue = "";
    state.lastSpoken = "";
    state.session = {
      plan: planForSession,
      newSet: new Set((planForSession && planForSession.newWords) || []),
      total: state.queue.length,
      startReviews: (planForSession && planForSession.reviews && planForSession.reviews.length) || 0,
      startNew: (planForSession && planForSession.newWords && planForSession.newWords.length) || 0,
      results: { known: 0, fuzzy: 0, unknown: 0 },
      mistakes: []
    };
    if (state.mode === "study") {
      if (state.index >= state.queue.length) finishSession();
      else renderCard();
    }
    return true;
  }

  function importState(next) {
    if (!next || typeof next !== "object") return false;
    const previousDailyNew = plan.dailyNew;
    plan = normalizePlan(next.plan || plan);
    progress = normalizeProgress(next.progress || progress);
    const nextCarry = Array.isArray(next.carry) ? next.carry : load(STORE.carry, []);
    orderedCache = null;
    save(STORE.plan, plan);
    save(STORE.progress, progress);
    save(STORE.carry, nextCarry);
    applySessionState(next.session);
    renderProgress();
    renderSide();
    if (!isSessionActive()) {
      if (state.mode === "study" && !state.session) {
        const saved = load(STORE.session, null);
        if (saved && saved.date === todayKey() && Array.isArray(saved.queue) && saved.index < saved.queue.length) {
          resumeSession();
        } else {
          renderSessionEmpty("今天的任务是 " + plan.dailyNew + " 个新词 + 到期的复习词。点下面的按钮开始。");
        }
      } else if (state.mode === "study" && previousDailyNew !== plan.dailyNew) {
        renderSessionEmpty("今天的任务是 " + plan.dailyNew + " 个新词 + 到期的复习词。点下面的按钮开始。");
      }
    }
    return true;
  }

  /* ---------- mode switch ---------- */
  function setMode(mode, silent) {
    state.mode = mode;
    document.body.setAttribute("data-mode", mode);
    $$("#modeSwitch button").forEach(function (b) {
      const active = b.dataset.mode === mode;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
    });
    $("#studyLayout").hidden = mode !== "study";
    $("#readLayout").hidden = mode !== "read";
    if (mode === "study") {
      renderProgress();
      renderSide();
      if (!state.session) {
        const saved = load(STORE.session, null);
        if (saved && saved.date === todayKey() && Array.isArray(saved.queue) && saved.index < saved.queue.length) {
          resumeSession();
        } else if (!state.queue.length) {
          renderSessionEmpty("今天还没有开始。" + (BANK.length ? "词库已就绪，点下面的按钮开始。" : ""));
        }
      } else if (state.index < state.queue.length) {
        renderCard();
      } else {
        finishSession();
      }
    }
    save(STORE.plan, plan);
    if (!silent) window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------- keyboard ---------- */
  function onKey(e) {
    if (state.mode !== "study") return;
    const tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea") return;
    if (!state.session) return;
    if (e.key === " " && !state.revealed) {
      e.preventDefault();
      state.revealed = true;
      renderCard();
      return;
    }
    if (!state.revealed) return;
    const map = { "1": "known", "2": "fuzzy", "3": "unknown", a: "known", s: "fuzzy", d: "unknown" };
    const status = map[e.key.toLowerCase()];
    if (status) {
      e.preventDefault();
      answer(status);
    }
  }

  /* ---------- init ---------- */
  function init() {
    if (!BANK.length) {
      renderSessionEmpty("词库加载失败：找不到 redbook_words.js。请确认文件和网页在同一目录。");
      return;
    }
    if (!progress.startedAt) {
      progress.startedAt = todayKey();
      save(STORE.progress, progress);
    }

    $$("#modeSwitch button").forEach(function (b) {
      b.addEventListener("click", function () { setMode(b.dataset.mode); });
    });

    $("#planBtn").addEventListener("click", openPlan);
    $("#savePlan").addEventListener("click", savePlan);
    $("#resetPlan").addEventListener("click", resetProgress);
    $("#dailyNewSeg").addEventListener("click", function (e) {
      const btn = e.target.closest("button[data-value]");
      if (!btn) return;
      $$("#dailyNewSeg button").forEach(function (b) { b.classList.toggle("active", b === btn); });
    });
    $("#orderSeg").addEventListener("click", function (e) {
      const btn = e.target.closest("button[data-value]");
      if (!btn) return;
      $$("#orderSeg button").forEach(function (b) { b.classList.toggle("active", b === btn); });
    });
    $("#studyToReadBtn").addEventListener("click", sendToReader);
    const studiedBtn = $("#viewStudiedBtn");
    if (studiedBtn) studiedBtn.addEventListener("click", function () { openTodayWordsModal("studied"); });
    const pendingBtn = $("#viewPendingBtn");
    if (pendingBtn) pendingBtn.addEventListener("click", function () { openTodayWordsModal("pending"); });
    $$(".close-modal").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const modal = btn.closest(".modal");
        if (modal) modal.hidden = true;
        if ($$(".modal").every(function (m) { return m.hidden; })) {
          document.body.classList.remove("modal-open");
        }
      });
    });
    $$(".modal").forEach(function (m) {
      m.addEventListener("mousedown", function (e) { if (e.target === m) closeModals(); });
    });
    document.addEventListener("keydown", onKey);

    renderProgress();
    renderSide();
    renderSessionEmpty("今天的任务是 " + plan.dailyNew + " 个新词 + 到期的复习词。点下面的按钮开始。");
    setMode("study", true);
  }

  window.CIJING_STUDY = {
    setMode: setMode,
    openPlan: openPlan,
    todayWords: todayWords,
    todayWordTotal: todayWordTotal,
    todayTaskCounts: todayTaskCounts,
    todayStudiedDetails: todayStudiedDetails,
    todayPendingDetails: todayPendingDetails,
    openTodayWordsModal: openTodayWordsModal,
    todayWordLimit: TODAY_WORD_LIMIT,
    get plan() { return plan; },
    get progress() { return progress; },
    exportState: exportState,
    importState: importState,
    isSessionActive: isSessionActive,
    findSynonym: function (word) {
      const item = BY_WORD.get(String(word || "").toLowerCase());
      return item ? findSynonym(item) : null;
    },
    bank: BANK
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
