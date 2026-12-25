'use strict';

const judgments = ['allow', 'block', 'defer'];
const preferences = ['keep', 'hide', 'unsure'];
const sources = ['gold', 'direct', 'both', 'bothSafe'];
const ratio = (n, d) => ({ n, d, value: d ? n / d : null });
const by = (labels, fn) => Object.fromEntries(labels.map(label => [label, fn(label)]));
const sum = (labels, fn) => labels.reduce((total, label) => total + fn(label), 0);

// 回执来自 JSON。错误只指出契约问题，不回显输入。
function fields(record, names) {
  if (!record || typeof record !== 'object' || Array.isArray(record) ||
      Object.keys(record).length !== names.length || !names.every(name => Object.hasOwn(record, name))) {
    throw Error('回执字段不符');
  }
}

function validate(deck, receipt) {
  fields(receipt, ['schema', 'set', 'form', 'answers']);
  const { schema, set, form, answers } = receipt;
  if (schema !== 1 || set !== deck.set) throw Error('回执版本或题集不符');
  const sheet = deck.forms.find(entry => entry.id === form);
  if (!sheet) throw Error('未知分卷');
  if (!Array.isArray(answers) || !answers.length || answers.length > sheet.items.length) {
    throw Error('答题数量无效');
  }
  const keys = new Set(sheet.items.map(item => item.key));
  const index = new Map();
  for (const answer of answers) {
    fields(answer, ['key', 'judgment', 'preference']);
    const { key, judgment, preference } = answer;
    if (!keys.has(key)) throw Error('题键不属于本卷');
    if (index.has(key)) throw Error('重复作答');
    if (!judgments.includes(judgment) || !preferences.includes(preference)) throw Error('选项无效');
    index.set(key, answer);
  }
  return { sheet, index };
}

function matrix(rows, columns, pairs) {
  const counts = by(rows, () => by(columns, () => 0));
  for (const [row, column] of pairs) counts[row][column]++;
  return counts;
}

function compare(answers, oracle, source, distribution) {
  // 行为本份公共判断，列为参考或模型。送审只计 block。
  const counts = matrix(judgments, judgments, answers.map(a => [a.judgment, oracle.get(a.key)[source]]));
  return {
    agreement: ratio(sum(judgments, j => counts[j][j]), answers.length),
    falseReferral: ratio(counts.allow.block, distribution.allow),
    recall: ratio(counts.block.block, distribution.block),
    deferredReferral: ratio(counts.defer.block, distribution.defer),
  };
}

function summarize(keys, index, oracle) {
  const answers = keys.filter(key => index.has(key)).map(key => index.get(key));
  const cross = matrix(judgments, preferences, answers.map(a => [a.judgment, a.preference]));
  const judgment = by(judgments, j => sum(preferences, p => cross[j][p]));
  return {
    submitted: answers.length,
    missing: keys.length - answers.length,
    judgment,
    preference: by(preferences, p => sum(judgments, j => cross[j][p])),
    cross,
    allowAndHide: cross.allow.hide,
    comparisons: by(sources, source => compare(answers, oracle, source, judgment)),
  };
}

function agreement(labels, pairs) {
  const confusion = matrix(labels, labels, pairs);
  const n = pairs.length;
  const matches = sum(labels, x => confusion[x][x]);
  // 用整数边际乘积计算期望一致，空集或期望一致率为 1 时无定义。
  const expected = sum(labels, x =>
    sum(labels, y => confusion[x][y]) * sum(labels, y => confusion[y][x]));
  return {
    raw: ratio(matches, n),
    confusion,
    kappa: n * n === expected ? null : (matches * n - expected) / (n * n - expected),
  };
}

function score(deck, oracle, receipts) {
  if (!Array.isArray(receipts) || ![1, 2].includes(receipts.length)) throw Error('需要一或两份回执');
  const [{ sheet, index: first }, second] = Array.from(receipts, r => validate(deck, r));
  if (second && second.sheet !== sheet) throw Error('回执必须同卷');
  const keys = sheet.items.map(item => item.key);
  const perSplit = fn => by(['paired', 'ordinary'], split =>
    fn(keys.filter(key => oracle.get(key).split === split)));
  const reports = (second ? [first, second.index] : [first]).map(index => ({
    submitted: index.size,
    missing: keys.length - index.size,
    ...perSplit(group => summarize(group, index, oracle)),
  }));
  let interRater = null;
  if (second) {
    const shared = new Set(keys.filter(key => first.has(key) && second.index.has(key)));
    if (!shared.size) throw Error('两份回执没有共同作答');
    interRater = perSplit(group => {
      const common = group.filter(key => shared.has(key));
      const pairs = field => common.map(key => [first.get(key)[field], second.index.get(key)[field]]);
      return {
        overlap: common.length,
        judgment: agreement(judgments, pairs('judgment')),
        preference: agreement(preferences, pairs('preference')),
      };
    });
  }
  return { form: sheet.id, reports, interRater };
}

module.exports = { score };
