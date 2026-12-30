'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../assets/js/engine.js');

const singleQuestion = {
  id: '01-01', module: '01', type: 'single',
  options: [{ key: 'A', text: '甲' }, { key: 'B', text: '乙' }, { key: 'C', text: '丙' }],
  answer: ['B']
};
const multipleQuestion = {
  id: '01-02', module: '01', type: 'multiple',
  options: [{ key: 'A' }, { key: 'B' }, { key: 'C' }, { key: 'D' }],
  answer: ['A', 'C', 'D']
};
const judgeQuestion = {
  id: '01-03', module: '01', type: 'judge',
  options: [{ key: '对' }, { key: '错' }],
  answer: ['错']
};
const QUESTIONS = [singleQuestion, multipleQuestion, judgeQuestion];

test('grades single, multiple and judge answers exactly', () => {
  assert.equal(E.isCorrect(singleQuestion, ['B']), true);
  assert.equal(E.isCorrect(singleQuestion, ['A']), false);
  assert.equal(E.isCorrect(multipleQuestion, ['D', 'A', 'C']), true);
  assert.equal(E.isCorrect(multipleQuestion, ['A', 'C']), false);
  assert.equal(E.isCorrect(multipleQuestion, ['A', 'B', 'C', 'D']), false);
  assert.equal(E.isCorrect(judgeQuestion, ['错']), true);
  assert.equal(E.isCorrect(judgeQuestion, ['对']), false);
});

test('judgeAnswer separates missed and wrongly added options', () => {
  const partial = E.judgeAnswer(multipleQuestion, ['A', 'B']);
  assert.equal(partial.correct, false);
  assert.equal(partial.partial, true);
  assert.deepEqual(partial.missing, ['C', 'D']);
  assert.deepEqual(partial.extra, ['B']);
  assert.deepEqual(partial.selectedCorrect, ['A']);
  const wrong = E.judgeAnswer(singleQuestion, ['A']);
  assert.equal(wrong.partial, false);
  assert.deepEqual(wrong.missing, ['B']);
  assert.deepEqual(wrong.extra, ['A']);
});

test('nextSelection replaces for single/judge and toggles for multiple', () => {
  assert.deepEqual(E.nextSelection(singleQuestion, ['A'], 'B'), ['B']);
  assert.deepEqual(E.nextSelection(judgeQuestion, ['对'], '错'), ['错']);
  assert.deepEqual(E.nextSelection(multipleQuestion, ['A'], 'C'), ['A', 'C']);
  assert.deepEqual(E.nextSelection(multipleQuestion, ['A', 'C'], 'A'), ['C']);
  assert.deepEqual(E.nextSelection(multipleQuestion, ['A'], 'Z'), ['A']);
  assert.deepEqual(E.nextSelection(singleQuestion, ['A'], 'B'), ['B']);
});

test('recordAttempt opens the wrong book, counts wrong attempts, and resolves on a correct retry', () => {
  const empty = E.emptyProgress();
  const first = E.recordAttempt(empty, singleQuestion, ['A'], 1000);
  assert.equal(first.result.correct, false);
  assert.deepEqual(empty.questions, {}, 'input progress must not be mutated');
  let progress = first.progress;
  let state = progress.questions['01-01'];
  assert.equal(state.attempts, 1);
  assert.equal(state.wrongCount, 1);
  assert.equal(state.inWrongBook, true);
  assert.equal(state.resolved, false);
  assert.deepEqual(state.lastWrongSelected, ['A']);

  const second = E.recordAttempt(progress, singleQuestion, ['C'], 2000);
  progress = second.progress;
  state = progress.questions['01-01'];
  assert.equal(state.wrongCount, 2);
  assert.equal(state.attempts, 2);
  assert.equal(state.lastWrongAt, 2000);
  assert.deepEqual(state.lastWrongSelected, ['C']);

  const retry = E.recordAttempt(progress, singleQuestion, ['B'], 3000);
  progress = retry.progress;
  state = progress.questions['01-01'];
  assert.equal(retry.result.correct, true);
  assert.equal(state.correctCount, 1);
  assert.equal(state.resolved, true);
  assert.equal(state.inWrongBook, true, 'mastered questions stay in the archive');

  const regressed = E.recordAttempt(progress, singleQuestion, ['C'], 4000);
  state = regressed.progress.questions['01-01'];
  assert.equal(state.wrongCount, 3);
  assert.equal(state.resolved, false);
  assert.equal(state.inWrongBook, true);
});

test('a question first answered correctly never enters the wrong book', () => {
  const { progress } = E.recordAttempt(E.emptyProgress(), singleQuestion, ['B'], 1);
  assert.equal(progress.questions['01-01'].inWrongBook, false);
  assert.equal(progress.questions['01-01'].wrongCount, 0);
  assert.equal(E.getWrongEntries(progress, QUESTIONS).length, 0);
});

test('removing from the wrong book preserves attempts and restore brings it back', () => {
  let { progress } = E.recordAttempt(E.emptyProgress(), singleQuestion, ['A'], 1);
  ({ progress } = E.recordAttempt(progress, singleQuestion, ['B'], 2));
  const removed = E.removeFromWrongBook(progress, '01-01');
  assert.equal(removed.questions['01-01'].inWrongBook, false);
  assert.equal(removed.questions['01-01'].resolved, true);
  assert.equal(removed.questions['01-01'].attempts, 2);
  assert.equal(removed.questions['01-01'].wrongCount, 1);
  assert.equal(E.getWrongEntries(removed, QUESTIONS).length, 0);

  const restored = E.restoreToWrongBook(removed, '01-01');
  assert.equal(restored.questions['01-01'].inWrongBook, true);
  assert.equal(restored.questions['01-01'].resolved, true);

  const wrongAgain = E.recordAttempt(restored, singleQuestion, ['A'], 3).progress;
  assert.equal(wrongAgain.questions['01-01'].resolved, false);
  assert.equal(wrongAgain.questions['01-01'].wrongCount, 2);

  const correctAfterRemoval = E.recordAttempt(removed, singleQuestion, ['B'], 4).progress;
  assert.equal(correctAfterRemoval.questions['01-01'].inWrongBook, false);
  assert.equal(correctAfterRemoval.questions['01-01'].attempts, 3);
});

test('getWrongEntries filters and orders pending before mastered', () => {
  let progress = E.emptyProgress();
  ({ progress } = E.recordAttempt(progress, singleQuestion, ['A'], 100));
  ({ progress } = E.recordAttempt(progress, multipleQuestion, ['A'], 300));
  ({ progress } = E.recordAttempt(progress, multipleQuestion, ['A', 'C', 'D'], 400));
  ({ progress } = E.recordAttempt(progress, judgeQuestion, ['对'], 200));

  const all = E.getWrongEntries(progress, QUESTIONS, 'all');
  assert.deepEqual(all.map((entry) => entry.question.id), ['01-03', '01-01', '01-02']);
  const pending = E.getWrongEntries(progress, QUESTIONS, 'pending');
  assert.deepEqual(pending.map((entry) => entry.question.id), ['01-03', '01-01']);
  const mastered = E.getWrongEntries(progress, QUESTIONS, 'mastered');
  assert.deepEqual(mastered.map((entry) => entry.question.id), ['01-02']);
});

test('getStats computes overall and per-module progress', () => {
  let progress = E.emptyProgress();
  ({ progress } = E.recordAttempt(progress, singleQuestion, ['A'], 1));
  ({ progress } = E.recordAttempt(progress, singleQuestion, ['B'], 2));
  ({ progress } = E.recordAttempt(progress, multipleQuestion, ['A', 'C'], 3));
  const stats = E.getStats(progress, QUESTIONS);
  assert.equal(stats.total, 3);
  assert.equal(stats.attempted, 2);
  assert.equal(stats.totalAttempts, 3);
  assert.equal(stats.totalCorrect, 1);
  assert.equal(stats.accuracy, 1 / 3);
  assert.equal(stats.wrongBook, 2);
  assert.equal(stats.wrongPending, 1);
  assert.equal(stats.wrongMastered, 1);
  assert.equal(stats.coverage, 2 / 3);
  assert.equal(stats.byModule['01'].total, 3);
  assert.equal(stats.byModule['01'].attempted, 2);
  assert.equal(stats.byModule['01'].accuracy, 1 / 3);
  const emptyStats = E.getStats(E.emptyProgress(), QUESTIONS);
  assert.equal(emptyStats.accuracy, null);
  assert.equal(emptyStats.coverage, 0);
});

test('normalizeLoadedProgress discards junk and repairs counts', () => {
  assert.deepEqual(E.normalizeLoadedProgress(null, QUESTIONS), E.emptyProgress());
  assert.deepEqual(E.normalizeLoadedProgress({ version: 99, questions: {} }, QUESTIONS), E.emptyProgress());
  const raw = {
    version: 1,
    updatedAt: 500,
    questions: {
      '01-01': {
        attempts: 3, correctCount: 9, lastCorrect: 'yes', lastSelected: ['B', 'Z', 'B'],
        lastAt: 400, wrongCount: 99, inWrongBook: true, resolved: true,
        lastWrongSelected: ['Q'], lastWrongAt: 'nope'
      },
      '01-02': { attempts: 0, wrongCount: 0 },
      '99-99': { attempts: 5, wrongCount: 5, inWrongBook: true },
      '01-03': 'garbage'
    }
  };
  const loaded = E.normalizeLoadedProgress(raw, QUESTIONS);
  assert.deepEqual(Object.keys(loaded.questions), ['01-01']);
  const state = loaded.questions['01-01'];
  assert.equal(state.attempts, 3);
  assert.equal(state.correctCount, 3);
  assert.equal(state.wrongCount, 3);
  assert.equal(state.lastCorrect, false);
  assert.deepEqual(state.lastSelected, ['B']);
  assert.deepEqual(state.lastWrongSelected, []);
  assert.equal(state.resolved, true);
  assert.equal(state.lastAt, 400);
  assert.equal(state.lastWrongAt, null);
});

test('summarizeRound counts unanswered separately from wrong', () => {
  const order = ['01-01', '01-02', '01-03'];
  const records = {
    '01-01': { selected: ['B'], correct: true },
    '01-02': { selected: ['A'], correct: false }
  };
  const summary = E.summarizeRound(order, records);
  assert.equal(summary.total, 3);
  assert.equal(summary.answered, 2);
  assert.equal(summary.correct, 1);
  assert.equal(summary.wrong, 1);
  assert.equal(summary.unanswered, 1);
  assert.equal(summary.accuracy, 0.5);
  assert.deepEqual(summary.wrongIds, ['01-02']);
  assert.deepEqual(summary.unansweredIds, ['01-03']);
  const empty = E.summarizeRound(order, {});
  assert.equal(empty.accuracy, null);
  assert.equal(empty.unanswered, 3);
});

test('session creation, validation and deterministic shuffle', () => {
  const session = E.createSession({ scopeKey: 'all', label: '全部题目', order: ['01-01', '01-02'], now: 42 });
  assert.equal(session.index, 0);
  assert.equal(session.finished, false);
  assert.equal(session.startedAt, 42);
  assert.equal(E.isValidSession(session, QUESTIONS), true);
  assert.equal(E.isValidSession({ ...session, order: ['nope'] }, QUESTIONS), false);
  assert.equal(E.isValidSession({ ...session, index: 5 }, QUESTIONS), false);
  assert.equal(E.isValidSession(null, QUESTIONS), false);
  const shuffled = E.shuffle([1, 2, 3, 4, 5], () => 0);
  assert.deepEqual(shuffled, [2, 3, 4, 5, 1]);
  assert.deepEqual([1, 2, 3, 4, 5], [1, 2, 3, 4, 5]);
});
