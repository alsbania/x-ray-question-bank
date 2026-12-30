/*
 * XR·151 quiz engine — pure, dependency-free logic shared by the page and tests.
 * Loaded as a classic script so index.html also works when opened from disk.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.QuizEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;
  const TYPE_LABELS = Object.freeze({
    single: '单选题',
    multiple: '多选题',
    judge: '判断题'
  });
  const ERROR_TAGS = Object.freeze([
    '概念混淆',
    '参数记忆',
    '结构辨析',
    '原理理解',
    '审题偏差',
    '应用场景'
  ]);

  function sortedUnique(values) {
    return Array.from(new Set(values || [])).sort();
  }

  function isCorrect(question, selected) {
    const expected = sortedUnique(question.answer);
    const actual = sortedUnique(selected);
    return expected.length === actual.length && expected.every((key, index) => key === actual[index]);
  }

  /** Full grade detail for the feedback panel. Multi-select is all-or-nothing. */
  function judgeAnswer(question, selected) {
    const chosen = sortedUnique(selected);
    const answer = sortedUnique(question.answer);
    const missing = answer.filter((key) => !chosen.includes(key));
    const extra = chosen.filter((key) => !answer.includes(key));
    const selectedCorrect = chosen.filter((key) => answer.includes(key));
    const correct = missing.length === 0 && extra.length === 0;
    return {
      correct: correct,
      partial: !correct && selectedCorrect.length > 0,
      selected: chosen,
      answer: answer,
      missing: missing,
      extra: extra,
      selectedCorrect: selectedCorrect
    };
  }

  /** Single choice replaces a selection, multiple choice toggles, judges are single. */
  function nextSelection(question, selected, key) {
    const validKeys = (question.options || []).map((option) => option.key);
    const current = Array.from(new Set(selected || []));
    if (!validKeys.includes(key)) return current;
    if (question.type === 'multiple') {
      return current.includes(key) ? current.filter((item) => item !== key) : current.concat(key);
    }
    return [key];
  }

  function createState() {
    return {
      attempts: 0,
      correctCount: 0,
      lastCorrect: null,
      lastSelected: [],
      lastAt: null,
      wrongCount: 0,
      inWrongBook: false,
      resolved: false,
      lastWrongSelected: [],
      lastWrongAt: null
    };
  }

  function emptyProgress() {
    return { version: VERSION, updatedAt: null, questions: {} };
  }

  function cloneProgress(progress) {
    const questions = {};
    const source = (progress && progress.questions) || {};
    for (const id of Object.keys(source)) {
      const state = Object.assign(createState(), source[id]);
      state.lastSelected = Array.isArray(state.lastSelected) ? state.lastSelected.slice() : [];
      state.lastWrongSelected = Array.isArray(state.lastWrongSelected) ? state.lastWrongSelected.slice() : [];
      questions[id] = state;
    }
    return {
      version: VERSION,
      updatedAt: progress && Number.isFinite(progress.updatedAt) ? progress.updatedAt : null,
      questions: questions
    };
  }

  function nonNegativeInt(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
  }

  /** Tolerantly load progress from localStorage. Unknown ids and junk are dropped. */
  function normalizeLoadedProgress(raw, questions) {
    if (!raw || typeof raw !== 'object' || raw.version !== VERSION || !raw.questions || typeof raw.questions !== 'object') {
      return emptyProgress();
    }
    const next = emptyProgress();
    next.updatedAt = Number.isFinite(raw.updatedAt) ? raw.updatedAt : null;
    for (const question of questions || []) {
      const saved = raw.questions[question.id];
      if (!saved || typeof saved !== 'object') continue;
      const attempts = nonNegativeInt(saved.attempts);
      if (attempts === 0) continue;
      const keys = new Set((question.options || []).map((option) => option.key));
      const cleanSelection = (value) => Array.from(new Set(Array.isArray(value) ? value : []))
        .filter((key) => keys.has(key));
      const wrongCount = Math.min(attempts, nonNegativeInt(saved.wrongCount));
      const inWrongBook = saved.inWrongBook === true && wrongCount > 0;
      next.questions[question.id] = {
        attempts: attempts,
        correctCount: Math.min(attempts, nonNegativeInt(saved.correctCount)),
        lastCorrect: saved.lastCorrect === true,
        lastSelected: cleanSelection(saved.lastSelected),
        lastAt: Number.isFinite(saved.lastAt) ? saved.lastAt : null,
        wrongCount: wrongCount,
        inWrongBook: inWrongBook,
        resolved: inWrongBook && saved.resolved === true,
        lastWrongSelected: cleanSelection(saved.lastWrongSelected),
        lastWrongAt: Number.isFinite(saved.lastWrongAt) ? saved.lastWrongAt : null
      };
    }
    return next;
  }

  /**
   * Record one submitted answer. Returns a new progress object; the input is untouched.
   * - A wrong answer (re)opens the wrong-book entry and clears "mastered".
   * - A correct answer while in the wrong book marks it mastered, but keeps it archived.
   */
  function recordAttempt(progress, question, selected, now) {
    const at = Number.isFinite(now) ? now : Date.now();
    const next = cloneProgress(progress);
    const state = next.questions[question.id] || createState();
    const chosen = Array.from(new Set(selected || []));
    const result = judgeAnswer(question, chosen);

    state.attempts += 1;
    state.lastSelected = chosen;
    state.lastAt = at;
    if (result.correct) {
      state.correctCount += 1;
      state.lastCorrect = true;
      if (state.inWrongBook) state.resolved = true;
    } else {
      state.lastCorrect = false;
      state.wrongCount += 1;
      state.inWrongBook = true;
      state.resolved = false;
      state.lastWrongSelected = chosen;
      state.lastWrongAt = at;
    }
    next.questions[question.id] = state;
    next.updatedAt = at;
    return { progress: next, result: result };
  }

  /** Remove from the wrong-book without erasing attempt history. */
  function removeFromWrongBook(progress, questionId) {
    const next = cloneProgress(progress);
    const state = next.questions[questionId];
    if (state && state.wrongCount > 0) state.inWrongBook = false;
    return next;
  }

  /** Undo add/remove; resolution status and attempt history stay intact. */
  function setWrongBookMembership(progress, questionId, inBook) {
    const next = cloneProgress(progress);
    const state = next.questions[questionId];
    if (state && state.wrongCount > 0) state.inWrongBook = inBook === true;
    return next;
  }

  function restoreToWrongBook(progress, questionId) {
    return setWrongBookMembership(progress, questionId, true);
  }

  function getWrongEntries(progress, questions, filter) {
    const mode = filter || 'all';
    const entries = [];
    for (const question of questions || []) {
      const state = progress && progress.questions && progress.questions[question.id];
      if (!state || !state.inWrongBook || state.wrongCount === 0) continue;
      if (mode === 'pending' && state.resolved) continue;
      if (mode === 'mastered' && !state.resolved) continue;
      entries.push({ question: question, state: state });
    }
    entries.sort((left, right) => {
      const resolvedDelta = Number(left.state.resolved) - Number(right.state.resolved);
      if (resolvedDelta !== 0) return resolvedDelta;
      const timeDelta = (right.state.lastWrongAt || 0) - (left.state.lastWrongAt || 0);
      if (timeDelta !== 0) return timeDelta;
      return left.question.id.localeCompare(right.question.id);
    });
    return entries;
  }

  function makeEmptyStats(total) {
    return {
      total: total || 0,
      attempted: 0,
      totalAttempts: 0,
      totalCorrect: 0,
      accuracy: null,
      wrongBook: 0,
      wrongPending: 0,
      wrongMastered: 0
    };
  }

  /** Overall and per-module progress, computed from the per-question state. */
  function getStats(progress, questions) {
    const overall = makeEmptyStats(questions ? questions.length : 0);
    const byModule = {};
    for (const question of questions || []) {
      if (!byModule[question.module]) byModule[question.module] = makeEmptyStats(0);
      const moduleStats = byModule[question.module];
      moduleStats.total += 1;

      const state = progress && progress.questions && progress.questions[question.id];
      if (!state || state.attempts === 0) continue;
      for (const bucket of [overall, moduleStats]) {
        bucket.attempted += 1;
        bucket.totalAttempts += state.attempts;
        bucket.totalCorrect += state.correctCount;
        if (state.inWrongBook) {
          bucket.wrongBook += 1;
          if (state.resolved) bucket.wrongMastered += 1;
          else bucket.wrongPending += 1;
        }
      }
    }
    const finalize = (bucket) => {
      bucket.accuracy = bucket.totalAttempts > 0 ? bucket.totalCorrect / bucket.totalAttempts : null;
    };
    finalize(overall);
    for (const id of Object.keys(byModule)) finalize(byModule[id]);
    return Object.assign(overall, {
      coverage: overall.total > 0 ? overall.attempted / overall.total : 0,
      byModule: byModule
    });
  }

  /** Summarise a round. Unanswered questions count as not correct, never as wrong. */
  function summarizeRound(order, records) {
    const summary = {
      total: order.length,
      answered: 0,
      correct: 0,
      wrong: 0,
      unanswered: 0,
      accuracy: null,
      wrongIds: [],
      unansweredIds: []
    };
    for (const id of order) {
      const record = records && records[id];
      if (!record) {
        summary.unanswered += 1;
        summary.unansweredIds.push(id);
        continue;
      }
      summary.answered += 1;
      if (record.correct === true) summary.correct += 1;
      else {
        summary.wrong += 1;
        summary.wrongIds.push(id);
      }
    }
    summary.accuracy = summary.answered > 0 ? summary.correct / summary.answered : null;
    return summary;
  }

  function createSession(options) {
    const now = Number.isFinite(options.now) ? options.now : Date.now();
    return {
      scopeKey: options.scopeKey,
      label: options.label || '',
      order: (options.order || []).slice(),
      index: 0,
      draft: {},
      records: {},
      finished: false,
      startedAt: now
    };
  }

  function isValidSession(session, questions) {
    if (!session || typeof session !== 'object') return false;
    if (typeof session.scopeKey !== 'string' || !Array.isArray(session.order) || session.order.length === 0) {
      return false;
    }
    const known = new Set((questions || []).map((question) => question.id));
    if (!session.order.every((id) => known.has(id))) return false;
    if (!Number.isInteger(session.index) || session.index < 0 || session.index >= session.order.length) return false;
    if (!session.records || typeof session.records !== 'object') return false;
    if (!session.draft || typeof session.draft !== 'object') return false;
    return true;
  }

  function shuffle(items, random) {
    const rng = typeof random === 'function' ? random : Math.random;
    const result = (items || []).slice();
    for (let i = result.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      const swap = result[i];
      result[i] = result[j];
      result[j] = swap;
    }
    return result;
  }

  return Object.freeze({
    VERSION: VERSION,
    TYPE_LABELS: TYPE_LABELS,
    ERROR_TAGS: ERROR_TAGS,
    isCorrect: isCorrect,
    judgeAnswer: judgeAnswer,
    nextSelection: nextSelection,
    emptyProgress: emptyProgress,
    normalizeLoadedProgress: normalizeLoadedProgress,
    recordAttempt: recordAttempt,
    removeFromWrongBook: removeFromWrongBook,
    setWrongBookMembership: setWrongBookMembership,
    restoreToWrongBook: restoreToWrongBook,
    getWrongEntries: getWrongEntries,
    getStats: getStats,
    summarizeRound: summarizeRound,
    createSession: createSession,
    isValidSession: isValidSession,
    shuffle: shuffle
  });
});
