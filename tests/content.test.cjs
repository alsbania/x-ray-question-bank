'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const bank = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'bank.json'), 'utf8'));

function loadCompiled() {
  const sandbox = { globalThis: {} };
  sandbox.globalThis = sandbox;
  const source = fs.readFileSync(path.join(ROOT, 'assets', 'js', 'questions.js'), 'utf8');
  vm.runInNewContext(source, sandbox, { filename: 'assets/js/questions.js' });
  return sandbox.XR_DATA;
}

const data = loadCompiled();
const ALLOWED_TAGS = ['概念混淆', '参数记忆', '结构辨析', '原理理解', '审题偏差', '应用场景'];
const plain = (value) => JSON.parse(JSON.stringify(value));

test('compiled bank has the expected shape and counts', () => {
  assert.equal(data.meta.title, 'X线成像技术及设备');
  assert.deepEqual({ ...data.meta.counts }, { single: 60, multiple: 48, judge: 43, total: 151 });
  assert.equal(data.meta.optionCount, 565);
  assert.equal(data.meta.modules, 7);
  assert.equal(data.questions.length, 151);
  assert.equal(data.modules.length, 7);
  assert.deepEqual(Array.from(data.modules, (module) => module.id), ['01', '02', '03', '04', '05', '06', '07']);
  assert.deepEqual(Array.from(data.modules, (module) => module.count), [4, 30, 29, 30, 30, 14, 14]);
  assert.equal(data.questions.reduce((sum, question) => sum + question.options.length, 0), 565);
  for (const module of data.modules) {
    const pool = data.questions.filter((question) => question.module === module.id);
    assert.equal(pool.length, module.count);
    assert.equal(module.types.single + module.types.multiple + module.types.judge, module.count);
    assert.ok(module.kicker && module.blurb && module.short && module.focus);
  }
});

test('every question keeps its id, answer, stem and source explanation', () => {
  const ids = new Set();
  for (const expected of bank.questions) {
    const actual = data.questions.find((question) => question.id === expected.id);
    assert.ok(actual, `missing ${expected.id}`);
    assert.equal(actual.stem, expected.stem);
    assert.equal(actual.explanation, expected.explanation);
    assert.deepEqual(plain(actual.answer), expected.answer);
    assert.deepEqual(plain(actual.options), expected.options);
    assert.ok(!ids.has(actual.id), `duplicate id ${actual.id}`);
    ids.add(actual.id);
  }
  assert.equal(ids.size, 151);
  assert.ok(!data.questions.some((question) => /TODO|TBD|待补充/.test(question.stem + question.explanation)));
});

test('question structure is internally consistent', () => {
  const multiAnswerOne = [];
  for (const question of data.questions) {
    const where = question.id;
    assert.match(where, /^0[1-7]-\d{2}$/);
    assert.match(`${question.module}-${String(question.number).padStart(2, '0')}`, new RegExp(`^${where}$`));
    assert.ok(['single', 'multiple', 'judge'].includes(question.type), where);
    const keys = Array.from(question.options, (option) => option.key);
    assert.equal(new Set(keys).size, keys.length, where);
    assert.ok(question.answer.length > 0, where);
    assert.ok(question.answer.every((key) => keys.includes(key)), where);
    if (question.type === 'single') {
      assert.equal(question.answer.length, 1, where);
      assert.equal(question.options.length, 4, where);
    }
    if (question.type === 'judge') {
      assert.deepEqual(keys, ['对', '错'], where);
      assert.equal(question.answer.length, 1, where);
    }
    if (question.type === 'multiple') {
      if (question.answer.length === 1) multiAnswerOne.push(question.id);
      assert.ok(question.options.length === 4 || question.options.length === 5, where);
    }
  }
  // The platform labels one single-answer question as multiple; keep that original quirk explicit.
  assert.deepEqual(multiAnswerOne, ['03-13']);
  assert.deepEqual(
    plain(data.questions.find((question) => question.id === '03-13').answer),
    ['B']
  );
});

test('every option has its own editorial note and a valid error tag', () => {
  let optionNotes = 0;
  for (const question of data.questions) {
    const notes = question.notes;
    assert.ok(notes, question.id);
    assert.ok(ALLOWED_TAGS.includes(notes.errorTag), `${question.id}: ${notes.errorTag}`);
    assert.equal(typeof notes.keyPoint, 'string', question.id);
    assert.ok(notes.keyPoint.length >= 12, `${question.id}: keyPoint too short`);
    assert.ok(notes.optionNotes && typeof notes.optionNotes === 'object', question.id);
    const keys = Array.from(question.options, (option) => option.key);
    assert.deepEqual(Object.keys(notes.optionNotes).sort(), keys.slice().sort(), question.id);
    for (const option of question.options) {
      const note = notes.optionNotes[option.key];
      assert.equal(typeof note, 'string', `${question.id} ${option.key}`);
      assert.ok(note.length >= 10, `${question.id} ${option.key}: note too short`);
      assert.notEqual(note.trim(), option.text.trim(), `${question.id} ${option.key}: note only repeats option`);
      optionNotes += 1;
    }
    if (notes.caveat !== undefined) {
      assert.equal(typeof notes.caveat, 'string');
      assert.ok(notes.caveat.length >= 10, `${question.id}: caveat too short`);
    }
  }
  assert.equal(optionNotes, 565);
});

test('course-answer caveats are preserved and displayed', () => {
  const withCaveat = data.questions.filter((question) => question.notes.caveat).map((question) => question.id);
  for (const id of ['02-23', '03-13', '04-26', '05-04', '06-12', '07-06', '07-14']) {
    assert.ok(withCaveat.includes(id), `expected a caveat for ${id}`);
  }
  assert.match(data.questions.find((question) => question.id === '03-13').notes.caveat, /只有B|只选B/);
  assert.match(data.questions.find((question) => question.id === '04-26').notes.caveat, /课程口径|本题库/);
});

test('every module actually appears and answers cover all four option positions', () => {
  const modulesInData = new Set(data.modules.map((module) => module.id));
  for (const id of modulesInData) {
    assert.ok(data.questions.some((question) => question.module === id && question.answer.length > 0), id);
  }
  for (const key of ['A', 'B', 'C', 'D']) {
    const count = data.questions.filter((question) => question.answer.includes(key)).length;
    assert.ok(count > 10, `answer position ${key} is suspiciously rare (${count})`);
  }
});
