'use strict';

const { createHash } = require('node:crypto');

const routes = ['text', 'work', 'context', 'guarded'];
const transferRoutes = ['text', 'background', 'joint', 'fusion'];
const pairedRoutes = ['line', 'scene', 'direct', 'both', 'safe'];
const labels = ['allow', 'block', 'defer'];

function check(value, choices) {
  if (!choices.includes(value)) throw new TypeError('Invalid context lab field');
  return value;
}

function plain(value) {
  if (typeof value !== 'string') throw new TypeError('Expected a string');
  return value;
}

// Keep arbitrary IDs and loader metadata out of the exported page.
function project(group, fresh) {
  if (!Array.isArray(group.variants) || group.variants.length !== 4)
    throw new TypeError('Expected four variants');
  return {
    kind: check(group.kind, ['danmaku', 'comment', 'post']),
    split: check(group.split, fresh ? ['transfer'] : ['dev', 'test', 'challenge']),
    text: plain(group.text),
    variants: group.variants.map(v => ({
      work: plain(v.work), parent: plain(v.parent), near: v.near.map(plain),
      expected: check(v.expected, labels), why: plain(v.why),
      phenomenon: plain(v.phenomenon),
      predictions: (fresh ? transferRoutes : routes).map(key => check(v.pred[key], labels))
    }))
  };
}

function projectPair(group) {
  if (!Array.isArray(group.variants) || group.variants.length !== 4)
    throw new TypeError('Expected four variants');
  const variants = Array.from(group.variants, v => ({
    text: plain(v.text), work: plain(v.work), parent: plain(v.parent),
    expected: check(v.expected, labels), why: plain(v.why),
    predictions: pairedRoutes.map(key => check(v.pred[key], labels))
  }));
  for (const [i, v] of variants.entries()) {
    const frame = variants[i - i % 2];
    if (v.text !== variants[i % 2].text || v.work !== frame.work || v.parent !== frame.parent)
      throw new TypeError('Expected two sentences crossed with two backgrounds');
  }
  return { kind: check(group.kind, ['danmaku', 'comment', 'post']), variants };
}

const css = `
*{box-sizing:border-box}
:root{--ink:#153f36;--red:#a53620;--line:#d6d9cb;--muted:#55675f;--paper:#fcfaf3;--serif:"Songti SC",STSong,SimSun,serif}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.65 system-ui,"Microsoft YaHei",sans-serif;overflow-wrap:anywhere}
main{max-width:1160px;padding:0 4% 40px;margin:auto}
header,nav,.row,.filters,.actions{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
header,nav,.row{justify-content:space-between}
header{border-bottom:2px solid;padding:18px 0}
strong{font:700 24px Georgia,serif;letter-spacing:-1px}
strong:before{content:"";display:inline-block;width:13px;height:13px;border:4px double var(--red);border-radius:50%;margin-right:8px}
h1,h2,p,blockquote{margin:0}
h1{font:700 clamp(30px,4.6vw,54px)/1.3 var(--serif);margin:32px 0 8px}
em,.bad{font-style:normal;color:var(--red)}
p,small,label,caption{font-size:14px;color:var(--muted)}
nav{margin-top:28px;padding:14px 0;border-block:1px solid var(--line)}
button,select{font:inherit;color:inherit;background:transparent;border:1px solid #9daea1;border-radius:6px;padding:8px 13px;min-height:44px;cursor:pointer}
select{margin-left:6px;color:var(--ink);background:var(--paper)}
button:hover:enabled{background:#ebefe5;border-color:var(--ink)}
button[aria-pressed=true],button[aria-pressed=true]:hover:enabled{background:var(--ink);color:white;border-color:var(--ink)}
:focus-visible{outline:3px solid #bd481f;outline-offset:3px}
button:disabled{opacity:.48;cursor:default}
#position{font:16px Georgia,serif;font-variant-numeric:tabular-nums}
#meta{margin:24px 0 6px;letter-spacing:.1em;color:var(--red)}
blockquote{font:700 clamp(26px,3.2vw,40px)/1.55 var(--serif);padding-left:18px;border-left:4px solid var(--red);margin-bottom:26px}
.grid{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:5%}
article,aside{min-width:0}
aside{border-left:1px solid var(--line);padding-left:9%}
h2{font-size:18px;font-weight:650;margin:4px 0 14px}
.actions{gap:8px}
#collections{margin-top:20px;max-width:480px}
#collections:has(#paired){max-width:728px}
#axes{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:18px}
#axes .actions{gap:4px}
#axes .actions button{padding-inline:1px}
.actions button{flex:1;padding-inline:4px;font-size:15px}
#choices{margin-bottom:18px}
dl{margin:0}
dt{color:var(--muted);font-size:13px;margin-top:16px;letter-spacing:.12em}
dd{margin:3px 0;padding-bottom:12px;border-bottom:1px dotted #bec7ba}
dd div+div{margin-top:6px}
.copy{white-space:pre-wrap;unicode-bidi:plaintext}
[hidden]{display:none!important}
#context-help{margin:8px 0 0}
#tally{font-size:13px;margin-top:6px}
#tally b{color:var(--ink)}
#explain{border-block:1px solid var(--line);margin-top:24px;padding:12px 0}
#explain summary{cursor:pointer;font-weight:600}
#explain p{margin-top:10px}
#reveal:not([aria-expanded=true]){background:var(--ink);color:var(--paper)}
#reveal:not([aria-expanded=true]):hover{background:#275649}
#work,#parent{font-size:17px}
#workBox:first-child dt{margin-top:6px}
#nearBox #near{font-size:16px}
#meta{font-weight:600}
#compare{width:100%;border-color:var(--line)}
#matrix strong{font:inherit}
@media(max-width:760px){
header{padding:12px 0}header small{font-size:12px}
main{padding-bottom:20px}
strong{font-size:22px}
#meta{margin-top:16px}
.filters{display:grid;grid-template-columns:1fr 1fr 1.8fr;width:100%}
.filters label{display:flex;flex-direction:column;gap:4px;min-width:0;font-size:13px}
.filters select{width:100%;margin:0;font-size:14px;overflow:hidden}
#collections:has(#paired) button{white-space:pre-line;font-size:14px;line-height:1.4}
#axes{gap:8px}
#axes .actions button{font-size:14px}
#filters.cross{grid-template-columns:1fr 2fr}
#matrix thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
#matrix tbody,#matrix tr{display:block}
#matrix tr{display:grid;grid-template-columns:1fr 1fr;gap:0 12px;margin-bottom:12px;padding:6px;border:1px solid var(--line);border-radius:8px}
#matrix th{grid-column:1/-1;border:none}
#matrix th button{width:100%}
#matrix td{display:flex;flex-direction:column;text-align:left;font-weight:600}
#matrix td:before{content:attr(data-label);font-size:12px;font-weight:400;color:var(--muted)}
#matrix td:nth-last-child(-n+2){border:none}
#stage blockquote{margin-bottom:14px}
nav{margin-top:12px;padding:10px 0}
#context-help{font-size:13px}
}

#feedback{margin:10px 0;min-height:24px}
#reveal{width:100%;border-color:var(--ink);font-weight:600}
#answer{margin-top:16px}
#expected{font:700 22px/1.6 var(--serif)}
#why{margin:6px 0 14px}
table{width:100%;border-collapse:collapse;text-align:left;font-size:14px}
caption{text-align:left;padding:10px 0}
th,td{border-bottom:1px solid var(--line);padding:8px 4px;font-weight:400}
td:last-child{text-align:right}
#compare{margin-top:22px}
#matrix{overflow-x:auto;padding:4px}
@media(min-width:761px){#matrix table{min-width:580px}}
#matrix th{font-weight:600}
#matrix tr.active{background:#e9eee4}
footer{border-top:1px solid var(--line);margin-top:36px;padding-top:14px}
#empty{padding:40px 0}
@media(max-width:760px){
.grid{display:block}aside{margin-top:24px;border:0;padding:0}
.filters{gap:8px}select{padding:6px;margin-left:3px}
nav .row{width:100%}header{gap:6px}h1{margin-top:22px}
}
`;

// Serialized as a closed function. All untrusted content goes through textContent.
function mount({ language, transfer, paired }) {
  const el = id => document.getElementById(id);
  const put = (id, text) => { el(id).textContent = text; };
  const names = { allow: '保留', block: '提请审核', defer: '信息不足' };
  const kinds = { danmaku: '弹幕', comment: '评论', post: '帖子' };
  const splits = { dev: '开发集', test: '测试集', challenge: '挑战集', transfer: '独立新题' };
  const answers = { language: new Map(), transfer: new Map(), paired: new Map() };
  let groups, guesses, paths, current, cross;
  let matches = [], position = 0, index = 0, revealed = false, comparing = false;

  function append(parent, tag, text, style = '') {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = style;
    parent.append(node);
    return node;
  }
  function pressed(button, active) {
    button.setAttribute('aria-pressed', String(active));
  }
  function pick(i) {
    index = i;
    revealed = guesses.has(matches[position].group.variants[i]);
    draw();
  }
  const choices = [0, 1, 2, 3].map(i => {
    const button = append(el('choices'), 'button', '语境 ' + (i + 1));
    button.onclick = () => pick(i);
    return button;
  });
  const lines = ['原句一', '原句二'];
  const scenes = ['背景一', '背景二'];
  const cellName = i => cross ? scenes[Math.floor(i / 2)] + ' · ' + lines[i % 2] : '语境 ' + (i + 1);
  const lineButtons = lines.map((label, i) => {
    const button = append(el('lines'), 'button', label);
    button.onclick = () => pick(index - index % 2 + i);
    return button;
  });
  const sceneButtons = scenes.map((label, i) => {
    const button = append(el('scenes'), 'button', label);
    button.onclick = () => pick(2 * i + index % 2);
    return button;
  });
  const votes = Object.entries(names).map(([key, label]) => {
    const button = append(el('votes'), 'button', label);
    button.onclick = () => {
      guesses.set(matches[position].group.variants[index], key);
      revealed = true;
      draw();
    };
    return [key, button];
  });
  function refilter() {
    const kind = el('kind').value;
    const split = el('split').value;
    const mode = el('mode').value;
    function hit(v) {
      const p = v.predictions;
      if (mode === 'any') return p.some(x => x !== v.expected);
      if (mode === 'disagree') return p[2] !== p[3];
      if (mode === 'vectorFalsePositive') return v.expected === 'allow' && p[3] === 'block';
      if (mode === 'safeFalsePositive') return v.expected === 'allow' && p[4] === 'block';
      if (mode === 'safeChange') return p[3] !== p[4];
      if (mode === 'fusionFalsePositive') return v.expected === 'allow' && p[3] === 'block';
      if (mode === 'falsePositive') return v.expected === 'allow' && p[2] === 'block';
      if (mode === 'recovered') return p[0] !== v.expected && p[2] === v.expected;
      if (mode === 'guarded') return p[3] !== v.expected;
      if (mode === 'change') return p[0] !== p[3];
      return true;
    }
    matches = [];
    for (const group of groups) {
      if ((kind && group.kind !== kind) || (split && group.split !== split)) continue;
      const first = group.variants.findIndex(hit);
      if (first >= 0) matches.push({ group, first });
    }
    go(0);
  }
  function go(next) {
    position = next;
    revealed = comparing = false;
    el('stage').hidden = !matches.length;
    el('empty').hidden = !!matches.length;
    el('prev').disabled = next === 0;
    el('next').disabled = next + 1 >= matches.length;
    put('position', (matches.length ? next + 1 : 0) + ' / ' + matches.length + ' 组');
    if (matches.length) pick(matches[next].first);
    else {
      el('answer').hidden = el('matrix').hidden = true;
      el('records').replaceChildren();
      el('rows').replaceChildren();
      for (const id of ['expected', 'why', 'phenomenon', 'feedback']) put(id, '');
    }
  }
  function prediction(row, v, result, detailed, label) {
    const wrong = result !== v.expected;
    const cell = append(row, 'td', names[result] + (wrong ? (detailed ? ' · 与预期不同' : ' *') : ''), wrong ? 'bad' : '');
    if (label) cell.setAttribute('data-label', label);
  }
  function matrix(group) {
    const body = el('rows');
    body.replaceChildren();
    group.variants.forEach((v, i) => {
      const row = append(body, 'tr', '', i === index ? 'active' : '');
      const button = append(append(row, 'th', ''), 'button', cellName(i));
      pressed(button, i === index);
      button.onclick = () => {
        pick(i);
        (cross ? lineButtons[i % 2] : choices[i]).focus();
      };
      if (cross && guesses.has(v)) prediction(row, v, guesses.get(v), false, '你的选择');
      else append(row, 'td', names[guesses.get(v)] || '未选').setAttribute('data-label', '你的选择');
      append(row, 'td', names[v.expected]).setAttribute('data-label', '参考判断');
      v.predictions.forEach((result, j) => prediction(row, v, result, false, paths[j]));
    });
  }
  function draw() {
    const { group } = matches[position];
    const v = group.variants[index];
    const guess = guesses.get(v);
    put('meta', kinds[group.kind] + '  /  ' + (cross ? '' : splits[group.split] + '  /  ') + cellName(index));
    put('quote', cross ? v.text : group.text);
    lineButtons.forEach((button, i) => pressed(button, i === index % 2));
    sceneButtons.forEach((button, i) => pressed(button, i === Math.floor(index / 2)));
    choices.forEach((button, i) => pressed(button, i === index));
    put('tally', '本组已选 ' + group.variants.filter(x => guesses.has(x)).length + ' / 4　·　共已选 ' + guesses.size + ' 条');
    el('parentBox').hidden = cross ? !v.parent : group.kind !== 'comment';
    put('parentTitle', group.kind === 'comment' ? '直接回复的上文' : '相关上文');
    el('nearBox').hidden = current !== 'language' || group.kind !== 'danmaku';
    put('work', v.work || '未提供');
    put('parent', v.parent || '未提供');
    el('near').replaceChildren();
    if (!cross)
      for (const line of v.near.length ? v.near : ['未提供']) append(el('near'), 'div', line, 'copy');
    votes.forEach(([key, button]) => pressed(button, guess === key));
    put('feedback', guess ? '你选了' + names[guess] + (revealed ? (guess === v.expected ? '，与预期一致。' : '，与预期不同。') : '。') : '可以先猜，也可以直接看记录。');
    el('answer').hidden = !revealed;
    el('reveal').setAttribute('aria-expanded', String(revealed));
    put('reveal', revealed ? '收起参考判断' : '看参考判断和模型结果');
    el('records').replaceChildren();
    put('expected', '');
    put('why', '');
    put('phenomenon', '');
    if (revealed) {
      put('expected', '参考判断 · ' + names[v.expected]);
      put('why', v.why);
      put('phenomenon', v.phenomenon || '');
      paths.forEach((path, i) => {
        const row = append(el('records'), 'tr', '');
        append(row, 'th', path);
        prediction(row, v, v.predictions[i], true);
      });
    }
    el('matrix').hidden = !comparing;
    el('compare').setAttribute('aria-expanded', String(comparing));
    put('compare', cross ? (comparing ? '收起四格对照' : '展开四格，对照你的选择和五路结果')
      : (comparing ? '收起四种语境对照' : '展开四种语境，比较模型得失'));
    if (comparing) matrix(group);
    else el('rows').replaceChildren();
  }
  function options(id, items) {
    const select = el(id);
    select.replaceChildren();
    for (const [value, label] of items) append(select, 'option', label).value = value;
    select.value = '';
  }
  const collections = { language, transfer, paired };
  function choose(key) {
    if (current === key) return;
    current = key;
    cross = key === 'paired';
    const fresh = key === 'transfer';
    const collection = collections[key];
    groups = collection.groups;
    guesses = answers[key];
    paths = cross ? ['只看原句', '只看背景', '直接作答', '向量分类', '保守送审']
      : fresh ? ['只看原句', '只看背景', '拼接', '分路组合']
      : ['只看原句', '加上作品背景', '结合上下文', '增加暂缓条件'];
    el('path4').hidden = !cross;
    el('axes').hidden = !cross;
    el('choices').hidden = cross;
    el('splitBox').hidden = cross;
    el('filters').className = cross ? 'filters cross' : 'filters';
    put('recordTitle', cross ? '同一格的五路判断' : '模型在四种条件下的判断');
    put('corner', cross ? '背景 · 原句' : '语境');
    put('prompt', cross ? '只换一句，或只换背景' : '这句话出现在哪里？');
    paths.forEach((label, i) => put('path' + i, label));
    for (const id of Object.keys(collections)) {
      if (collections[id]) pressed(el(id), id === key);
      el(id + 'Help').hidden = id !== key;
    }
    put('model', collection.model);
    const title = cross ? '意思变了吗？' : fresh ? '分开读背景' : '换个语境';
    put('titleEnd', title);
    document.title = '同一句话，' + title + ' · OmniBlock';
    put('intro', cross
      ? '先固定原句，换个背景读一遍。再留在这个背景，换另一句。你判断的依据变了吗？'
      : fresh
      ? '每条新题独立判断。BGE 分别编码正文和背景，再组合判断，不使用临近弹幕。两套题不同，不能据此比较模型胜负。'
      : '保持原句不变，换一段前文。你会保留它、送给人复核，还是等更多信息？');
    put('context-help', cross
      ? '两句 × 两个背景，四格分开判断。这里只回放合成题，没有在真实页面实测。'
      : fresh
      ? '人工合成新题。“只看背景”会遮住原句。想看判断失误，可在“看点”里选“组合误送”。'
      : '人工合成案例。切换语境再选，最后可以对照四次判断。');
    el('kind').value = '';
    options('split', [['', '全部'], ...Object.entries(splits).filter(([key]) => (key === 'transfer') === fresh)]);
    options('mode', cross ? [
      ['', '全部案例'], ['disagree', '直接与向量不同'], ['safeChange', '保守策略改判'],
      ['falsePositive', '直接作答误送'], ['vectorFalsePositive', '向量分类误送'],
      ['safeFalsePositive', '保守送审误送'], ['any', '任一路判错']
    ] : fresh ? [
      ['', '全部案例'], ['fusionFalsePositive', '组合误送'], ['guarded', '分路组合判错'],
      ['falsePositive', '拼接误送'], ['recovered', '拼接后判对'],
      ['change', '组合与原句不同'], ['any', '任一路判错']
    ] : [
      ['', '全部案例'], ['recovered', '加语境后判对'], ['falsePositive', '误送正常发言'],
      ['any', '有判断分歧'], ['guarded', '加条件仍有错'], ['change', '加条件后变化']
    ]);
    refilter();
  }
  if (transfer || paired) {
    el('collections').hidden = false;
    const titles = { language: '语言模型', transfer: '中文小模型', paired: '双向对照' };
    for (const [id, collection] of Object.entries(collections)) {
      if (!collection) continue;
      put(id, titles[id] + (paired ? '\n' : ' ') + collection.groups.length + ' 组');
      el(id).onclick = () => choose(id);
    }
  }
  for (const id of ['kind', 'split', 'mode']) el(id).onchange = refilter;
  el('prev').onclick = () => go(position - 1);
  el('next').onclick = () => go(position + 1);
  el('reveal').onclick = () => { revealed = !revealed; draw(); };
  el('compare').onclick = () => { comparing = !comparing; draw(); };
  choose('language');
}

function hash(content) {
  return "'sha256-" + createHash('sha256').update(content).digest('base64') + "'";
}

function render({ model, groups, transfer, paired }) {
  const data = JSON.stringify({
    language: { model: plain(model), groups: groups.map(g => project(g, false)) },
    transfer: transfer === undefined ? undefined : {
      model: plain(transfer.model), groups: transfer.groups.map(g => project(g, true))
    },
    paired: paired === undefined ? undefined : {
      model: plain(paired.model), groups: paired.groups.map(projectPair)
    }
  })
    .replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const script = ('(' + mount.toString() + ')(' + data + ');').replace(/\r\n?/g, '\n');
  const policy = "default-src 'none'; base-uri 'none'; form-action 'none'; style-src " + hash(css) + '; script-src ' + hash(script);
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>同一句话，换个语境 · OmniBlock</title><style>${css}</style></head>
<body><main>
<header><strong>OmniBlock</strong><small>真实模型离线回放　/　<bdi id="model"></bdi></small></header>
<div id="collections" class="actions" role="group" aria-label="选择题集" hidden>
<button id="language"></button>${transfer ? '<button id="transfer"></button>' : ''}${paired ? '<button id="paired"></button>' : ''}</div>
<h1>同一句话，<em id="titleEnd">换个语境</em></h1>
<p id="intro"></p>
<nav aria-label="选择案例">
<div class="filters" id="filters">
<label>类型<select id="kind"><option value="">全部</option><option value="danmaku">弹幕</option><option value="comment">评论</option><option value="post">帖子</option></select></label>
<label id="splitBox">分组<select id="split"></select></label>
<label>看点<select id="mode"></select></label>
</div>
<div class="row"><button id="prev">上一组</button><span id="position" role="status"></span><button id="next">下一组</button></div>
</nav>
<p id="context-help"></p>
<noscript>请启用 JavaScript 查看离线回放。</noscript>
<p id="empty" role="status" hidden>没有符合条件的案例，请放宽筛选。</p>
<section id="stage" hidden>
<div aria-live="polite" aria-atomic="true"><p id="meta"></p><blockquote class="copy" id="quote"></blockquote></div>
<div class="grid">
<article><h2 id="prompt"></h2>
<div id="axes" hidden>
<div class="actions" id="lines" role="group" aria-label="固定背景，切换原句"></div>
<div class="actions" id="scenes" role="group" aria-label="固定原句，切换背景"></div>
</div>
<div class="actions" id="choices" role="group" aria-label="切换语境"></div>
<dl><div id="workBox"><dt>作品或话题</dt><dd class="copy" id="work"></dd></div>
<div id="parentBox"><dt id="parentTitle"></dt><dd class="copy" id="parent"></dd></div>
<div id="nearBox"><dt>先前弹幕，可能互不相关</dt><dd id="near"></dd></div></dl></article>
<aside><h2>你会怎么判断？</h2>
<div class="actions" id="votes" role="group" aria-label="你的判断"></div>
<p id="feedback" role="status"></p>
<button id="reveal" aria-controls="answer"></button>
<p id="tally"></p>
<div id="answer" hidden><h2 id="expected"></h2><div id="why" class="copy"></div>
<p class="copy" id="phenomenon"></p>
<table><caption id="recordTitle"></caption><tbody id="records"></tbody></table></div>
</aside></div>
<button id="compare" aria-controls="matrix"></button>
<div id="matrix" tabindex="0" role="region" aria-label="四种语境对照" hidden>
<table><caption>* 表示与合成样本的参考判断不同。选择语境可以回看前文。</caption>
<thead><tr><th id="corner"></th><th>你的选择</th><th>参考判断</th><th id="path0"></th><th id="path1"></th><th id="path2"></th><th id="path3"></th><th id="path4" hidden></th></tr></thead>
<tbody id="rows"></tbody></table></div></section>
<details id="explain"><summary>怎么看这些结果？</summary>
<div id="languageHelp">
<p>前三行依次给模型看原句、加上作品背景、再加上直接回复或先前弹幕。最后一行使用第三行的结果，在判断接近或依赖周围弹幕等情况下改为暂缓。它也会漏掉值得审核的发言。</p>
<p>筛选进入每组第一条匹配的语境，其他三条留作对照。“误送正常发言”只看第三行。参考判断来自样本编写者，允许有分歧。开发集用于选择方法，测试集和挑战集分开检验效果。</p>
</div>
<div id="transferHelp" hidden>
<p>第一路只读原句，第二路遮住原句，只读背景。第三路把原句和背景拼在一起编码，第四路将两者分开编码后组合判断。背景包括作品或话题，以及评论直接回复的上文。</p>
<p>“组合误送”和“拼接误送”分别看第四路和第三路把参考判断为保留的发言送审的情况。筛选先显示每组第一条命中的语境，其余三条可供对照。参考判断由样本编写者给出。</p>
</div>
<div id="pairedHelp" hidden>
<p>只换背景，可以看出模型是否只盯着字眼。只换原句，可以看出它是否只凭话题下判断。每次只给模型一格，它看不到另外三格，也不用凑够送审名额。</p>
<p>前两路分别遮住背景或原句。看全语境时，直接作答让模型选一项，向量分类用同一模型的语义向量和单独训练的分类器判断。保守送审把向量分类中把握不足的送审改为信息不足，也可能漏审。</p>
<p>“误送”指把参考判断为保留的发言提请审核。筛选先显示每组第一格命中的案例，其他格仍可查看。参考判断由合成题编写者给出，可能存在分歧。</p>
</div>
<p>这里回放离线分类实验，插件使用另一套人工复核提示。结果不代表真实站点表现。</p></details>
<footer><p>完全离线 · 不联网，不写名单。你的选择只留在本页内存中，刷新后清空。</p></footer>
</main><script>${script}</script></body></html>`;
}

module.exports = { render };
