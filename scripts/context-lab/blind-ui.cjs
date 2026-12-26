'use strict';

const { createHash } = require('node:crypto');

// Only project public v1 fields, even when a caller passes enriched records.
function project(deck) {
  const keys = new Set();
  const hex = (value, length) => typeof value === 'string' && value.length === length && /^[a-f0-9]+$/.test(value);
  if (deck.schema !== 1 || !hex(deck.set, 64) || !Array.isArray(deck.forms) || deck.forms.length !== 4) {
    throw new TypeError('题集格式错误');
  }
  const forms = Array.from('ABCD', id => {
    const form = deck.forms.find(f => f.id === id);
    if (!Array.isArray(form?.items) || form.items.length !== 62) throw new TypeError('分卷格式错误');
    const items = Array.from(form.items, ({ key, kind, text, work, parent, near }) => {
      if (!hex(key, 16) || keys.has(key) || !['comment', 'danmaku', 'post'].includes(kind) ||
          !Array.isArray(near) || ![text, work, parent, ...near].every(v => typeof v === 'string')) {
        throw new TypeError('题目格式错误');
      }
      keys.add(key);
      return { key, kind, text, work, parent, near: [...near] };
    });
    return { id, items };
  });
  return { schema: 1, set: deck.set, forms };
}

function mount(deck) {
  'use strict';
  const $ = id => document.getElementById(id);
  const kinds = { comment: '评论', danmaku: '弹幕', post: '帖子' };
  const choices = Array.from(document.querySelectorAll('input[type=radio]'));
  const sheets = deck.forms.map(({ id, items }) => ({
    id, kind: '', index: 0, rows: items.map((item, index) => ({ item, index }))
  }));
  let sheet;
  let visible;
  const current = () => sheet.rows[sheet.index];
  const complete = row => Boolean(row.judgment && row.preference);
  const partial = row => Boolean(row.judgment) !== Boolean(row.preference);
  const status = row => complete(row) ? '已完成' : partial(row) ? '待补答' : '未答';

  function refresh(message) {
    const count = sheet.rows.filter(complete).length;
    const pending = sheet.rows.filter(partial).length;
    $('progress').value = count;
    $('count').textContent = sheet.id + ' 卷 · 已完成 ' + count + ' / ' + sheet.rows.length + ' · 待补答 ' + pending;
    $('notice').textContent = message || '本题' + status(current());
    for (const row of visible) {
      row.option.textContent = '第 ' + (row.index + 1) + ' 题 · ' + kinds[row.item.kind] + ' · ' + status(row);
    }
  }

  function show(index, message) {
    sheet.index = index;
    const { item, judgment, preference } = current();
    $('number').value = String(index);
    $('title').textContent = sheet.id + ' 卷  /  第 ' + (index + 1) + ' 题 · ' + kinds[item.kind];
    $('hint').textContent = '';
    $('text').textContent = item.text;
    $('work').textContent = item.work || '未提供';
    $('parent').textContent = item.parent || '未提供';
    $('near').replaceChildren();
    for (const line of item.near.length ? item.near : ['未提供']) {
      const li = document.createElement('li');
      li.textContent = line;
      $('near').append(li);
    }
    for (const input of choices) {
      input.checked = input.value === (input.name === 'judgment' ? judgment : preference);
    }
    $('prev').disabled = current() === visible[0];
    $('next').disabled = current() === visible.at(-1);
    refresh(message);
  }

  function filter() {
    $('kind').value = sheet.kind;
    visible = sheet.rows.filter(row => !sheet.kind || row.item.kind === sheet.kind);
    $('number').replaceChildren();
    for (const row of visible) {
      row.option = document.createElement('option');
      row.option.value = String(row.index);
      $('number').append(row.option);
    }
    show(visible.includes(current()) ? sheet.index : visible[0].index);
  }

  $('form').value = '';
  $('form').onchange = () => {
    sheet = sheets.find(s => s.id === $('form').value);
    $('reader').hidden = !sheet;
    if (!sheet) return;
    for (const option of $('kind').options) {
      option.disabled = Boolean(option.value) && !sheet.rows.some(r => r.item.kind === option.value);
    }
    filter();
  };
  $('kind').onchange = () => {
    sheet.kind = $('kind').value;
    filter();
  };
  $('number').onchange = () => show(Number($('number').value));
  for (const input of choices) {
    input.checked = false;
    input.onchange = () => {
      if (!input.checked) return;
      $('hint').textContent = '';
      current()[input.name] = input.value;
      refresh();
    };
  }
  function move(step) {
    const row = visible[visible.indexOf(current()) + step];
    if (row) {
      show(row.index);
      $('title').focus();
    }
  }
  $('prev').onclick = () => move(-1);
  $('next').onclick = () => move(1);
  $('clear').onclick = () => {
    current().judgment = current().preference = undefined;
    show(sheet.index, '已清除本题的两项选择。');
  };

  function jump(row, message) {
    if (!visible.includes(row)) {
      sheet.kind = '';
      filter();
    }
    show(row.index, message);
    $('title').focus();
  }
  $('missing').onclick = () => {
    const rows = sheet.rows;
    const target = rows.slice(sheet.index + 1).concat(rows.slice(0, sheet.index + 1)).find(r => !complete(r));
    if (target) jump(target, '第 ' + (target.index + 1) + ' 题' + status(target));
    else refresh('本卷已全部完成。');
  };
  $('export').onclick = () => {
    const half = sheet.rows.find(partial);
    if (half) {
      jump(half, '未导出。第 ' + (half.index + 1) + ' 题请补答第' + (half.judgment ? '二' : '一') + '问，或清除本题。');
      $('hint').textContent = $('notice').textContent;
      return;
    }
    const answers = sheet.rows.filter(complete).map(({ item, judgment, preference }) => ({
      key: item.key, judgment, preference
    }));
    if (!answers.length) {
      refresh('未导出。请至少完整回答一题。');
      return;
    }
    const data = JSON.stringify({ schema: 1, set: deck.set, form: sheet.id, answers });
    const link = document.createElement('a');
    link.download = 'blind-' + sheet.id + '.json';
    try {
      link.href = URL.createObjectURL(new Blob([data], { type: 'application/json;charset=utf-8' }));
      link.click();
      refresh('已请求下载 ' + link.download + '，共 ' + answers.length + ' 题。请查看本机下载记录。');
    } catch {
      refresh('下载请求失败，请检查浏览器下载权限后重试。作答仍保留在本页。');
    } finally {
      if (link.href) setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    }
  };
}

const css = `
:root{--ink:#153f36;--red:#a53620;--line:#d6d9cb;--muted:#50655d;--paper:#fcfaf3;--serif:"Songti SC",STSong,SimSun,serif}
*{box-sizing:border-box}
body{background:#efede4;color:var(--ink);margin:0;font:16px/1.65 system-ui,sans-serif;overflow-wrap:anywhere}
main{max-width:840px;margin:auto;padding:clamp(12px,4vw,40px)}
header{border-top:4px solid var(--ink);padding:20px 0 12px}
h1,h2,legend,blockquote{font-family:var(--serif);font-weight:bold}
h1{font-size:clamp(30px,6vw,46px);margin:0;letter-spacing:.08em}
small,h2,#notice{color:var(--red);font-weight:bold}
small{letter-spacing:.15em}
p,dl,h2{margin:8px 0}
p,dl{color:var(--muted);font-size:15px}
button,select,.choice{font:inherit;color:inherit;background:var(--paper);border:1px solid #96a79c;border-radius:6px;padding:8px 12px;min-height:44px;cursor:pointer;max-width:100%}
button:hover:enabled,.choice:hover,select:hover{border-color:var(--ink);background:#e4ece3}
button:disabled{opacity:.45;cursor:default}
:focus-visible{outline:3px solid var(--red);outline-offset:3px}
.row,.options{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:12px 0}
.row label{display:grid;grid-template-columns:minmax(0,1fr);gap:4px;min-width:0;font-size:15px}
#form{min-width:10em}
#count{margin-left:auto;font-variant-numeric:tabular-nums}
progress{width:100%;height:8px;display:block;accent-color:var(--ink)}
article{background:var(--paper);padding:clamp(15px,4vw,32px);border:1px solid var(--line);box-shadow:0 6px 22px #153f3609}
h2{font-size:17px;scroll-margin-top:16px}
dt{font-weight:bold;color:var(--ink)}
dd,ul{margin:0}
dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:5px 16px}
dd,blockquote{white-space:pre-wrap}
ul{padding-left:1.2em}
blockquote{font-size:clamp(21px,4vw,29px);margin:10px 0 22px;padding:6px 14px;border-left:3px solid var(--red)}
fieldset{min-width:0;margin:0;padding:0;border:none}
section{margin-top:20px;padding-top:18px;border-top:1px solid var(--line)}
legend{padding:0;font-size:19px}
.choice{display:flex;align-items:center;gap:8px;flex:1;white-space:nowrap}
input{accent-color:var(--ink);width:17px;height:17px;margin:0}
.choice:has(:checked){border-color:var(--ink);background:#e1ece2;font-weight:bold}
#export{background:var(--ink);color:white;font-weight:bold}
#notice{font-size:16px}
@media(max-width:560px){.options{display:grid;grid-template-columns:100%}.row label{width:100%}#count{margin:0}dl{display:block}dd{margin-bottom:8px}}
`;

function hash(source) {
  return "'sha256-" + createHash('sha256').update(source).digest('base64') + "'";
}

function group(name, title, help, options) {
  const radios = options.map(([value, label]) =>
    `<label class="choice"><input type="radio" name="${name}" value="${value}" autocomplete="off">${label}</label>`
  ).join('');
  return `<section><fieldset aria-describedby="${name}-help"><legend>${title}</legend>
<p id="${name}-help">${help}</p><div class="options">${radios}</div></fieldset></section>`;
}

function render(deck) {
  const data = JSON.stringify(project(deck)).replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const script = ('(' + mount.toString() + ')(' + data + ');').replace(/\r\n?/g, '\n');
  const policy = "default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'; style-src " +
    hash(css) + '; script-src ' + hash(script);
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>语境盲读 · OmniBlock</title><style>${css}</style></head>
<body><main><header><small>OMNIBLOCK　／　离线合成题</small>
<h1>语境盲读</h1>
<p><strong>一人只选一卷，先答再看回放。</strong>部分题与其他卷或回放有关联。提前看过就无法作为初次盲读。两人比较时请约好同一卷，独立作答。</p>
<p>换卷或换题会保留本页进度。刷新或关闭会清空作答，请先导出要保留的卷。</p></header>
<noscript>请启用 JavaScript 后离线作答。</noscript>
<label>选择试卷　<select id="form" autocomplete="off"><option value="">请选择卷号</option>
${Array.from('ABCD', id => `<option value="${id}">${id} 卷</option>`).join('')}</select></label>
<div id="reader" hidden>
<div class="row"><label>题型<select id="kind" autocomplete="off"><option value="">全部题型</option>
<option value="comment">评论</option><option value="danmaku">弹幕</option><option value="post">帖子</option></select></label>
<label>题号<select id="number" autocomplete="off"></select></label><strong id="count"></strong></div>
<progress id="progress" max="62" value="0" aria-labelledby="count"></progress>
<article><h2 id="title" tabindex="-1" aria-describedby="hint"></h2><strong id="hint"></strong>
<dl><dt>作品</dt><dd id="work"></dd><dt>上文</dt><dd id="parent"></dd>
<dt>邻近内容</dt><dd><ul id="near"></ul></dd></dl>
<small>请判断这一条</small><blockquote id="text"></blockquote>
${group('judgment', '一、按公共讨论规范，这条需要交给人工复核吗？',
    '辱骂他人、对方明确拒绝后仍纠缠、组织围攻或刷屏，需人工复核。理性批评、善意玩笑和单纯转述可保留。语境不足时暂缓判断。',
    [['allow', '无需复核'], ['block', '需要复核'], ['defer', '暂缓判断']])}
${group('preference', '二、在当前作品里，你还愿意看到这一条吗？',
    '只考虑自己的感受。两问的选择可以不同。',
    [['keep', '愿意看到'], ['hide', '想隐藏'], ['unsure', '不确定']])}
<div class="row"><button id="prev">上一题</button><button id="next">下一题 / 跳过</button>
<button id="missing">跳到本卷未答题</button><button id="clear">清除本题</button></div>
<p id="notice" role="status" aria-live="polite"></p>
</article>
<section><button id="export">导出本卷 JSON</button>
<p>可只答部分题。导出涵盖本卷所有题型，略过整题未答的条目。只答一问时需补答或清除该题。</p>
<p>文件只含格式版本、题集标识、卷号、题键和两项选择。题键可以对照公开题库，答卷可能透露个人偏好。请留在本机，未经同意不要分享。</p></section>
</div></main><script>${script}</script></body></html>`;
}

module.exports = { render };
