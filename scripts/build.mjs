#!/usr/bin/env node
/**
 * Validate the source data and compile the browser-ready question bank.
 *
 *   node scripts/build.mjs
 *
 * Inputs : data/bank.json, data/modules.json, data/editorial/*.json, data/handbook.json
 * Output : assets/js/questions.js + assets/js/handbook.js (committed, so GitHub Pages needs no build step)
 */
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { ERROR_TAGS: ALLOWED_TAGS } = require('../assets/js/engine.js');
const EDITORIAL_DIR = path.join(ROOT, 'data', 'editorial');
const OUT_FILE = path.join(ROOT, 'assets', 'js', 'questions.js');
const HANDBOOK_INPUT = path.join(ROOT, 'data', 'handbook.json');
const HANDBOOK_OUT = path.join(ROOT, 'assets', 'js', 'handbook.js');
const TYPES = ['single', 'multiple', 'judge'];
const EXPECTED_COUNTS = { single: 60, multiple: 48, judge: 43, total: 151 };

const errors = [];
const fail = (message) => errors.push(message);

async function readJson(file) {
  const text = await readFile(file, 'utf8');
  try {
    return JSON.parse(text);
  } catch (error) {
    fail(`${path.relative(ROOT, file)} 不是合法 JSON：${error.message}`);
    return null;
  }
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function sameKeys(actual, expected) {
  if (actual.length !== expected.length) return false;
  const set = new Set(expected);
  return actual.every((key) => set.has(key));
}

function sortedKeys(object) {
  return Object.keys(object || {}).sort();
}

function validateStringArray(value, label, min, max) {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    fail(`${label}: 应有 ${min}–${max} 项`);
    return;
  }
  value.forEach((item, index) => {
    if (!isNonEmptyString(item)) fail(`${label}[${index}]: 不能为空`);
  });
}

function validateObjectArray(value, label, min, max, fields) {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    fail(`${label}: 应有 ${min}–${max} 项`);
    return;
  }
  value.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      fail(`${label}[${index}]: 必须是对象`);
      return;
    }
    for (const field of fields) {
      if (!isNonEmptyString(entry[field])) fail(`${label}[${index}].${field}: 不能为空`);
    }
  });
}

const bank = await readJson(path.join(ROOT, 'data', 'bank.json'));
const moduleExtras = await readJson(path.join(ROOT, 'data', 'modules.json'));
if (!bank || !moduleExtras) {
  for (const message of errors) console.error(`✗ ${message}`);
  process.exit(1);
}

// ---------- Bank-level validation ----------
const rawQuestions = Array.isArray(bank.questions) ? bank.questions : [];
const actualCounts = { single: 0, multiple: 0, judge: 0, total: rawQuestions.length };
for (const [key, expected] of Object.entries(EXPECTED_COUNTS)) {
  if (key === 'total') continue;
  actualCounts[key] = rawQuestions.filter((question) => question.type === key).length;
  if (actualCounts[key] !== expected) {
    fail(`题型 ${key} 数量为 ${actualCounts[key]}，应为 ${expected}`);
  }
}
if (actualCounts.total !== EXPECTED_COUNTS.total) {
  fail(`总题量为 ${actualCounts.total}，应为 ${EXPECTED_COUNTS.total}`);
}

const seenIds = new Set();
for (const question of rawQuestions) {
  const where = question.id || '(缺少 id)';
  if (!/^0[1-7]-\d{2}$/.test(question.id || '')) fail(`${where}: id 格式应为 01-01`);
  if (seenIds.has(question.id)) fail(`${where}: 题目 id 重复`);
  seenIds.add(question.id);
  if (!TYPES.includes(question.type)) fail(`${where}: 未知题型 ${question.type}`);
  if (!isNonEmptyString(question.stem)) fail(`${where}: 缺少题干`);
  if (!isNonEmptyString(question.explanation)) fail(`${where}: 缺少原解析`);
  const options = Array.isArray(question.options) ? question.options : [];
  const keys = options.map((option) => option.key);
  if (options.length < 2 || options.length > 5) fail(`${where}: 选项数量 ${options.length} 超出范围`);
  if (new Set(keys).size !== keys.length) fail(`${where}: 选项 key 重复`);
  for (const option of options) {
    if (!isNonEmptyString(option.key) || !isNonEmptyString(option.text)) fail(`${where}: 选项缺少 key 或 text`);
  }
  const answer = Array.isArray(question.answer) ? question.answer : [];
  if (answer.length === 0) fail(`${where}: 缺少标准答案`);
  if (!answer.every((key) => keys.includes(key))) fail(`${where}: 标准答案不在选项中`);
  if (question.type === 'single' && answer.length !== 1) fail(`${where}: 单选题答案应为 1 项`);
  if (question.type === 'judge') {
    if (!sameKeys(keys, ['对', '错'])) fail(`${where}: 判断题选项应为 对/错`);
    if (answer.length !== 1) fail(`${where}: 判断题答案应为 1 项`);
  }
}

// ---------- Modules ----------
const bankModules = Array.isArray(bank.meta && bank.meta.modules) ? bank.meta.modules : [];
const moduleIds = bankModules.map((module) => module.id).sort();
if (!sameKeys(moduleIds, ['01', '02', '03', '04', '05', '06', '07'])) fail('模块 id 应为 01–07');
const extraIds = moduleExtras.map((module) => module.id).sort();
if (!sameKeys(moduleIds, extraIds)) fail('data/modules.json 的模块 id 与题库不一致');
const modules = bankModules.map((module) => {
  const extra = moduleExtras.find((item) => item.id === module.id) || {};
  const pool = rawQuestions.filter((question) => question.module === module.id);
  if (!isNonEmptyString(extra.kicker)) fail(`模块 ${module.id}: 缺少 kicker`);
  if (!isNonEmptyString(extra.blurb)) fail(`模块 ${module.id}: 缺少 blurb`);
  if (!isNonEmptyString(extra.short)) fail(`模块 ${module.id}: 缺少 short`);
  return {
    id: module.id,
    title: module.title,
    focus: module.focus,
    kicker: extra.kicker || '',
    short: extra.short || module.title,
    blurb: extra.blurb || '',
    count: pool.length,
    types: {
      single: pool.filter((question) => question.type === 'single').length,
      multiple: pool.filter((question) => question.type === 'multiple').length,
      judge: pool.filter((question) => question.type === 'judge').length
    }
  };
});

// ---------- Editorial notes ----------
let editorialFiles = [];
try {
  editorialFiles = (await readdir(EDITORIAL_DIR)).filter((name) => /^\d{2}\.json$/.test(name)).sort();
} catch {
  fail('缺少 data/editorial/ 目录');
}
const editorial = {};
const editorialSources = {};
for (const fileName of editorialFiles) {
  const filePath = path.join(EDITORIAL_DIR, fileName);
  const content = await readJson(filePath);
  if (!content || typeof content !== 'object' || Array.isArray(content)) {
    fail(`${fileName}: 顶层应为以题目 id 为键的对象`);
    continue;
  }
  for (const [id, notes] of Object.entries(content)) {
    if (Object.prototype.hasOwnProperty.call(editorial, id)) {
      fail(`${id}: 同时出现在 ${editorialSources[id]} 与 ${fileName}`);
    }
    editorial[id] = notes;
    editorialSources[id] = fileName;
  }
}

for (const id of Object.keys(editorial)) {
  if (!seenIds.has(id)) fail(`编辑补充 ${id} 不存在于题库中`);
}
for (const question of rawQuestions) {
  const notes = editorial[question.id];
  if (!notes) {
    fail(`${question.id}: 缺少编辑补充（${question.module} 模块）`);
    continue;
  }
  if (!ALLOWED_TAGS.includes(notes.errorTag)) fail(`${question.id}: errorTag 不合法：${notes.errorTag}`);
  if (!isNonEmptyString(notes.keyPoint)) fail(`${question.id}: 缺少 keyPoint`);
  const optionNotes = notes.optionNotes;
  if (!optionNotes || typeof optionNotes !== 'object' || Array.isArray(optionNotes)) {
    fail(`${question.id}: 缺少 optionNotes`);
    continue;
  }
  const keys = question.options.map((option) => option.key);
  if (!sameKeys(Object.keys(optionNotes), keys)) {
    fail(`${question.id}: optionNotes 的键 [${sortedKeys(optionNotes).join(',')}] 与选项 [${keys.join(',')}] 不一致`);
  }
  for (const key of keys) {
    if (!isNonEmptyString(optionNotes[key])) fail(`${question.id} 选项 ${key}: 解析为空`);
  }
  if (notes.caveat !== undefined && !isNonEmptyString(notes.caveat)) {
    fail(`${question.id}: caveat 必须是非空字符串（不需要时请省略）`);
  }
}

// ---------- Handbook (考前速记) ----------
const handbook = await readJson(HANDBOOK_INPUT);
if (handbook) {
  if (!isNonEmptyString(handbook.title)) fail('handbook.title 不能为空');
  if (!isNonEmptyString(handbook.subtitle)) fail('handbook.subtitle 不能为空');
  if (!isNonEmptyString(handbook.sourceNote)) fail('handbook.sourceNote 不能为空');
  const chapters = Array.isArray(handbook.chapters) ? handbook.chapters : [];
  if (chapters.length !== 7) fail(`handbook.chapters 应有 7 章，实际 ${chapters.length}`);
  if (!sameKeys(chapters.map((chapter) => chapter.id), ['01', '02', '03', '04', '05', '06', '07'])) {
    fail('handbook.chapters 的 id 应为 01–07');
  }
  for (const chapter of chapters) {
    const where = `handbook ${chapter.id || '?'}`;
    const module = bankModules.find((item) => item.id === chapter.id);
    if (!module) {
      fail(`${where}: 没有对应模块`);
      continue;
    }
    if (chapter.title !== module.title) fail(`${where}: 标题应为「${module.title}」，实际「${chapter.title}」`);
    if (!isNonEmptyString(chapter.tagline)) fail(`${where}: 缺少 tagline`);
    validateStringArray(chapter.framework, `${where}.framework`, 4, 6);
    validateObjectArray(chapter.points, `${where}.points`, 4, 6, ['label', 'text']);
    validateObjectArray(chapter.facts, `${where}.facts`, 3, 5, ['value', 'label', 'text']);
    validateObjectArray(chapter.pitfalls, `${where}.pitfalls`, 2, 4, ['confused', 'clarify']);
    validateObjectArray(chapter.recall, `${where}.recall`, 2, 4, ['q', 'a']);
  }
}

if (errors.length > 0) {
  console.error(`题库校验失败（${errors.length} 项）：`);
  for (const message of errors) console.error(`  ✗ ${message}`);
  process.exit(1);
}

// ---------- Compile ----------
const questions = rawQuestions.map((question) => {
  const notes = editorial[question.id];
  const compiledNotes = {
    errorTag: notes.errorTag,
    keyPoint: notes.keyPoint,
    optionNotes: notes.optionNotes
  };
  if (notes.caveat) compiledNotes.caveat = notes.caveat;
  return {
    id: question.id,
    module: question.module,
    number: question.number,
    type: question.type,
    stem: question.stem,
    options: question.options.map((option) => ({ key: option.key, text: option.text })),
    answer: question.answer.slice(),
    explanation: question.explanation,
    notes: compiledNotes
  };
});

const optionCount = questions.reduce((sum, question) => sum + question.options.length, 0);
const data = {
  meta: {
    title: bank.meta.title,
    term: bank.meta.term,
    source: bank.meta.source,
    extractedFrom: bank.meta.extractedFrom,
    counts: actualCounts,
    optionCount: optionCount,
    modules: modules.length
  },
  modules: modules,
  questions: questions
};

const banner = [
  '/*',
  ' * AUTO-GENERATED FILE — do not edit directly.',
  ' * Source : data/bank.json + data/modules.json + data/editorial/*.json',
  ' * Rebuild: npm run build',
  ' */',
  '(function (root) {',
  `  root.XR_DATA = ${JSON.stringify(data, null, 2)};`,
  "})(typeof globalThis !== 'undefined' ? globalThis : this);",
  ''
].join('\n');
await writeFile(OUT_FILE, banner, 'utf8');

const handbookBanner = [
  '/*',
  ' * AUTO-GENERATED FILE — do not edit directly.',
  ' * Source : data/handbook.json',
  ' * Rebuild: npm run build',
  ' */',
  '(function (root) {',
  `  root.XR_HANDBOOK = ${JSON.stringify(handbook, null, 2)};`,
  "})(typeof globalThis !== 'undefined' ? globalThis : this);",
  ''
].join('\n');
await writeFile(HANDBOOK_OUT, handbookBanner, 'utf8');

console.log(`✓ 校验通过：${questions.length} 题 / ${modules.length} 模块 / ${optionCount} 个选项逐项解析`);
console.log(`✓ 已生成 ${path.relative(ROOT, OUT_FILE)}（${(Buffer.byteLength(banner) / 1024).toFixed(1)} KB）`);
console.log(`✓ 校验通过：考前速记 ${handbook.chapters.length} 章`);
console.log(`✓ 已生成 ${path.relative(ROOT, HANDBOOK_OUT)}（${(Buffer.byteLength(handbookBanner) / 1024).toFixed(1)} KB）`);
