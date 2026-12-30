/* XR·151 — page controller. Classic script, no bundler, no runtime dependencies. */
(function () {
  'use strict';

  const DATA = window.XR_DATA;
  const E = window.QuizEngine;
  const main = document.getElementById('main');

  if (!DATA || !E) {
    if (main) {
      main.innerHTML = '<div class="shell" style="padding:80px 0"><h1>题库数据加载失败</h1><p>请刷新页面重试；如果仍然失败，请检查 assets/js/engine.js 与 assets/js/questions.js 是否存在。</p></div>';
    }
    return;
  }

  const QUESTIONS = DATA.questions;
  const MODULES = DATA.modules;
  const BY_ID = new Map(QUESTIONS.map((question) => [question.id, question]));
  const MODULE_BY_ID = new Map(MODULES.map((module) => [module.id, module]));
  const ALL_IDS = QUESTIONS.map((question) => question.id);

  const STORAGE_KEYS = {
    progress: 'xr151.progress.v1',
    session: 'xr151.session.v1',
    favorites: 'xr151.favorites.v1'
  };

  const TYPE_HINTS = {
    single: '单选题 · 选出最符合题意的一项，再确认答案。',
    multiple: '多选题 · 选出全部正确选项；全部选对才得分，少选、多选、错选均不得分。',
    judge: '判断题 · 判断题干说法是否正确，再确认答案。'
  };

  const ICON_PATHS = {
    'arrow-right': '<path d="M5 12h14M13 6l6 6-6 6"/>',
    'arrow-left': '<path d="M19 12H5M11 18l-6-6 6-6"/>',
    'check': '<path d="M5 12.5l4.3 4.3L19 6.8"/>',
    'x': '<path d="M6 6l12 12M18 6L6 18"/>',
    'alert': '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.2M12 16.3h.01"/>',
    'refresh': '<path d="M20 11a8 8 0 1 0-2.3 6.3M20 4v7h-7"/>',
    'trash': '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>',
    'grid': '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
    'chevron-down': '<path d="M6 9l6 6 6-6"/>',
    'book': '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5zM4 18.5A2.5 2.5 0 0 1 6.5 16H20"/>',
    'list': '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
    'archive': '<rect x="3.5" y="4" width="17" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M9.5 13h5"/>',
    'clock': '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
    'spark': '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7z"/>',
    'star': '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.9z"/>'
  };

  const VIEWS = {
    home: document.getElementById('view-home'),
    practice: document.getElementById('view-practice'),
    wrong: document.getElementById('view-wrong'),
    favorites: document.getElementById('view-favorites'),
    handbook: document.getElementById('view-handbook')
  };
  const moduleListEl = document.getElementById('module-list');
  const resetDialog = document.getElementById('reset-dialog');
  const importDialog = document.getElementById('import-dialog');
  const importFileInfo = document.getElementById('import-file-info');
  const importFacts = document.getElementById('import-facts');
  const importFileInput = document.getElementById('import-file');
  const toastEl = document.getElementById('toast');

  const state = {
    progress: loadProgress(),
    session: loadSession(),
    favorites: loadFavorites(),
    wrongFilter: 'all',
    favoriteFilter: 'all',
    view: 'home',
    sheetOpen: false,
    toastTimer: null,
    storageWarned: false,
    initialised: false,
    pendingImport: null
  };

  // -----------------------------------------------------------------------
  // Utilities
  // -----------------------------------------------------------------------

  function icon(name, extraClass) {
    return `<svg class="icon${extraClass ? ` ${extraClass}` : ''}" viewBox="0 0 24 24" aria-hidden="true">${ICON_PATHS[name] || ''}</svg>`;
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (character) => {
      const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
      return map[character];
    });
  }

  function typeLabel(type) {
    return E.TYPE_LABELS[type] || type;
  }

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function scrollBehavior() {
    return prefersReducedMotion() ? 'auto' : 'smooth';
  }

  function storageGet(storage, key) {
    try {
      return storage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  function storageSet(storage, key, value) {
    try {
      storage.setItem(key, value);
      return true;
    } catch (error) {
      return false;
    }
  }

  function storageRemove(storage, key) {
    try {
      storage.removeItem(key);
    } catch (error) {
      /* private mode or disabled storage — in-memory state still works */
    }
  }

  function announceStorageIssue() {
    if (state.storageWarned) return;
    state.storageWarned = true;
    showToast('当前浏览器不允许本地保存，作答记录可能无法保留。');
  }

  function persistProgress() {
    if (!storageSet(window.localStorage, STORAGE_KEYS.progress, JSON.stringify(state.progress))) {
      announceStorageIssue();
    }
  }

  function persistSession() {
    if (!state.session) {
      storageRemove(window.sessionStorage, STORAGE_KEYS.session);
      return;
    }
    if (!storageSet(window.sessionStorage, STORAGE_KEYS.session, JSON.stringify(state.session))) {
      announceStorageIssue();
    }
  }

  function loadProgress() {
    const raw = storageGet(window.localStorage, STORAGE_KEYS.progress);
    if (!raw) return E.emptyProgress();
    try {
      return E.normalizeLoadedProgress(JSON.parse(raw), QUESTIONS);
    } catch (error) {
      return E.emptyProgress();
    }
  }

  function loadSession() {
    const raw = storageGet(window.sessionStorage, STORAGE_KEYS.session);
    if (!raw) return null;
    try {
      const saved = JSON.parse(raw);
      if (!E.isValidSession(saved, QUESTIONS)) return null;
      const orderSet = new Set(saved.order);
      const records = {};
      for (const id of saved.order) {
        const record = saved.records && saved.records[id];
        if (!record || !Array.isArray(record.selected)) continue;
        const question = BY_ID.get(id);
        const selected = orderedSelection(question, record.selected);
        if (selected.length === 0) continue;
        records[id] = { selected: selected, correct: E.isCorrect(question, selected) };
      }
      const draft = {};
      for (const [id, selectedRaw] of Object.entries(saved.draft || {})) {
        if (!orderSet.has(id) || records[id] || !Array.isArray(selectedRaw)) continue;
        const clean = orderedSelection(BY_ID.get(id), selectedRaw);
        if (clean.length > 0) draft[id] = clean;
      }
      let index = Number.isInteger(saved.index) ? saved.index : 0;
      if (index < 0 || index >= saved.order.length) index = 0;
      return {
        scopeKey: saved.scopeKey,
        label: typeof saved.label === 'string' ? saved.label : '',
        order: saved.order.slice(),
        index: index,
        draft: draft,
        records: records,
        finished: saved.finished === true,
        startedAt: Number.isFinite(saved.startedAt) ? saved.startedAt : null
      };
    } catch (error) {
      return null;
    }
  }

  function loadFavorites() {
    const raw = storageGet(window.localStorage, STORAGE_KEYS.favorites);
    if (!raw) return [];
    try {
      const saved = JSON.parse(raw);
      return Array.from(new Set(
        (Array.isArray(saved) ? saved : []).filter((id) => typeof id === 'string' && BY_ID.has(id))
      ));
    } catch (error) {
      return [];
    }
  }

  function persistFavorites() {
    if (!storageSet(window.localStorage, STORAGE_KEYS.favorites, JSON.stringify(state.favorites))) {
      announceStorageIssue();
    }
  }

  // -----------------------------------------------------------------------
  // Question helpers
  // -----------------------------------------------------------------------

  function orderedSelection(question, selected) {
    const chosen = new Set(Array.isArray(selected) ? selected : []);
    return question.options.map((option) => option.key).filter((key) => chosen.has(key));
  }

  function formatKeys(keys) {
    return keys && keys.length ? keys.join('、') : '—';
  }

  function getOption(question, key) {
    return question.options.find((option) => option.key === key);
  }

  function selectionSummary(question, keys) {
    const ordered = orderedSelection(question, keys);
    if (ordered.length === 0) return '未记录';
    if (question.type === 'judge') return ordered.join('、');
    if (ordered.length === 1) {
      const option = getOption(question, ordered[0]);
      return `${ordered[0]} · ${option ? option.text : ''}`;
    }
    return ordered.join('、');
  }

  function noteFor(question, key) {
    return (question.notes && question.notes.optionNotes && question.notes.optionNotes[key]) || '暂无补充解析。';
  }

  function formatRelativeTime(timestamp) {
    if (!Number.isFinite(timestamp)) return '时间未记录';
    const diff = Date.now() - timestamp;
    if (diff < 60 * 1000) return '刚刚';
    if (diff < 60 * 60 * 1000) return `${Math.floor(diff / (60 * 1000))} 分钟前`;
    if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / (60 * 60 * 1000))} 小时前`;
    if (diff < 7 * 24 * 60 * 60 * 1000) return `${Math.floor(diff / (24 * 60 * 60 * 1000))} 天前`;
    const date = new Date(timestamp);
    const pad = (number) => String(number).padStart(2, '0');
    return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`;
  }

  // -----------------------------------------------------------------------
  // Toast + dialog
  // -----------------------------------------------------------------------

  function hideToast() {
    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    if (toastEl) toastEl.classList.remove('is-visible');
  }

  function showToast(message, options) {
    if (!toastEl) return;
    hideToast();
    toastEl.replaceChildren();
    const text = document.createElement('span');
    text.className = 'toast__text';
    text.textContent = message;
    toastEl.appendChild(text);
    if (options && options.actionLabel && typeof options.onAction === 'function') {
      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'toast__action';
      action.textContent = options.actionLabel;
      action.addEventListener('click', () => {
        hideToast();
        options.onAction();
      });
      toastEl.appendChild(action);
    }
    toastEl.classList.add('is-visible');
    state.toastTimer = window.setTimeout(hideToast, (options && options.duration) || 5200);
  }

  function openResetDialog() {
    if (!resetDialog) return;
    if (typeof resetDialog.showModal === 'function') {
      resetDialog.showModal();
    } else if (window.confirm('清空全部学习记录？这会移除已作答记录、错题本和本轮进度，且无法恢复。')) {
      resetAllProgress();
    }
  }

  function resetAllProgress() {
    state.progress = E.emptyProgress();
    state.session = null;
    state.favorites = [];
    state.wrongFilter = 'all';
    state.favoriteFilter = 'all';
    state.sheetOpen = false;
    state.pendingImport = null;
    document.body.classList.remove('sheet-open');
    storageRemove(window.localStorage, STORAGE_KEYS.progress);
    storageRemove(window.sessionStorage, STORAGE_KEYS.session);
    storageRemove(window.localStorage, STORAGE_KEYS.favorites);
    if (resetDialog && resetDialog.open) resetDialog.close();
    if (importDialog && importDialog.open) importDialog.close();
    updateHeader();
    hideToast();
    goTo('#/home');
    showToast('学习记录已清空，可以重新开始。');
  }

  // -----------------------------------------------------------------------
  // Navigation + header
  // -----------------------------------------------------------------------

  function parseRoute() {
    const raw = location.hash.startsWith('#/') ? location.hash.slice(2) : '';
    const parts = raw.split('?');
    const name = (parts[0] || 'home').replace(/\/+$/, '') || 'home';
    const query = parts.slice(1).join('?');
    return { name: name, params: new URLSearchParams(query) };
  }

  function practiceHash(scopeKey) {
    return `#/practice?scope=${encodeURIComponent(scopeKey)}`;
  }

  function goTo(hash) {
    if (location.hash === hash) {
      handleRoute(false);
    } else {
      location.hash = hash;
    }
  }

  function sanitiseScope(raw) {
    if (raw === 'all' || raw === 'random' || raw === 'wrong' || raw === 'wrong-all' || raw === 'single' || raw === 'favorites') return raw;
    if (/^module-0[1-7]$/.test(raw || '')) return raw;
    return 'all';
  }

  function clearSheetState() {
    state.sheetOpen = false;
    document.body.classList.remove('sheet-open');
  }

  function setView(name) {
    state.view = name;
    for (const [key, element] of Object.entries(VIEWS)) {
      element.hidden = key !== name;
    }
    const navKey = name === 'handbook' ? 'home' : name;
    document.querySelectorAll('[data-nav]').forEach((link) => {
      const isActive = link.dataset.nav === navKey;
      link.classList.toggle('is-active', isActive);
      if (isActive) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    if (name === 'home') document.title = 'XR·151｜X线成像技术及设备 · 课程刷题档案';
    else if (name === 'wrong') document.title = '错题本｜XR·151 课程刷题档案';
    else if (name === 'favorites') document.title = '收藏夹｜XR·151 课程刷题档案';
    else if (name === 'handbook') document.title = '考前速记｜XR·151 课程刷题档案';
    else document.title = '刷题｜XR·151 课程刷题档案';
  }

  function updateHeader() {
    const stats = E.getStats(state.progress, QUESTIONS);
    const badge = document.querySelector('[data-wrong-badge]');
    if (badge) {
      badge.textContent = String(stats.wrongPending);
      badge.hidden = stats.wrongPending === 0;
    }
    const favoriteBadge = document.querySelector('[data-fav-badge]');
    if (favoriteBadge) {
      favoriteBadge.textContent = String(state.favorites.length);
      favoriteBadge.hidden = state.favorites.length === 0;
    }
    const top = document.querySelector('[data-top-progress]');
    if (top) top.textContent = `已练 ${stats.attempted} / ${QUESTIONS.length}`;
  }

  function focusView(name) {
    const element = VIEWS[name];
    if (!element) return;
    window.requestAnimationFrame(() => {
      if (state.view === name) element.focus({ preventScroll: true });
    });
  }

  function handleRoute(isInitial) {
    clearSheetState();
    const route = parseRoute();

    if (route.name === 'wrong') {
      setView('wrong');
      renderWrong();
      updateHeader();
      if (!isInitial) {
        window.scrollTo({ top: 0, behavior: 'auto' });
        focusView('wrong');
      }
      return;
    }

    if (route.name === 'favorites') {
      setView('favorites');
      renderFavorites();
      updateHeader();
      if (!isInitial) {
        window.scrollTo({ top: 0, behavior: 'auto' });
        focusView('favorites');
      }
      return;
    }

    if (route.name === 'handbook') {
      setView('handbook');
      const focusedChapter = renderHandbook(route.params.get('chapter'));
      updateHeader();
      if (!isInitial && !focusedChapter) {
        window.scrollTo({ top: 0, behavior: 'auto' });
        focusView('handbook');
      }
      return;
    }

    if (route.name === 'practice') {
      const scope = sanitiseScope(route.params.get('scope'));
      if (!state.session || state.session.scopeKey !== scope) {
        if (scope === 'single') {
          goTo('#/wrong');
          return;
        }
        const created = createNewSession(scope, scope === 'all' || scope.startsWith('module-') ? { startAt: 'first-unanswered' } : {});
        if (!created) {
          if (scope === 'wrong' || scope === 'wrong-all') {
            setView('wrong');
            renderWrong();
            updateHeader();
            if (!isInitial) {
              window.scrollTo({ top: 0, behavior: 'auto' });
              focusView('wrong');
            }
            showToast('目前没有可以重练的错题。');
          } else if (scope === 'favorites') {
            setView('favorites');
            renderFavorites();
            updateHeader();
            if (!isInitial) {
              window.scrollTo({ top: 0, behavior: 'auto' });
              focusView('favorites');
            }
            showToast('还没有收藏的题目，先在刷题时点星标收藏吧。');
          } else {
            goTo('#/home');
          }
          return;
        }
      }
      setView('practice');
      renderPractice();
      updateHeader();
      if (!isInitial) {
        window.scrollTo({ top: 0, behavior: 'auto' });
        focusView('practice');
      }
      return;
    }

    if (route.name !== 'home') {
      goTo('#/home');
      return;
    }

    setView('home');
    renderHome();
    updateHeader();
    if (!isInitial) {
      window.scrollTo({ top: 0, behavior: 'auto' });
      focusView('home');
    }
  }

  // -----------------------------------------------------------------------
  // Session scope + lifecycle
  // -----------------------------------------------------------------------

  function scopeDisplayName(scopeKey) {
    if (scopeKey === 'all') return '全部题目';
    if (scopeKey === 'random') return '随机 20 题';
    if (scopeKey === 'wrong') return '待巩固错题';
    if (scopeKey === 'wrong-all') return '全部错题';
    if (scopeKey === 'favorites') return '收藏题目';
    if (scopeKey === 'single') return '单题重练';
    const match = /^module-(0[1-7])$/.exec(scopeKey);
    if (match) {
      const module = MODULE_BY_ID.get(match[1]);
      return module ? `${module.id} ${module.short}` : '模块练习';
    }
    return '练习';
  }

  function getScopeOrder(scopeKey) {
    if (scopeKey === 'all') return ALL_IDS.slice();
    const moduleMatch = /^module-(0[1-7])$/.exec(scopeKey);
    if (moduleMatch) return QUESTIONS.filter((question) => question.module === moduleMatch[1]).map((question) => question.id);
    if (scopeKey === 'random') return E.shuffle(ALL_IDS).slice(0, 20);
    if (scopeKey === 'wrong') return E.getWrongEntries(state.progress, QUESTIONS, 'pending').map((entry) => entry.question.id);
    if (scopeKey === 'wrong-all') return E.getWrongEntries(state.progress, QUESTIONS, 'all').map((entry) => entry.question.id);
    if (scopeKey === 'favorites') return state.favorites.filter((id) => BY_ID.has(id));
    return [];
  }

  function createNewSession(scopeKey, options) {
    const settings = options || {};
    let order = settings.order && settings.order.length ? settings.order.slice() : getScopeOrder(scopeKey);
    order = Array.from(new Set(order.filter((id) => BY_ID.has(id))));
    if (order.length === 0) return false;

    const session = E.createSession({
      scopeKey: scopeKey,
      label: settings.label || scopeDisplayName(scopeKey),
      order: order,
      now: Date.now()
    });
    if (settings.startAt === 'first-unanswered') {
      const firstFresh = order.findIndex((id) => {
        const questionState = state.progress.questions[id];
        return !questionState || questionState.attempts === 0;
      });
      session.index = firstFresh >= 0 ? firstFresh : 0;
    }
    state.session = session;
    persistSession();
    return true;
  }

  function openPractice(scopeKey, options) {
    const created = createNewSession(scopeKey, options || {});
    if (!created) {
      if (scopeKey === 'wrong' || scopeKey === 'wrong-all') {
        goTo('#/wrong');
        showToast('目前没有可以重练的错题。');
      } else if (scopeKey === 'favorites') {
        goTo('#/favorites');
        showToast('还没有收藏的题目，先在刷题时点星标收藏吧。');
      } else {
        showToast('暂时没有可练习的题目。');
      }
      return;
    }
    goTo(practiceHash(scopeKey));
  }

  function handlePrimaryPractice() {
    if (state.session && !state.session.finished) {
      goTo(practiceHash(state.session.scopeKey));
      return;
    }
    openPractice('all', { startAt: 'first-unanswered' });
  }

  function handleNavPractice() {
    if (state.session && !state.session.finished) {
      goTo(practiceHash(state.session.scopeKey));
      return;
    }
    openPractice('all', { startAt: 'first-unanswered' });
  }

  function currentQuestion() {
    if (!state.session) return null;
    return BY_ID.get(state.session.order[state.session.index]) || null;
  }

  function getNextTarget(session) {
    if (!session) return null;
    for (let index = session.index + 1; index < session.order.length; index += 1) {
      if (!session.records[session.order[index]]) return { index: index, label: '下一题' };
    }
    for (let index = 0; index < session.index; index += 1) {
      if (!session.records[session.order[index]]) return { index: index, label: '下一道未答题' };
    }
    return null;
  }

  function getPracticeMeta(session) {
    const scope = session.scopeKey;
    if (scope === 'all') {
      return {
        eyebrow: 'ALL QUESTIONS / 全部题目',
        title: '全部题目',
        sub: '按模块顺序练习 151 道课程原题。可以随时通过答题卡跳转，已提交的答案会保留在本轮中。'
      };
    }
    const moduleMatch = /^module-(0[1-7])$/.exec(scope);
    if (moduleMatch) {
      const module = MODULE_BY_ID.get(moduleMatch[1]);
      return {
        eyebrow: `MODULE ${module.id} / ${module.kicker}`,
        title: module.title,
        sub: `${module.blurb} 本模块共 ${module.count} 题。`
      };
    }
    if (scope === 'random') {
      return {
        eyebrow: 'RANDOM SET / 随机抽题',
        title: '随机 20 题',
        sub: '从 151 道题中随机抽取 20 题，混合题型与模块，检验真实掌握度。'
      };
    }
    if (scope === 'wrong') {
      return {
        eyebrow: 'MISTAKE RETRY / 错题回访',
        title: '错题重练 · 待巩固',
        sub: '只练还没掌握的错题。重练答对后，它们会自动归入「已掌握」；再次答错则重新回到待巩固。'
      };
    }
    if (scope === 'wrong-all') {
      return {
        eyebrow: 'MISTAKE RETRY / 全部错题',
        title: '错题重练 · 全部错题',
        sub: '把错题本里的题全部重练一遍，包括已经标记为「已掌握」的题。'
      };
    }
    if (scope === 'favorites') {
      return {
        eyebrow: 'FAVORITES / 收藏重练',
        title: '收藏重练',
        sub: '集中重练你标星收藏的题。答完后仍可随时取消收藏，收藏列表在「收藏」页。'
      };
    }
    return {
      eyebrow: 'SINGLE RETRY / 单题重练',
      title: '单题重练',
      sub: '把这一题彻底弄懂：先独立作答，再读逐项理由与错因。'
    };
  }

  function scrollPracticeTop() {
    const top = VIEWS.practice.getBoundingClientRect().top + window.scrollY - 76;
    window.scrollTo({ top: Math.max(0, top), behavior: scrollBehavior() });
  }

  function focusElement(selector) {
    window.requestAnimationFrame(() => {
      const element = VIEWS.practice.querySelector(selector);
      if (element) element.focus({ preventScroll: true });
    });
  }

  function updateStaticCounts() {
    const optionCount = (DATA.meta && DATA.meta.optionCount)
      || QUESTIONS.reduce((total, question) => total + question.options.length, 0);
    setText('[data-hero-total]', String(QUESTIONS.length));
    setText('[data-hero-options]', String(optionCount));
    setText('[data-hero-modules]', String(MODULES.length));
    setText('[data-total-questions]', String(QUESTIONS.length));
  }

  // -----------------------------------------------------------------------
  // Home
  // -----------------------------------------------------------------------

  function setText(selector, text) {
    const element = document.querySelector(selector);
    if (element) element.textContent = text;
  }

  function renderHome() {
    const stats = E.getStats(state.progress, QUESTIONS);
    const total = QUESTIONS.length;

    setText('[data-stat-attempted]', String(stats.attempted));
    setText('[data-stat-accuracy]', stats.accuracy === null ? '—' : `${Math.round(stats.accuracy * 100)}%`);
    setText('[data-stat-pending]', String(stats.wrongPending));
    setText('[data-stat-mastered]', String(stats.wrongMastered));

    if (stats.attempted === 0) {
      setText('[data-stat-attempted-note]', '从第一道题开始');
    } else if (stats.attempted >= total) {
      setText('[data-stat-attempted-note]', '151 道题已全部练过');
    } else {
      setText('[data-stat-attempted-note]', `还剩 ${total - stats.attempted} 道未练`);
    }
    setText('[data-stat-attempts-note]', stats.totalAttempts > 0 ? `累计作答 ${stats.totalAttempts} 次` : '还没有作答记录');

    const primaryLabel = document.querySelector('[data-primary-practice-label]');
    if (primaryLabel) {
      if (state.session && !state.session.finished) primaryLabel.textContent = '继续本轮';
      else if (stats.attempted > 0) primaryLabel.textContent = '继续刷题';
      else primaryLabel.textContent = '开始刷题';
    }

    const heroWrongCount = document.querySelector('[data-hero-wrong-count]');
    if (heroWrongCount) {
      heroWrongCount.textContent = String(stats.wrongBook);
      heroWrongCount.hidden = stats.wrongBook === 0;
    }

    const hint = document.querySelector('[data-desk-hint]');
    if (hint) {
      if (state.session && !state.session.finished) {
        hint.textContent = `上一轮「${state.session.label}」进行到第 ${state.session.index + 1} / ${state.session.order.length} 题，点击「继续本轮」接着来。`;
      } else if (stats.attempted === 0) {
        hint.textContent = '从任意模块开始，或直接刷全部题目。每题提交后立即显示逐项理由与错因。';
      } else if (stats.wrongPending > 0) {
        hint.textContent = `还有 ${stats.wrongPending} 道错题待巩固。回访一次，比多刷十道新题更值。`;
      } else if (stats.attempted >= total) {
        hint.textContent = '151 道题已全部练过。可以重刷错题本，或随机抽 20 题保持手感。';
      } else {
        hint.textContent = `已覆盖 ${stats.attempted} / ${total} 题，继续把剩下的知识点补齐。`;
      }
    }

    renderModules(stats);
  }

  function renderModules(stats) {
    if (!moduleListEl) return;
    moduleListEl.innerHTML = MODULES.map((module, index) => {
      const moduleStats = stats.byModule[module.id] || { attempted: 0, total: module.count };
      const percent = module.count > 0 ? Math.round((moduleStats.attempted / module.count) * 100) : 0;
      const types = [];
      if (module.types.single) types.push(`单选 ${module.types.single}`);
      if (module.types.multiple) types.push(`多选 ${module.types.multiple}`);
      if (module.types.judge) types.push(`判断 ${module.types.judge}`);
      return `<button class="module-row" type="button" data-action="start-module" data-module="${esc(module.id)}" style="--row:${index}">
        <span class="module-row__index" aria-hidden="true">${esc(module.id)}</span>
        <span class="module-row__main">
          <span class="module-row__kicker">${esc(module.kicker)}</span>
          <span class="module-row__title">${esc(module.title)}</span>
          <span class="module-row__blurb">${esc(module.blurb)}</span>
        </span>
        <span class="module-row__meta">
          <span class="module-row__count">${module.count}<small>题</small></span>
          <span class="module-row__types">${esc(types.join(' · '))}</span>
        </span>
        <span class="module-row__progress" aria-label="已练 ${moduleStats.attempted} / ${module.count} 题">
          <span class="module-row__bar"><span style="width:${percent}%"></span></span>
          <span class="module-row__progress-text">已练 ${moduleStats.attempted} / ${module.count}</span>
        </span>
        <span class="module-row__arrow" aria-hidden="true">${icon('arrow-right')}</span>
      </button>`;
    }).join('');
  }

  // -----------------------------------------------------------------------
  // Practice rendering
  // -----------------------------------------------------------------------

  function keyboardHint(question) {
    const sep = '<span class="keyboard-hint__sep">·</span>';
    if (question.type === 'judge') {
      return `<p class="keyboard-hint"><kbd class="kbd">1</kbd> 对 <kbd class="kbd">2</kbd> 错 ${sep} <kbd class="kbd">Enter</kbd> 确认 ${sep} <kbd class="kbd">→</kbd> 下一题</p>`;
    }
    return `<p class="keyboard-hint"><kbd class="kbd">A–E</kbd> 选择 ${sep} <kbd class="kbd">Enter</kbd> 确认 ${sep} <kbd class="kbd">→</kbd> 下一题</p>`;
  }

  function renderOption(question, option, selected, result) {
    const key = option.key;
    const isSelected = selected.includes(key);
    const isAnswer = question.answer.includes(key);
    let classes = 'option';
    let mark = '';
    let pressed = 'false';
    let disabled = '';

    if (!result) {
      if (isSelected) {
        classes += ' is-selected';
        pressed = 'true';
      }
    } else {
      disabled = ' disabled';
      if (isAnswer) {
        classes += ' is-correct';
        mark = icon('check');
      } else if (result.extra.includes(key)) {
        classes += ' is-wrong';
        mark = icon('x');
      } else {
        classes += ' is-muted';
      }
    }

    const shortcut = question.type === 'judge'
      ? `<span class="option__kbd">快捷键 ${key === '对' ? '1' : '2'}</span>`
      : '';

    return `<button type="button" class="${classes}" data-action="choose-option" data-key="${esc(key)}" aria-pressed="${pressed}"${disabled}>
      <span class="option__key" aria-hidden="true">${esc(key)}</span>
      <span class="option__body"><span class="option__text">${esc(option.text)}</span>${shortcut}</span>
      <span class="option__mark" aria-hidden="true">${mark}</span>
    </button>`;
  }

  function renderFeedbackItem(question, key, kind, noteLabel) {
    const option = getOption(question, key);
    return `<article class="feedback-item feedback-item--${kind}">
      <span class="feedback-item__key" aria-hidden="true">${esc(key)}</span>
      <div class="feedback-item__main">
        <p class="feedback-item__label">${esc(noteLabel)}</p>
        <p class="feedback-item__text">${esc(option ? option.text : '')}</p>
        <p class="feedback-item__note">${esc(noteFor(question, key))}</p>
      </div>
    </article>`;
  }

  function renderSourceBlock(question) {
    return `<div class="result-source">
      <div class="result-source__head">
        <h3 class="result-source__title">原题解析</h3>
        <span class="result-source__meta">FROM QUESTION BANK / 题库原文</span>
      </div>
      <p class="result-source__text">${esc(question.explanation)}</p>
    </div>`;
  }

  function renderTakeaway(question) {
    const notes = question.notes || {};
    return `<div class="takeaway">
      <span class="takeaway__mark" aria-hidden="true">NOTE</span>
      <div class="takeaway__body">
        <p class="takeaway__label">一句话记住</p>
        <p class="takeaway__text">${esc(notes.keyPoint || '')}</p>
        ${notes.errorTag ? `<span class="takeaway__tag">易错类型 · ${esc(notes.errorTag)}</span>` : ''}
      </div>
    </div>`;
  }

  function renderCaveat(question) {
    const caveat = question.notes && question.notes.caveat;
    if (!caveat) return '';
    return `<div class="caveat">
      <span class="caveat__label">口径说明</span>
      <p class="caveat__text">${esc(caveat)}</p>
    </div>`;
  }

  function renderResult(question, record) {
    const result = E.judgeAnswer(question, record.selected);
    const mode = result.correct ? 'correct' : (result.partial ? 'partial' : 'wrong');
    const selected = orderedSelection(question, record.selected);
    const correctKeys = orderedSelection(question, question.answer);
    const nextTarget = getNextTarget(state.session);

    let title;
    let subtitle;
    if (result.correct) {
      title = '判断正确，看穿了。';
      subtitle = question.type === 'multiple'
        ? '全部正确选项都选到了。下面是每一项的选择理由，再确认一遍因果。'
        : '你选到了正确选项。再看一眼理由，把“选对”变成“懂得”。';
    } else if (result.partial) {
      title = '还差一点，已经记入错题本。';
      subtitle = '你有选对的选项，也有漏选或误选。多选题必须全部选对才得分；重练答对后会归入已掌握。';
    } else {
      title = '判断有误，已记入错题本。';
      subtitle = `“${question.notes.errorTag}”是这道题最常见的失分点。先看看你选的选项错在哪里，再回到正确答案的理由。`;
    }

    const extra = orderedSelection(question, result.extra);
    const correctItems = correctKeys.map((key) => {
      const picked = selected.includes(key);
      let label = '应选 · 正确答案';
      if (result.correct) label = picked ? '你选对了 · 选择理由' : '选择理由';
      else if (picked) label = '选对 · 选择理由';
      else if (question.type === 'multiple') label = '漏选 · 正确答案';
      return renderFeedbackItem(question, key, 'correct', label);
    }).join('');

    const wrongBlock = extra.length > 0
      ? `<section class="result-block result-block--wrong" aria-labelledby="wrong-reason-title">
          <div class="result-block__head">
            <h3 class="result-block__title" id="wrong-reason-title">错因诊断 · 你选的选项</h3>
            <span class="result-block__tag">${esc(question.notes.errorTag)}</span>
          </div>
          <div class="feedback-list">${extra.map((key) => renderFeedbackItem(question, key, 'wrong', '误选 · 你选了这一项')).join('')}</div>
        </section>`
      : '';

    const correctBlock = `<section class="result-block result-block--correct" aria-labelledby="correct-reason-title">
      <div class="result-block__head">
        <h3 class="result-block__title" id="correct-reason-title">${result.correct ? '选择理由 · 为什么选它' : '正确答案 · 为什么选它'}</h3>
      </div>
      <div class="feedback-list">${correctItems}</div>
    </section>`;

    const distractors = question.options.filter((option) => !question.answer.includes(option.key) && !extra.includes(option.key));
    const more = distractors.length > 0
      ? `<details class="result-more">
          <summary>
            <span class="summary-label">${icon('list')} 其余 ${distractors.length} 个干扰项为什么错</span>
            ${icon('chevron-down', 'chevron')}
          </summary>
          <div class="distractor-list">
            ${distractors.map((option) => `<div class="distractor">
              <span class="distractor__key" aria-hidden="true">${esc(option.key)}</span>
              <div>
                <p class="distractor__text">${esc(option.text)}</p>
                <p class="distractor__note">${esc(noteFor(question, option.key))}</p>
              </div>
            </div>`).join('')}
          </div>
        </details>`
      : '';

    const resultEyebrow = result.correct
      ? 'CORRECT / 回答正确'
      : (result.partial ? 'PARTIAL / 部分选对' : 'REVIEW / 已记入错题本');
    const resultIcon = result.correct ? icon('check') : (result.partial ? icon('alert') : icon('x'));

    return `<section class="result result--${mode}" aria-label="作答结果">
      <div class="result__banner">
        <span class="result__icon" aria-hidden="true">${resultIcon}</span>
        <div class="result__titles">
          <p class="result__eyebrow">${resultEyebrow}</p>
          <h3 class="result__title" tabindex="-1">${esc(title)}</h3>
          <p class="result__subtitle">${esc(subtitle)}</p>
          <div class="result__answers">
            <span class="answer-chip answer-chip--${result.correct ? 'correct' : 'wrong'}"><span class="answer-chip__label">你的答案</span><strong>${esc(formatKeys(selected))}</strong></span>
            <span class="answer-chip answer-chip--correct"><span class="answer-chip__label">标准答案</span><strong>${esc(formatKeys(correctKeys))}</strong></span>
          </div>
        </div>
      </div>
      ${wrongBlock}
      ${correctBlock}
      ${renderSourceBlock(question)}
      ${renderTakeaway(question)}
      ${renderCaveat(question)}
      ${more}
      <div class="result__actions">
        <button class="text-btn text-btn--quiet" type="button" data-action="redo-question">${icon('refresh')} 重做本题</button>
        <div class="result__actions-right">
          <button class="btn btn--ink btn--lg" type="button" data-action="next-question">${esc(nextTarget ? nextTarget.label : '查看本轮小结')} ${icon(nextTarget ? 'arrow-right' : 'check')}</button>
        </div>
      </div>
    </section>`;
  }

  function renderSheet(session) {
    const summary = E.summarizeRound(session.order, session.records);
    const cells = session.order.map((id, index) => {
      const question = BY_ID.get(id);
      const record = session.records[id];
      const isCurrent = index === session.index;
      const drafted = !record && session.draft[id] && session.draft[id].length > 0;
      let classes = 'sheet-cell';
      let stateText = '未作答';
      if (record) {
        classes += record.correct ? ' is-correct' : ' is-wrong';
        stateText = record.correct ? '已答对' : '已答错';
      } else if (drafted) {
        classes += ' is-drafted';
        stateText = '已选择，未提交';
      }
      if (isCurrent) classes += ' is-current';
      return `<button type="button" class="${classes}" data-action="jump-question" data-index="${index}" aria-label="第 ${index + 1} 题，${esc(question.id)}，${stateText}${isCurrent ? '，当前题' : ''}"${isCurrent ? ' aria-current="true"' : ''}>${index + 1}</button>`;
    }).join('');

    return `<div class="sheet" id="answer-sheet" role="region" aria-label="本轮答题卡">
      <div class="sheet__head">
        <div>
          <p class="kicker">ANSWER SHEET</p>
          <h2 class="sheet__title">本轮答题卡</h2>
        </div>
        <button class="sheet__close" type="button" data-action="sheet-close" aria-label="关闭答题卡">${icon('x')}</button>
      </div>
      <div class="sheet__legend" aria-label="图例">
        <span class="sheet__legend-item"><span class="legend-dot legend-dot--correct"></span>答对 ${summary.correct}</span>
        <span class="sheet__legend-item"><span class="legend-dot legend-dot--wrong"></span>答错 ${summary.wrong}</span>
        <span class="sheet__legend-item"><span class="legend-dot legend-dot--draft"></span>已选未交</span>
        <span class="sheet__legend-item"><span class="legend-dot legend-dot--current"></span>当前</span>
      </div>
      <div class="sheet__grid" aria-label="题号导航">${cells}</div>
      <div class="sheet__foot">
        <p class="sheet__hint">点击题号可跳转，已提交的答案不会丢。已答 ${summary.answered} / ${summary.total} 题。</p>
        <button class="btn btn--outline" type="button" data-action="finish-round"${summary.answered === 0 ? ' disabled' : ''}>结束本轮</button>
      </div>
    </div>`;
  }

  function isFavorite(questionId) {
    return state.favorites.includes(questionId);
  }

  function favoriteButtonMarkup(question, options) {
    const active = isFavorite(question.id);
    const showText = !options || options.text !== false;
    return `<button class="fav-btn${active ? ' is-active' : ''}" type="button" data-action="toggle-favorite" data-id="${esc(question.id)}" aria-pressed="${active ? 'true' : 'false'}" aria-label="${active ? '取消收藏本题' : '收藏本题'}" title="${active ? '取消收藏' : '收藏'}">${icon('star')}${showText ? `<span>${active ? '已收藏' : '收藏'}</span>` : ''}</button>`;
  }

  function renderPractice() {
    const session = state.session;
    if (!session) {
      goTo('#/home');
      return;
    }
    if (session.finished) {
      VIEWS.practice.innerHTML = renderSummary(session);
      return;
    }
    const question = currentQuestion();
    if (!question) {
      goTo('#/home');
      return;
    }

    const meta = getPracticeMeta(session);
    const module = MODULE_BY_ID.get(question.module);
    const summary = E.summarizeRound(session.order, session.records);
    const record = session.records[question.id] || null;
    const submitted = Boolean(record);
    const result = record ? E.judgeAnswer(question, record.selected) : null;
    const selected = submitted ? orderedSelection(question, record.selected) : orderedSelection(question, session.draft[question.id] || []);
    const percent = summary.total > 0 ? Math.round((summary.answered / summary.total) * 100) : 0;
    const statusText = submitted ? (record.correct ? '已答对' : '已答错 · 已入错题本') : '未作答';
    const statusClass = submitted ? (record.correct ? ' is-correct' : ' is-wrong') : '';
    const options = question.options.map((option) => renderOption(question, option, selected, result)).join('');

    const inner = `<div class="practice-head shell">
        <div class="practice-head__left">
          <a class="back-link" href="#/home">${icon('arrow-left')} 学习台</a>
          <p class="kicker">${esc(meta.eyebrow)}</p>
          <h1 class="practice-head__title">${esc(meta.title)}</h1>
          <p class="practice-head__sub">${esc(meta.sub)}</p>
        </div>
        <div class="practice-head__tools">
          <div class="round-meter" aria-label="本轮进度">
            <span class="round-meter__label">本轮进度</span>
            <span class="round-meter__value"><strong>${summary.answered}</strong> / ${summary.total} 题</span>
            <span class="round-meter__bar"><span style="width:${percent}%"></span></span>
          </div>
          <button class="btn btn--outline sheet-toggle" type="button" data-action="sheet-toggle" aria-controls="answer-sheet" aria-expanded="false">${icon('grid')} 答题卡 <span>${summary.answered}/${summary.total}</span></button>
        </div>
      </div>
      <div class="practice-layout shell">
        <div class="question-column">
          <article class="question-card" aria-labelledby="question-stem">
            <header class="question-card__head">
              <div class="question-meta">
                <span class="code-pill">${esc(question.module)} / Q${String(question.number).padStart(2, '0')}</span>
                <span class="type-tag type-tag--${esc(question.type)}">${esc(typeLabel(question.type))}</span>
                <span class="question-meta__module">${esc(module ? module.title : '')}</span>
              </div>
              <div class="question-card__tools">
                <span class="question-card__status${statusClass}">${statusText}</span>
                ${favoriteButtonMarkup(question)}
              </div>
            </header>
            <h2 class="question-card__stem" id="question-stem" tabindex="-1">${esc(question.stem)}</h2>
            <p class="question-card__hint">${esc(TYPE_HINTS[question.type] || '')}</p>
            <div class="options${question.type === 'judge' ? ' options--judge' : ''}" data-type="${esc(question.type)}" role="group" aria-labelledby="question-stem">
              ${options}
            </div>
            ${submitted
              ? renderResult(question, record)
              : `<div class="question-actions">
                  ${keyboardHint(question)}
                  <button class="btn btn--ink btn--lg" type="button" data-action="submit-answer"${selected.length === 0 ? ' disabled' : ''}>确认答案 ${icon('arrow-right')}</button>
                </div>`}
          </article>
        </div>
        ${renderSheet(session)}
        <button class="sheet-backdrop" type="button" data-action="sheet-close" aria-label="关闭答题卡" tabindex="-1"></button>
      </div>`;

    VIEWS.practice.innerHTML = inner;
  }

  function renderSummary(session) {
    const summary = E.summarizeRound(session.order, session.records);
    const meta = getPracticeMeta(session);
    const percent = summary.accuracy === null ? 0 : Math.round(summary.accuracy * 100);

    let title;
    let lede;
    if (summary.unanswered === 0 && summary.wrong === 0) {
      title = '这一轮，全部看穿。';
      lede = `${summary.total} 道题全部答对。可以再练一轮巩固手感，或回到学习台挑下一个模块。`;
    } else if (summary.wrong > 0) {
      title = summary.correct > 0 ? '错题已被看见。' : '这一轮的错题，已经归档。';
      lede = `本轮答对 ${summary.correct} 题，答错 ${summary.wrong} 题${summary.unanswered > 0 ? `，还有 ${summary.unanswered} 题未作答` : ''}。答错的题已收进错题本，逐项理由正在等你回看。`;
    } else {
      title = '本轮还没做完。';
      lede = `还有 ${summary.unanswered} 道题未作答。可以继续本轮，也可以重新开始这一轮。`;
    }

    const extraActions = [];
    if (summary.unanswered > 0) {
      extraActions.push(`<button class="btn btn--outline btn--lg" type="button" data-action="resume-round">继续未答题（${summary.unanswered}）${icon('arrow-right')}</button>`);
    }
    if (summary.wrong > 0) {
      extraActions.push(`<a class="btn btn--amber btn--lg" href="#/wrong">回看错题本 ${icon('arrow-right')}</a>`);
    }
    extraActions.push(`<button class="btn ${summary.unanswered === 0 && summary.wrong === 0 ? 'btn--ink' : 'btn--outline'} btn--lg" type="button" data-action="retry-round">${summary.unanswered === 0 && summary.wrong === 0 ? '再练一轮' : '重练本轮'} ${icon('refresh')}</button>`);
    extraActions.push(`<a class="btn btn--outline btn--lg" href="#/home">返回学习台</a>`);

    return `<div class="summary-wrap shell">
      <section class="summary-card" aria-labelledby="summary-title">
        <p class="kicker">ROUND SUMMARY / 本轮小结 · ${esc(meta.eyebrow)}</p>
        <h1 class="summary-card__title" id="summary-title" tabindex="-1">${esc(title)}</h1>
        <p class="summary-card__lede">${esc(lede)}</p>
        <div class="summary-score">
          <div class="summary-score__dial" style="--score:${percent}" role="img" aria-label="本轮正确率 ${percent}%">
            <div class="summary-score__dial-inner">
              <span class="summary-score__percent">${percent}<small>%</small></span>
              <span class="summary-score__caption">正确率 · 按已答题计算</span>
            </div>
          </div>
          <div class="summary-counts">
            <div class="summary-count"><span class="summary-count__label">答对</span><span class="summary-count__value summary-count__value--correct">${summary.correct}</span></div>
            <div class="summary-count"><span class="summary-count__label">答错</span><span class="summary-count__value summary-count__value--wrong">${summary.wrong}</span></div>
            <div class="summary-count"><span class="summary-count__label">未作答</span><span class="summary-count__value">${summary.unanswered}</span></div>
          </div>
        </div>
        <div class="summary-actions">${extraActions.join('')}</div>
        <p class="summary-note">本轮共 ${summary.total} 题。作答记录已计入学习进度；错题会自动进入错题本，重练答对后归为已掌握。</p>
      </section>
    </div>`;
  }

  // -----------------------------------------------------------------------
  // Practice interactions
  // -----------------------------------------------------------------------

  function updateSelectionUI(question, selected, focusSubmit) {
    const selectedSet = new Set(selected);
    VIEWS.practice.querySelectorAll('[data-action="choose-option"]').forEach((button) => {
      const isChosen = selectedSet.has(button.dataset.key);
      button.classList.toggle('is-selected', isChosen);
      button.setAttribute('aria-pressed', isChosen ? 'true' : 'false');
    });
    const submit = VIEWS.practice.querySelector('[data-action="submit-answer"]');
    if (submit) {
      submit.disabled = selected.length === 0;
      if (focusSubmit && selected.length > 0) submit.focus({ preventScroll: true });
    }
    const currentCell = VIEWS.practice.querySelector('.sheet-cell.is-current');
    if (currentCell) {
      currentCell.classList.toggle('is-drafted', selected.length > 0);
      const question = currentQuestion();
      const baseLabel = currentCell.getAttribute('aria-label') || '';
      if (question) {
        const prefix = baseLabel.replace(/，已选择，未提交|，未作答/g, '');
        currentCell.setAttribute('aria-label', `${prefix}，${selected.length > 0 ? '已选择，未提交' : '未作答'}`);
      }
    }
  }

  function selectOption(key, options) {
    const session = state.session;
    const question = currentQuestion();
    if (!session || !question || session.records[question.id]) return;
    const previous = session.draft[question.id] || [];
    const next = E.nextSelection(question, previous, key);
    if (next.length === 0) delete session.draft[question.id];
    else session.draft[question.id] = next;
    persistSession();
    updateSelectionUI(question, next, Boolean(options && options.focusSubmit));
  }

  function submitCurrent() {
    const session = state.session;
    const question = currentQuestion();
    if (!session || !question || session.records[question.id]) return;
    const selected = orderedSelection(question, session.draft[question.id] || []);
    if (selected.length === 0) return;

    const outcome = E.recordAttempt(state.progress, question, selected, Date.now());
    state.progress = outcome.progress;
    persistProgress();
    session.records[question.id] = { selected: selected, correct: outcome.result.correct };
    delete session.draft[question.id];
    persistSession();
    clearSheetState();
    renderPractice();
    updateHeader();

    const resultTitle = VIEWS.practice.querySelector('.result__title');
    const resultElement = VIEWS.practice.querySelector('.result');
    if (resultTitle) resultTitle.focus({ preventScroll: true });
    if (resultElement) {
      window.requestAnimationFrame(() => {
        resultElement.scrollIntoView({ behavior: scrollBehavior(), block: 'nearest' });
      });
    }
  }

  function advanceAfterSubmit() {
    const session = state.session;
    if (!session || session.finished) return;
    const question = currentQuestion();
    if (!question || !session.records[question.id]) return;
    const target = getNextTarget(session);
    if (!target) {
      finishRound();
      return;
    }
    session.index = target.index;
    persistSession();
    renderPractice();
    scrollPracticeTop();
    focusElement('.question-card__stem');
  }

  function finishRound() {
    const session = state.session;
    if (!session) return;
    const summary = E.summarizeRound(session.order, session.records);
    if (summary.answered === 0) return;
    session.finished = true;
    persistSession();
    clearSheetState();
    renderPractice();
    updateHeader();
    window.scrollTo({ top: 0, behavior: 'auto' });
    window.requestAnimationFrame(() => {
      const title = VIEWS.practice.querySelector('#summary-title');
      if (title) title.focus({ preventScroll: true });
    });
  }

  function resumeRound() {
    const session = state.session;
    if (!session) return;
    const firstUnanswered = session.order.findIndex((id) => !session.records[id]);
    if (firstUnanswered < 0) return;
    session.finished = false;
    session.index = firstUnanswered;
    persistSession();
    renderPractice();
    scrollPracticeTop();
    focusElement('.question-card__stem');
  }

  function restartRound() {
    const session = state.session;
    if (!session) return;
    state.session = E.createSession({
      scopeKey: session.scopeKey,
      label: session.label,
      order: session.order,
      now: Date.now()
    });
    persistSession();
    clearSheetState();
    renderPractice();
    updateHeader();
    scrollPracticeTop();
    focusElement('.question-card__stem');
  }

  function jumpTo(index) {
    const session = state.session;
    if (!session || !Number.isInteger(index) || index < 0 || index >= session.order.length) return;
    session.index = index;
    persistSession();
    clearSheetState();
    renderPractice();
    scrollPracticeTop();
    focusElement('.question-card__stem');
  }

  function redoCurrent() {
    const session = state.session;
    const question = currentQuestion();
    if (!session || !question) return;
    delete session.records[question.id];
    delete session.draft[question.id];
    persistSession();
    renderPractice();
    focusElement('.question-card__stem');
  }

  function setSheetOpen(open, returnFocus, focusClose) {
    const sheet = VIEWS.practice.querySelector('.sheet');
    if (!sheet) {
      clearSheetState();
      return;
    }
    const backdrop = VIEWS.practice.querySelector('.sheet-backdrop');
    const toggle = VIEWS.practice.querySelector('[data-action="sheet-toggle"]');
    state.sheetOpen = Boolean(open);
    sheet.classList.toggle('is-open', state.sheetOpen);
    if (backdrop) backdrop.classList.toggle('is-open', state.sheetOpen);
    if (toggle) toggle.setAttribute('aria-expanded', state.sheetOpen ? 'true' : 'false');
    document.body.classList.toggle('sheet-open', state.sheetOpen);
    if (state.sheetOpen && focusClose) {
      const close = sheet.querySelector('.sheet__close');
      if (close) {
        window.requestAnimationFrame(() => {
          if (state.sheetOpen && sheet.classList.contains('is-open')) close.focus({ preventScroll: true });
        });
      }
    } else if (returnFocus && toggle) {
      toggle.focus({ preventScroll: true });
    }
  }

  // -----------------------------------------------------------------------
  // Wrong-book
  // -----------------------------------------------------------------------

  function renderWrong() {
    const allEntries = E.getWrongEntries(state.progress, QUESTIONS, 'all');
    const pending = allEntries.filter((entry) => !entry.state.resolved);
    const mastered = allEntries.filter((entry) => entry.state.resolved);
    const filters = ['all', 'pending', 'mastered'];
    if (!filters.includes(state.wrongFilter)) state.wrongFilter = 'all';
    const entries = E.getWrongEntries(state.progress, QUESTIONS, state.wrongFilter);
    const masteryRate = allEntries.length > 0 ? Math.round((mastered.length / allEntries.length) * 100) : 0;
    const counts = { all: allEntries.length, pending: pending.length, mastered: mastered.length };

    let primaryAction;
    if (pending.length > 0) {
      primaryAction = `<button class="btn btn--amber btn--lg" type="button" data-action="wrong-retry-pending">重练待巩固 ${pending.length} 题 ${icon('arrow-right')}</button>`;
    } else if (allEntries.length > 0) {
      primaryAction = `<button class="btn btn--amber btn--lg" type="button" data-action="wrong-retry-all">重练全部错题 ${icon('arrow-right')}</button>`;
    } else {
      primaryAction = `<a class="btn btn--amber btn--lg" href="#/practice?scope=all" data-action="start-first-round">去刷第一轮 ${icon('arrow-right')}</a>`;
    }
    const secondaryAction = pending.length > 0 && allEntries.length > pending.length
      ? `<button class="btn btn--ghost-light btn--lg" type="button" data-action="wrong-retry-all">重练全部错题（${allEntries.length}）</button>`
      : '';

    const filterLabels = { all: '全部', pending: '待巩固', mastered: '已掌握' };
    const filterButtons = filters.map((key) => `<button class="segmented__btn${state.wrongFilter === key ? ' is-active' : ''}" type="button" data-action="wrong-filter" data-filter="${key}" aria-pressed="${state.wrongFilter === key ? 'true' : 'false'}">${filterLabels[key]}<span class="segmented__count">${counts[key]}</span></button>`).join('');

    let body;
    if (entries.length > 0) {
      body = `<div class="wrong-list">${entries.map((entry) => renderWrongCard(entry.question, entry.state)).join('')}</div>`;
    } else if (allEntries.length === 0) {
      body = `<div class="empty-state">
        <div class="empty-state__art" aria-hidden="true">${icon('archive')}</div>
        <h2 class="empty-state__title">错题本还空着。</h2>
        <p class="empty-state__copy">去刷一轮题吧。答错的题会自动收进这里，保留你的上次误选、易错类型和逐项解析；重练答对后会自动归为「已掌握」。</p>
        <div class="empty-state__actions">
          <a class="btn btn--ink btn--lg" href="#/practice?scope=all" data-action="start-first-round">去刷第一轮 ${icon('arrow-right')}</a>
        </div>
      </div>`;
    } else if (state.wrongFilter === 'pending') {
      body = `<div class="empty-state">
        <div class="empty-state__art" aria-hidden="true">${icon('check')}</div>
        <h2 class="empty-state__title">待巩固的错题清零了。</h2>
        <p class="empty-state__copy">目前错题本里的题都已掌握。可以再重练全部错题，或回到学习台继续刷题。</p>
        <div class="empty-state__actions">
          <button class="btn btn--outline" type="button" data-action="wrong-filter" data-filter="all">查看全部错题</button>
          <button class="btn btn--ink" type="button" data-action="wrong-retry-all">重练全部错题 ${icon('arrow-right')}</button>
        </div>
      </div>`;
    } else {
      body = `<div class="empty-state">
        <div class="empty-state__art" aria-hidden="true">${icon('clock')}</div>
        <h2 class="empty-state__title">还没有已掌握的错题。</h2>
        <p class="empty-state__copy">把「待巩固」里的错题重练并答对一次，它们就会自动出现在这里，同时保留完整的错题记录。</p>
        <div class="empty-state__actions">
          <button class="btn btn--outline" type="button" data-action="wrong-filter" data-filter="all">查看全部错题</button>
        </div>
      </div>`;
    }

    VIEWS.wrong.innerHTML = `<div class="archive-head">
        <div class="archive-head__inner shell">
          <div>
            <p class="eyebrow"><span class="eyebrow__line" aria-hidden="true"></span>MISTAKE ARCHIVE / 错题回访</p>
            <h1 class="archive-head__title">错题不是收藏，<br><span>是待办。</span></h1>
            <p class="archive-head__lede">每道错题都保留上次误选、错因与解析。重练答对一次，就会归入「已掌握」；再次答错，则会重新回到待巩固。</p>
            <div class="archive-head__actions">
              ${primaryAction}
              ${secondaryAction}
            </div>
          </div>
          <div class="archive-score" role="group" aria-label="错题掌握概况">
            <div class="archive-score__ring" style="--p:${masteryRate}" role="img" aria-label="${allEntries.length > 0 ? `错题掌握率 ${masteryRate}%` : '暂无错题'}">
              <span class="archive-score__value">${allEntries.length > 0 ? `${masteryRate}%` : '—'}<small>${allEntries.length > 0 ? '错题掌握率' : '暂无错题'}</small></span>
            </div>
            <ul class="archive-score__counts">
              <li><strong>${pending.length}</strong><span>待巩固</span></li>
              <li><strong>${mastered.length}</strong><span>已掌握</span></li>
            </ul>
          </div>
        </div>
      </div>
      <div class="wrong-body shell">
        <div class="wrong-toolbar">
          <div class="segmented" role="group" aria-label="筛选错题">${filterButtons}</div>
          <p class="wrong-toolbar__note">${allEntries.length > 0 ? '最近答错的题排在最前' : '答错的题会自动出现在这里'}</p>
        </div>
        ${body}
      </div>`;
  }

  function renderWrongCard(question, questionState) {
    const mastered = questionState.resolved === true;
    const lastChoice = selectionSummary(question, questionState.lastWrongSelected);
    return `<article class="wrong-card${mastered ? ' is-mastered' : ''}" data-id="${esc(question.id)}">
      <div class="wrong-card__head">
        <span class="code-pill">${esc(question.id.replace('-', ' / Q'))}</span>
        <span class="type-tag type-tag--${esc(question.type)}">${esc(typeLabel(question.type))}</span>
        <span class="status-tag status-tag--${mastered ? 'mastered' : 'pending'}">${mastered ? '已掌握' : '待巩固'}</span>
        <span class="wrong-card__count">累计答错 ${questionState.wrongCount} 次</span>
      </div>
      <h2 class="wrong-card__stem">${esc(question.stem)}</h2>
      <div class="wrong-card__meta">
        <span class="wrong-card__choice">上次误选 <strong>${esc(lastChoice)}</strong></span>
        <span>${esc(formatRelativeTime(questionState.lastWrongAt))}</span>
      </div>
      <div class="wrong-card__actions">
        <button class="text-btn" type="button" data-action="wrong-retry-one" data-id="${esc(question.id)}">${icon('refresh')} 重练这题</button>
        <button class="text-btn text-btn--danger" type="button" data-action="wrong-remove" data-id="${esc(question.id)}">${icon('trash')} 移出错题本</button>
      </div>
      <details class="wrong-detail">
        <summary><span class="summary-label">${icon('book')} 展开答案与逐项解析</span>${icon('chevron-down', 'chevron')}</summary>
        <div class="wrong-detail__body">${renderAnswerReview(question)}</div>
      </details>
    </article>`;
  }

  function renderAnswerReview(question) {
    const keys = orderedSelection(question, question.answer);
    const options = question.options.map((option) => {
      const isCorrect = question.answer.includes(option.key);
      return `<li class="review-option${isCorrect ? ' is-correct' : ''}">
        <span class="review-option__key" aria-hidden="true">${esc(option.key)}</span>
        <div class="review-option__main">
          <p class="review-option__text">${esc(option.text)}</p>
          <p class="review-option__note">${esc(noteFor(question, option.key))}</p>
        </div>
        <span class="review-option__tag">${isCorrect ? '应选' : '干扰项'}</span>
      </li>`;
    }).join('');

    return `<p class="review-answer"><span>标准答案</span><strong>${esc(formatKeys(keys))}</strong></p>
      <ul class="review-options">${options}</ul>
      ${renderSourceBlock(question)}
      ${renderTakeaway(question)}
      ${renderCaveat(question)}`;
  }

  function setWrongFilter(filter) {
    if (!['all', 'pending', 'mastered'].includes(filter)) return;
    state.wrongFilter = filter;
    renderWrong();
    const activeButton = VIEWS.wrong.querySelector(`[data-action="wrong-filter"][data-filter="${filter}"]`);
    if (activeButton) activeButton.focus({ preventScroll: true });
  }

  function removeWrongEntry(id) {
    const question = BY_ID.get(id);
    if (!question) return;
    const existing = state.progress.questions[id];
    if (!existing || !existing.inWrongBook) return;
    state.progress = E.removeFromWrongBook(state.progress, id);
    persistProgress();
    updateHeader();
    if (state.view === 'wrong') renderWrong();
    if (state.view === 'home') renderHome();
    showToast(`已移出错题本：${question.id}`, {
      actionLabel: '撤销',
      onAction: () => {
        state.progress = E.restoreToWrongBook(state.progress, id);
        persistProgress();
        updateHeader();
        if (state.view === 'wrong') renderWrong();
        else if (state.view === 'home') renderHome();
        else if (state.view === 'practice' && state.session && !state.session.finished) renderPractice();
        showToast('已恢复到错题本。');
      }
    });
  }

  // -----------------------------------------------------------------------
  // Favorites
  // -----------------------------------------------------------------------

  function paintFavoriteButton(button, active) {
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
    button.setAttribute('aria-label', active ? '取消收藏本题' : '收藏本题');
    button.title = active ? '取消收藏' : '收藏';
    const label = button.querySelector('span');
    if (label) label.textContent = active ? '已收藏' : '收藏';
  }

  function toggleFavorite(id) {
    const question = BY_ID.get(id);
    if (!question) return;
    const index = state.favorites.indexOf(id);
    let active;
    if (index >= 0) {
      state.favorites.splice(index, 1);
      active = false;
    } else {
      state.favorites.unshift(id);
      active = true;
    }
    persistFavorites();
    updateHeader();
    document.querySelectorAll('[data-action="toggle-favorite"]').forEach((button) => {
      if (button.dataset.id === id) paintFavoriteButton(button, active);
    });
    if (state.view === 'favorites') {
      renderFavorites();
      focusView('favorites');
    }
    const message = active ? `已收藏：${question.id}` : `已取消收藏：${question.id}`;
    showToast(message);
  }

  function favoriteModules() {
    const counts = new Map();
    for (const id of state.favorites) {
      const question = BY_ID.get(id);
      if (!question) continue;
      counts.set(question.module, (counts.get(question.module) || 0) + 1);
    }
    return MODULES.map((module) => ({
      id: module.id,
      short: module.short,
      title: module.title,
      count: counts.get(module.id) || 0
    })).filter((module) => module.count > 0);
  }

  function renderFavorites() {
    const favoriteQuestions = state.favorites.map((id) => BY_ID.get(id)).filter(Boolean);
    const moduleCounts = favoriteModules();
    if (state.favoriteFilter !== 'all' && !moduleCounts.some((module) => module.id === state.favoriteFilter)) {
      state.favoriteFilter = 'all';
    }
    const entries = favoriteQuestions.filter((question) => state.favoriteFilter === 'all' || question.module === state.favoriteFilter);
    const filterLabels = ['all'].concat(moduleCounts.map((module) => module.id));
    const filterCounts = { all: favoriteQuestions.length };
    for (const module of moduleCounts) filterCounts[module.id] = module.count;
    const filterButtons = filterLabels.map((key) => {
      const label = key === 'all' ? '全部' : (MODULE_BY_ID.get(key) || {}).short || key;
      return `<button class="segmented__btn${state.favoriteFilter === key ? ' is-active' : ''}" type="button" data-action="favorite-filter" data-filter="${esc(key)}" aria-pressed="${state.favoriteFilter === key ? 'true' : 'false'}">${esc(label)}<span class="segmented__count">${filterCounts[key]}</span></button>`;
    }).join('');

    let body;
    if (favoriteQuestions.length === 0) {
      body = `<div class="empty-state">
        <div class="empty-state__art" aria-hidden="true">${icon('star')}</div>
        <h2 class="empty-state__title">还没有收藏的题。</h2>
        <p class="empty-state__copy">刷题时点题目右上角的星标，就能把想再看的题收进来。收藏独立于错题本，并会随本地备份一起导出。</p>
        <div class="empty-state__actions">
          <a class="btn btn--ink btn--lg" href="#/practice?scope=all" data-action="start-first-round">去刷题 ${icon('arrow-right')}</a>
        </div>
      </div>`;
    } else {
      body = `<div class="fav-list">${entries.map((question) => renderFavoriteCard(question)).join('')}</div>`;
    }

    VIEWS.favorites.innerHTML = `<div class="favorites-wrap shell">
      <div class="collection-head">
        <div class="collection-head__copy">
          <a class="back-link" href="#/home">${icon('arrow-left')} 学习台</a>
          <p class="kicker">BOOKMARKS / 收藏夹</p>
          <h1 class="collection-head__title">想再看一眼的题，<br><span>留在这里。</span></h1>
          <p class="collection-head__lede">刷题时点一下星标即可收藏。收藏独立于错题本，支持按模块筛选、展开解析和集中重练；所有收藏都会随本地备份一起导出。</p>
          <div class="collection-head__actions">
            ${favoriteQuestions.length > 0 ? `<button class="btn btn--amber btn--lg" type="button" data-action="favorites-practice-all">重练全部收藏（${favoriteQuestions.length}）${icon('arrow-right')}</button>` : ''}
            <a class="btn btn--outline btn--lg" href="#/practice?scope=all" data-action="start-first-round">去刷题</a>
          </div>
        </div>
        <div class="fav-stamp" aria-hidden="true">
          <span class="fav-stamp__star">${icon('star')}</span>
          <strong>${favoriteQuestions.length}</strong>
          <span>道已收藏</span>
        </div>
      </div>
      ${favoriteQuestions.length > 0 ? `<div class="wrong-toolbar favorite-toolbar">
        <div class="segmented" role="group" aria-label="按模块筛选收藏">${filterButtons}</div>
        <p class="wrong-toolbar__note">最近收藏的题排在最前</p>
      </div>` : ''}
      ${body}
    </div>`;
  }

  function renderFavoriteCard(question) {
    const module = MODULE_BY_ID.get(question.module);
    return `<article class="fav-card" data-id="${esc(question.id)}">
      <div class="fav-card__head">
        <span class="code-pill">${esc(question.id.replace('-', ' / Q'))}</span>
        <span class="type-tag type-tag--${esc(question.type)}">${esc(typeLabel(question.type))}</span>
        <span class="fav-card__module">${esc(module ? module.title : '')}</span>
        ${favoriteButtonMarkup(question)}
      </div>
      <h2 class="fav-card__stem">${esc(question.stem)}</h2>
      <div class="fav-card__actions">
        <button class="text-btn" type="button" data-action="fav-practice-one" data-id="${esc(question.id)}">${icon('refresh')} 重练这题</button>
      </div>
      <details class="wrong-detail">
        <summary><span class="summary-label">${icon('book')} 展开答案与逐项解析</span>${icon('chevron-down', 'chevron')}</summary>
        <div class="wrong-detail__body">${renderAnswerReview(question)}</div>
      </details>
    </article>`;
  }

  function setFavoriteFilter(filter) {
    if (filter !== 'all' && !/^0[1-7]$/.test(filter)) return;
    state.favoriteFilter = filter;
    renderFavorites();
    const activeButton = VIEWS.favorites.querySelector(`[data-action="favorite-filter"][data-filter="${filter}"]`);
    if (activeButton) activeButton.focus({ preventScroll: true });
  }

  // -----------------------------------------------------------------------
  // Local backup: export + validated, confirm-before-overwrite import
  // -----------------------------------------------------------------------

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function formatLocalDateTime(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '时间未记录';
    return `${date.getFullYear()}.${pad2(date.getMonth() + 1)}.${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }

  function formatFileStamp(date) {
    return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}-${pad2(date.getHours())}${pad2(date.getMinutes())}`;
  }

  function exportBackup() {
    const now = new Date();
    const payload = {
      app: 'xr151',
      format: 'xr151-backup',
      version: 1,
      exportedAt: now.toISOString(),
      progress: state.progress,
      favorites: state.favorites.slice()
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `xr151-backup-${formatFileStamp(now)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('备份已导出：包含作答进度、错题本与收藏。');
  }

  function validateBackupPayload(raw) {
    if (!raw || typeof raw !== 'object' || raw.format !== 'xr151-backup' || raw.version !== 1) {
      return { ok: false, message: '这不是 XR·151 的备份文件，或备份版本不兼容。' };
    }
    if (!raw.progress || typeof raw.progress !== 'object' || raw.progress.version !== E.VERSION || !raw.progress.questions || typeof raw.progress.questions !== 'object') {
      return { ok: false, message: '备份里的学习记录损坏，无法导入。' };
    }
    if (raw.favorites !== undefined && !Array.isArray(raw.favorites)) {
      return { ok: false, message: '备份里的收藏数据损坏，无法导入。' };
    }
    const normalized = E.normalizeLoadedProgress(raw.progress, QUESTIONS);
    const rawQuestionIds = Object.keys(raw.progress.questions);
    if (rawQuestionIds.length > 0 && Object.keys(normalized.questions).length === 0) {
      return { ok: false, message: '备份里的题目编号与当前题库不匹配，无法导入。' };
    }
    const favorites = Array.from(new Set(
      (raw.favorites || []).filter((id) => typeof id === 'string' && BY_ID.has(id))
    ));
    return {
      ok: true,
      progress: normalized,
      favorites: favorites,
      exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : null,
      stats: E.getStats(normalized, QUESTIONS)
    };
  }

  function openImportDialog(parsed, file) {
    state.pendingImport = parsed;
    if (importFileInfo) {
      importFileInfo.textContent = `文件：${file.name} · 备份时间：${formatLocalDateTime(parsed.exportedAt)}`;
    }
    if (importFacts) {
      importFacts.innerHTML = `<span><strong>${parsed.stats.attempted}</strong>已练题目</span><span><strong>${parsed.stats.wrongBook}</strong>错题</span><span><strong>${parsed.favorites.length}</strong>收藏</span>`;
    }
    if (importDialog && typeof importDialog.showModal === 'function') {
      importDialog.showModal();
    } else if (window.confirm('用这份备份覆盖当前学习记录？此操作无法撤销。')) {
      confirmImport();
    }
  }

  function handleImportFile(file) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('备份文件超过 5 MB，请确认文件是否正确。');
      return;
    }
    file.text().then((content) => {
      let raw;
      try {
        raw = JSON.parse(content);
      } catch (error) {
        showToast('备份文件不是合法的 JSON，无法导入。');
        return;
      }
      const parsed = validateBackupPayload(raw);
      if (!parsed.ok) {
        showToast(parsed.message);
        return;
      }
      openImportDialog(parsed, file);
    }).catch(() => {
      showToast('读取备份文件失败，请重试。');
    });
  }

  function confirmImport() {
    const pending = state.pendingImport;
    if (!pending) return;
    state.progress = E.normalizeLoadedProgress(pending.progress, QUESTIONS);
    state.favorites = pending.favorites.filter((id) => BY_ID.has(id));
    state.session = null;
    state.wrongFilter = 'all';
    state.favoriteFilter = 'all';
    state.pendingImport = null;
    clearSheetState();
    persistProgress();
    persistFavorites();
    persistSession();
    if (importDialog && importDialog.open) importDialog.close();
    hideToast();
    updateHeader();
    goTo('#/home');
    const stats = E.getStats(state.progress, QUESTIONS);
    showToast(`备份已恢复：已练 ${stats.attempted} 题，错题 ${stats.wrongBook} 道，收藏 ${state.favorites.length} 道。`);
  }

  // -----------------------------------------------------------------------
  // Exam-eve handbook (考前速记)
  // -----------------------------------------------------------------------

  function renderHandbook(chapterId) {
    const handbook = window.XR_HANDBOOK;
    if (!handbook || !Array.isArray(handbook.chapters) || handbook.chapters.length === 0) {
      VIEWS.handbook.innerHTML = `<div class="handbook-body shell">
        <div class="empty-state" style="margin-top:36px">
          <div class="empty-state__art" aria-hidden="true">${icon('book')}</div>
          <h1 class="empty-state__title">考前速记还没有生成。</h1>
          <p class="empty-state__copy">请先运行 <code>npm run build</code> 生成 assets/js/handbook.js，再刷新页面。</p>
        </div>
      </div>`;
      return false;
    }

    const validChapterId = handbook.chapters.some((chapter) => chapter.id === chapterId) ? chapterId : null;
    const nav = handbook.chapters.map((chapter) => {
      const module = MODULE_BY_ID.get(chapter.id);
      const active = chapter.id === validChapterId;
      return `<a class="handbook-nav__item${active ? ' is-active' : ''}" href="#/handbook?chapter=${esc(chapter.id)}"${active ? ' aria-current="location"' : ''}><span>${esc(chapter.id)}</span>${esc(module ? module.short : chapter.title)}</a>`;
    }).join('');

    const chapters = handbook.chapters.map((chapter) => renderHandbookChapter(chapter)).join('');
    VIEWS.handbook.innerHTML = `<header class="handbook-head">
        <div class="handbook-head__inner shell">
          <div class="handbook-head__copy">
            <a class="back-link" href="#/home">${icon('arrow-left')} 学习台</a>
            <p class="eyebrow"><span class="eyebrow__line" aria-hidden="true"></span>LAST LOOK / 考前速记</p>
            <h1 class="handbook-head__title">进考场前，<br><span>再看一眼这些。</span></h1>
            <p class="handbook-head__lede">${esc(handbook.subtitle || '')}</p>
            <p class="handbook-head__note">${esc(handbook.sourceNote || '')}</p>
          </div>
          <div class="handbook-head__stat" aria-hidden="true">
            <strong>07</strong>
            <span>MODULES / 七个模块</span>
          </div>
        </div>
      </header>
      <div class="handbook-body shell">
        <nav class="handbook-nav" aria-label="速记章节">${nav}</nav>
        <div class="handbook-chapters">${chapters}</div>
        <p class="handbook-footnote">速记只保留考前最值得回看的内容。若课程口径与临床通识有差异，以课程题库和任课教师要求为准。</p>
      </div>`;

    const navElement = VIEWS.handbook.querySelector('.handbook-nav');
    const activeNavItem = navElement && navElement.querySelector('.handbook-nav__item.is-active');
    if (navElement && activeNavItem) {
      const navRect = navElement.getBoundingClientRect();
      const itemRect = activeNavItem.getBoundingClientRect();
      navElement.scrollLeft += (itemRect.left - navRect.left) - (navRect.width - itemRect.width) / 2;
    }

    if (validChapterId) {
      window.requestAnimationFrame(() => {
        const target = document.getElementById(`handbook-chapter-${validChapterId}`);
        if (!target) return;
        target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
        const title = target.querySelector('.handbook-chapter__title');
        if (title) {
          title.setAttribute('tabindex', '-1');
          title.focus({ preventScroll: true });
        }
      });
      return true;
    }
    return false;
  }

  function renderHandbookChapter(chapter) {
    const module = MODULE_BY_ID.get(chapter.id);
    const points = (chapter.points || []).map((point) => `<div class="point">
      <dt>${esc(point.label)}</dt>
      <dd>${esc(point.text)}</dd>
    </div>`).join('');
    const facts = (chapter.facts || []).map((fact) => `<li>
      <p class="fact-head"><strong>${esc(fact.value)}</strong><span class="fact-label">${esc(fact.label)}</span></p>
      <p class="fact-text">${esc(fact.text)}</p>
    </li>`).join('');
    const pitfalls = (chapter.pitfalls || []).map((pitfall) => `<li class="pitfall">
      <p class="pitfall-confused">${esc(pitfall.confused)}</p>
      <p class="pitfall-clarify">${esc(pitfall.clarify)}</p>
    </li>`).join('');
    const recall = (chapter.recall || []).map((item, index) => `<details class="recall-item">
      <summary>
        <span class="recall-num">Q${String(index + 1).padStart(2, '0')}</span>
        <span class="recall-q">${esc(item.q)}</span>
        ${icon('chevron-down', 'chevron')}
      </summary>
      <div class="recall-answer"><span>参考答案</span><p>${esc(item.a)}</p></div>
    </details>`).join('');

    return `<article class="handbook-chapter" id="handbook-chapter-${esc(chapter.id)}">
      <header class="handbook-chapter__head">
        <span class="handbook-chapter__index" aria-hidden="true">${esc(chapter.id)}</span>
        <div class="handbook-chapter__intro">
          <p class="kicker">MODULE ${esc(chapter.id)} / ${esc(module ? module.kicker : '')}</p>
          <h2 class="handbook-chapter__title">${esc(chapter.title)}</h2>
          <p class="handbook-chapter__tagline">${esc(chapter.tagline)}</p>
        </div>
      </header>
      <div class="handbook-chapter__body">
        <div class="framework-block">
          <p class="handbook-block-label"><span>FRAMEWORK</span>知识框架</p>
          <ol class="framework-chain">${(chapter.framework || []).map((step, index) => `<li><span>${String(index + 1).padStart(2, '0')}</span>${esc(step)}</li>`).join('')}</ol>
        </div>
        <div class="handbook-grid">
          <div class="handbook-panel handbook-panel--points">
            <h3 class="handbook-panel__title" id="hb-points-${esc(chapter.id)}"><span>01</span>必背要点</h3>
            <dl class="point-list">${points}</dl>
          </div>
          <div class="handbook-side">
            <div class="handbook-panel handbook-panel--facts">
              <h3 class="handbook-panel__title" id="hb-facts-${esc(chapter.id)}"><span>02</span>数字与对比</h3>
              <ul class="facts-list">${facts}</ul>
            </div>
            <div class="handbook-panel handbook-panel--pitfalls">
              <h3 class="handbook-panel__title" id="hb-pitfalls-${esc(chapter.id)}"><span>03</span>易混辨析</h3>
              <ul class="pitfall-list">${pitfalls}</ul>
            </div>
          </div>
        </div>
        <div class="handbook-panel handbook-panel--recall">
          <h3 class="handbook-panel__title" id="hb-recall-${esc(chapter.id)}"><span>04</span>考前自测<small>先在心里回答，再展开核对</small></h3>
          <div class="recall-list">${recall}</div>
        </div>
      </div>
    </article>`;
  }

  // -----------------------------------------------------------------------
  // Global event handlers
  // -----------------------------------------------------------------------

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
    if (!target) return;
    const action = target.dataset.action;

    switch (action) {
      case 'nav-practice':
        event.preventDefault();
        handleNavPractice();
        break;
      case 'primary-practice':
        handlePrimaryPractice();
        break;
      case 'start-module':
        openPractice(`module-${target.dataset.module}`, { startAt: 'first-unanswered' });
        break;
      case 'random-practice':
        openPractice('random');
        break;
      case 'reset-progress':
        openResetDialog();
        break;
      case 'confirm-reset':
        resetAllProgress();
        break;
      case 'choose-option':
        selectOption(target.dataset.key, { focusSubmit: event.detail > 0 });
        break;
      case 'submit-answer':
        submitCurrent();
        break;
      case 'next-question':
        advanceAfterSubmit();
        break;
      case 'redo-question':
        redoCurrent();
        break;
      case 'jump-question':
        jumpTo(Number(target.dataset.index));
        break;
      case 'finish-round':
        finishRound();
        break;
      case 'resume-round':
        resumeRound();
        break;
      case 'retry-round':
        restartRound();
        break;
      case 'sheet-toggle':
        setSheetOpen(true, false, event.detail === 0);
        break;
      case 'sheet-close':
        setSheetOpen(false, true);
        break;
      case 'wrong-filter':
        setWrongFilter(target.dataset.filter);
        break;
      case 'wrong-retry-pending':
        openPractice('wrong');
        break;
      case 'wrong-retry-all':
        openPractice('wrong-all');
        break;
      case 'wrong-retry-one':
        openPractice('single', { order: [target.dataset.id], label: '单题重练' });
        break;
      case 'wrong-remove':
        removeWrongEntry(target.dataset.id);
        break;
      case 'toggle-favorite':
        toggleFavorite(target.dataset.id);
        break;
      case 'favorite-filter':
        setFavoriteFilter(target.dataset.filter);
        break;
      case 'favorites-practice-all':
        openPractice('favorites');
        break;
      case 'fav-practice-one':
        openPractice('single', { order: [target.dataset.id], label: '单题重练' });
        break;
      case 'export-backup':
        exportBackup();
        break;
      case 'import-backup':
        if (importFileInput) importFileInput.click();
        break;
      case 'confirm-import':
        confirmImport();
        break;
      case 'start-first-round':
        event.preventDefault();
        openPractice('all', { startAt: 'first-unanswered' });
        break;
      default:
        break;
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (state.view !== 'practice' || !state.session || state.session.finished) return;
    if (resetDialog && resetDialog.open) return;

    if (state.sheetOpen) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setSheetOpen(false, true);
      }
      return;
    }

    const target = event.target;
    if (target && target.closest && target.closest('input, textarea, select, [contenteditable="true"]')) return;

    const session = state.session;
    const question = currentQuestion();
    if (!question) return;
    const submitted = Boolean(session.records[question.id]);

    if (!submitted) {
      let key = null;
      if (question.type === 'judge') {
        if (event.code === 'Digit1' || event.code === 'Numpad1' || event.code === 'KeyA') key = '对';
        else if (event.code === 'Digit2' || event.code === 'Numpad2' || event.code === 'KeyB') key = '错';
      } else if (/^Key[A-E]$/.test(event.code)) {
        const candidate = event.code.slice(3);
        if (question.options.some((option) => option.key === candidate)) key = candidate;
      }
      if (key) {
        event.preventDefault();
        selectOption(key, { focusSubmit: true });
        return;
      }
      const selected = session.draft[question.id] || [];
      if (event.key === 'Enter' && selected.length > 0 && !(target && target.closest && target.closest('button, a, summary'))) {
        event.preventDefault();
        submitCurrent();
        return;
      }
    } else {
      if (event.key === 'Enter' && !(target && target.closest && target.closest('button, a, summary'))) {
        event.preventDefault();
        advanceAfterSubmit();
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        advanceAfterSubmit();
        return;
      }
    }

    if (event.key === 'ArrowLeft' && session.index > 0) {
      event.preventDefault();
      jumpTo(session.index - 1);
    }
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 980 && state.sheetOpen) setSheetOpen(false, false);
  });

  window.addEventListener('hashchange', () => handleRoute(false));

  // -----------------------------------------------------------------------
  // Boot
  // -----------------------------------------------------------------------

  if (importFileInput) {
    importFileInput.addEventListener('change', () => {
      const file = importFileInput.files && importFileInput.files[0];
      importFileInput.value = '';
      if (file) handleImportFile(file);
    });
  }
  if (importDialog) {
    importDialog.addEventListener('close', () => {
      state.pendingImport = null;
    });
  }

  for (const element of Object.values(VIEWS)) element.setAttribute('tabindex', '-1');
  updateStaticCounts();
  updateHeader();
  handleRoute(true);
  state.initialised = true;
})();
