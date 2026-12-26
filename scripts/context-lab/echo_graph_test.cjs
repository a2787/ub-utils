'use strict';
// OB-AI-039 人工合成图。只用编号和整数分值，不加载题库或录制。
const test = require('node:test');
const assert = require('node:assert/strict');
const {idOf} = require('./echo_data.cjs');
const {complete, decide, group, methods} = require('./echo_score.cjs');
const mutual = methods.indexOf('mutual');
const witness = methods.indexOf('witness');

// 独立真值：先求路径闭包，再逐对找可达但不直接相邻的反例。
function truth(n, edges) {
  const direct = Array.from({length:n}, (_, i) =>
    Array.from({length:n}, (_, j) => i === j));
  for (const [i,j] of edges) direct[i][j] = direct[j][i] = true;
  const path = direct.map(row => row.slice());
  for (let k=0; k<n; k++)
    for (let i=0; i<n; i++)
      for (let j=0; j<n; j++)
        if (path[i][k] && path[k][j]) path[i][j] = true;
  return path.map((reachable, i) => {
    const gap = reachable.some((x,a) => x && reachable.some((y,b) => y && !direct[a][b]));
    return reachable.map((connected,j) => i === j || (connected && !gap));
  });
}

test('complete 对 0 到 5 个顶点的每张简单无向图逐格符合路径真值', () => {
  for (let n=0; n<=5; n++) {
    const ids = Array.from({length:n}, (_,i) => i);
    const possible = [];
    for (let i=0; i<n; i++) for (let j=0; j<i; j++) possible.push([i,j]);
    for (let mask=0; mask<2**possible.length; mask++) {
      const edges = possible.filter((_,k) => mask & (1 << k));
      const same = complete(ids, edges);
      assert.deepEqual(ids.map(i => ids.map(j => same(i,j))), truth(n,edges),
        'n=' + n + ' mask=' + mask);
    }
  }
});

// 行指向列。+1 蕴含，-1 矛盾，0 中立。idOf 只用于装配输入。
function fixture(matrix) {
  const lines = [...'甲乙丙丁戊己'].slice(0,matrix.length);
  const scores = new Map();
  const logits = s => [s, s === 0 ? 1 : 0, -s];
  for (let a=0; a<lines.length; a++) for (let b=a+1; b<lines.length; b++) {
    scores.set(idOf(lines[a],lines[b]), {
      fwd:logits(matrix[a][b]), rev:logits(matrix[b][a]), cos:0
    });
  }
  return {lines,scores};
}

// 不用生产的 relation、vetoes 或分组结果计算预期值。
function verify(view, ids, matrix) {
  assert.deepEqual(view.ids, ids);
  const expected = [];
  for (const i of ids) for (const j of ids) {
    if (i >= j) continue;
    const both = matrix[i][j] + matrix[j][i] === 2;
    const veto = both ? ids.filter(k =>
      matrix[i][k]*matrix[j][k] === -1 || matrix[k][i]*matrix[k][j] === -1) : [];
    expected.push({i,j,both,veto});
  }
  assert.equal(view.pairs.length, expected.length);
  const edges = expected.filter(p => p.both);
  const grouped = list => truth(matrix.length, list.map(p => [p.i,p.j]));
  const before = grouped(edges);
  const after = grouped(edges.filter(p => !p.veto.length));
  for (const {i,j,both,veto} of expected) {
    const p = view.pairs.find(p => Math.min(p.a,p.b) === i && Math.max(p.a,p.b) === j);
    const context = JSON.stringify({ids,i,j,matrix});
    assert.ok(p,context);
    assert.ok(ids.indexOf(p.a) < ids.indexOf(p.b), context);
    const labels = ['no','maybe','yes'];
    assert.deepEqual([p.ab,p.ba],
      [labels[1+matrix[p.a][p.b]],labels[1+matrix[p.b][p.a]]], context);
    assert.deepEqual([...p.veto].sort(), [...veto].sort(), context);
    assert.deepEqual([p.links[mutual],p.links[witness],p.grouped[mutual],p.grouped[witness]],
      [both,both && !veto.length,before[i][j],after[i][j]], context);
  }
}

test('三点六个方向的 729 种关系，双向连边、两种否决和成组均与顺序无关', () => {
  for (let code=0; code<3**6; code++) {
    const [a,b,c,d,e,f] = Array.from({length:6}, (_,i) => Math.floor(code/3**i)%3-1);
    const matrix = [[0,a,b],[c,0,d],[e,f,0]];
    const {lines,scores} = fixture(matrix);
    for (const ids of [[0,1,2],[2,1,0]]) verify(decide(lines,scores,ids),ids,matrix);
  }
});

const roles = ['core','oppose','echo','more','echo','other'];
test('去掉两句后仅用留下的证人，移除全部证人时恢复直连', () => {
  // 0 和 2 各自否决 1—3，4 不否决。三种删减不能沿用原组的否决表。
  const matrix = [
    [0, 1,0,-1,0,0],
    [0, 0,1, 1,0,0],
    [0, 0,0, 0,0,0],
    [0, 1,-1,0,0,0],
    [0, 0,0, 0,0,0],
    [0, 0,0, 0,0,0]
  ];
  const {lines,scores} = fixture(matrix);
  const {full,reverse,missing} = group({lines,roles},scores).views;
  verify(full,[0,1,2,3,4,5],matrix);
  verify(reverse,[5,4,3,2,1,0],matrix);
  assert.equal(missing.length,3);
  for (const keep of [0,2,4]) {
    const view = missing.find(v => v.ids.includes(keep));
    assert.ok(view);
    verify(view,[keep,1,3,5].sort(),matrix);
  }
});

test('否决不增加直接边，却能让原本整组落选的错误配对成组', () => {
  // 0—1—2 缺 0—2。3 否决 1—2 后，0 与持异议的 1 单独成组。
  const matrix = [
    [0,1, 0,0,0,0],
    [1,0, 1,0,0,0],
    [0,1, 0,0,0,0],
    [0,1,-1,0,0,0],
    [0,0, 0,0,0,0],
    [0,0, 0,0,0,0]
  ];
  const {lines,scores} = fixture(matrix);
  const {full,reverse} = group({lines,roles},scores).views;
  verify(full,[0,1,2,3,4,5],matrix);
  verify(reverse,[5,4,3,2,1,0],matrix);
  const wrong = full.pairs.find(p => p.a === 0 && p.b === 1);
  assert.equal(wrong.ref,false);
  assert.deepEqual([wrong.links[mutual],wrong.links[witness]], [true,true]);
  assert.deepEqual([wrong.grouped[mutual],wrong.grouped[witness]], [false,true]);
});
