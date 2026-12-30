'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(ROOT, 'assets', 'js', 'handbook.js'), 'utf8');
const sandbox = { globalThis: {} };
sandbox.globalThis = sandbox;
vm.runInNewContext(source, sandbox, { filename: 'assets/js/handbook.js' });
const handbook = sandbox.XR_HANDBOOK;
const plain = (value) => JSON.parse(JSON.stringify(value));
const EXPECTED_TITLES = [
  '概论与影像基础',
  'X线源组件与X线管',
  '工频X线机',
  '高频X线机',
  '图像系统',
  'X线整机系统',
  '乳腺摄影系统'
];

test('handbook covers exactly seven chapters in course order', () => {
  assert.ok(handbook);
  assert.equal(handbook.title, '考前速记');
  assert.ok(handbook.subtitle.length > 8);
  assert.ok(handbook.sourceNote.includes('题库'));
  assert.equal(handbook.chapters.length, 7);
  assert.deepEqual(Array.from(handbook.chapters, (chapter) => chapter.id), ['01', '02', '03', '04', '05', '06', '07']);
  assert.deepEqual(Array.from(handbook.chapters, (chapter) => chapter.title), EXPECTED_TITLES);
});

test('every chapter has all six teaching blocks and no empty content', () => {
  let points = 0;
  let facts = 0;
  let pitfalls = 0;
  let recall = 0;
  for (const chapter of handbook.chapters) {
    const where = chapter.id;
    assert.ok(chapter.tagline.trim().length >= 10, where);
    assert.ok(chapter.framework.length >= 4 && chapter.framework.length <= 6, where);
    assert.ok(chapter.framework.every((step) => typeof step === 'string' && step.trim().length > 0), where);
    assert.ok(chapter.points.length >= 4 && chapter.points.length <= 6, where);
    for (const point of chapter.points) {
      assert.ok(point.label.trim().length > 0 && point.text.trim().length > 0, where);
      points += 1;
    }
    assert.ok(chapter.facts.length >= 3 && chapter.facts.length <= 5, where);
    for (const fact of chapter.facts) {
      assert.ok(fact.value.trim().length > 0 && fact.label.trim().length > 0 && fact.text.trim().length > 0, where);
      facts += 1;
    }
    assert.ok(chapter.pitfalls.length >= 2 && chapter.pitfalls.length <= 4, where);
    for (const pitfall of chapter.pitfalls) {
      assert.ok(pitfall.confused.trim().length > 0 && pitfall.clarify.trim().length > 0, where);
      pitfalls += 1;
    }
    assert.ok(chapter.recall.length >= 2 && chapter.recall.length <= 4, where);
    for (const item of chapter.recall) {
      assert.ok(item.q.trim().length > 0 && item.a.trim().length > 0, where);
      recall += 1;
    }
  }
  assert.equal(points, 35);
  assert.equal(facts, 28);
  assert.equal(pitfalls, 21);
  assert.equal(recall, 21);
  assert.ok(!JSON.stringify(handbook).match(/TODO|TBD|待补充/));
});

test('chapter content hits the core exam topics of each module', () => {
  const byId = Object.fromEntries(handbook.chapters.map((chapter) => [chapter.id, JSON.stringify(plain(chapter))]));
  const expectations = {
    '01': ['伦琴', 'kV', 'mAs', '防护'],
    '02': ['固定阳极管', '旋转阳极管', '实际焦点', '有效焦点', '热容量'],
    '03': ['自耦变压器', '高压变压器', '灯丝', '容量保护'],
    '04': ['逆变', 'PWM', 'PFM', '闭环'],
    '05': ['IP', 'TFT', 'DQE', '比特'],
    '06': ['滤线栅', 'AEC', '点片', 'C形臂', '天地轨'],
    '07': ['钼', '铍窗', '压迫', '放大摄影']
  };
  for (const [id, terms] of Object.entries(expectations)) {
    const text = byId[id];
    for (const term of terms) {
      assert.ok(text.includes(term), `${id} 速记缺少关键主题：${term}`);
    }
  }
});

test('handbook respects the course rather than overstating contested claims', () => {
  const allText = JSON.stringify(plain(handbook));
  assert.ok(!allText.includes('所有现代医用诊断X线机都采用高频'));
  assert.ok(!allText.includes('所有人都必须'));
  assert.ok(allText.includes('题库') || allText.includes('口径'));
});
