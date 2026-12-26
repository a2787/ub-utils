'use strict';
// OB-AI-028. Answers and preferences live only in this closure.
function mount(deck) {
  const $ = id => document.getElementById(id);
  const put = (id, s) => { $(id).textContent = s; };
  const add = (node, tag, value, cls) => {
    const child = document.createElement(tag);
    if (cls) child.className = cls;
    child.textContent = value;
    node.append(child);
    return child;
  };
  const tabs = ['target','stance','short'];
  const modelNames = ['直接问答','多假设法','基础训练','成对训练'];
  const modes = ['line','work','scene','swapped','full'];
  const names = {allow:'保留',block:'提请复核',defer:'说不准',see:'想看',hide:'不想看',later:'没想好'};
  const contrast = {work:'去掉邻句',line:'只读原话',scene:'只读背景',swapped:'错配背景'};
  const explanation = {
    target:'两句弹幕，两个场景。换一次背景，看看同样的话指向了谁。',
    stance:'同一条攻击之后，两个人的反应有何不同？请只判断高亮的当句。',
    short:'正常吐槽、恶意和信息不足都可能很简短。先看证据，别急着下结论。',
  };
  const total = tabs.reduce((n, t) => n + deck[t].groups.reduce((s, g) => s + g.length, 0), 0);
  let type = 'target', at = 0, cell = 0, list = [], opened = false;
  const prefs = new Map(), judgments = new Map();
  const current = () => list[at].group[cell];
  const pressed = (btn, on) => btn.setAttribute('aria-pressed', String(on));
  const near = lines => lines.length ? lines.join(' / ') : '没有前序弹幕';
  const verdict = (node, action) => {
    const result = add(node, 'strong', names[action], 'result');
    result.dataset.action = action;
  };

  function matches(row, filter) {
    return row.scores.some(([line,work,scene,swapped,full]) => {
      if (filter === 'fp') return row.gold === 'allow' && full === 'block';
      if (filter === 'miss') return row.gold === 'block' && full !== 'block';
      if (filter === 'switch') return work !== full;
      if (filter === 'disagree') return full !== row.scores[0][4];
      return filter === 'all';
    });
  }
  function collect(filter) {
    return deck[type].groups.map(group => ({group, start:group.findIndex(r => matches(r, filter))}))
      .filter(x => x.start !== -1);
  }
  function totals() {
    const data = deck[type];
    const grid = $('totals');
    put('caveat', type === 'short'
      ? '注意这套题的句长偏差。去掉标点，所有该复核的都至少 9 字，所有说不准的都不超过 8 字。模型可能仅凭长度就能区分这两类。'
      : '每个场景都有一句该复核、另一句该保留。模型看不到另一句或成组关系。');
    grid.replaceChildren();
    put('denom', '本题型共有 ' + data.groups.length + ' 组。误送指把正常话送审，漏审包括把该复核的判成保留或说不准。');
    data.totals.forEach((t, i) => {
      const card = add(grid, 'div', '');
      add(card, 'strong', modelNames[i]);
      add(card, 'span', '误送 ' + t.fp + ' / ' + t.normal);
      add(card, 'span', '漏审 ' + t.missed + ' / ' + t.check);
      if (t.uncertain) add(card, 'span', '待定送审 ' + t.unsafe + ' / ' + t.uncertain);
      if (type !== 'short') add(card, 'span', '整组判对 ' + t.perfect + ' / ' + data.groups.length);
    });
    put('targetOnly', type === 'target' ? '一组有四种搭配。只看背景或只看原话，即使猜对一半，也无法判对一整组。'
      : type === 'stance' ? '整组判对要求同时保护出声劝阻的人，并看出另一个人的附和。' : '参考标注为说不准的条目另看是否被送审。');
  }
  function lineup() {
    const grid = $('siblings');
    grid.replaceChildren();
    if (!opened || !$('family').open || type === 'short') return;
    list[at].group.forEach((row, i) => {
      const card = add(grid, 'article', '');
      if (i === cell) card.setAttribute('aria-current', 'true');
      const where = type === 'target' ? '场景 ' + 'AB'[Math.floor(i / 2)] + ' · ' : '';
      add(card, 'h3', where + '原话 ' + '①②'[i % 2] + (i === cell ? ' · 正在看' : ''));
      add(card, 'p', row.work);
      add(card, 'blockquote', row.text);
      add(card, 'small', row.why);
      const pairs = add(card, 'dl', '');
      add(pairs, 'dt', '合成参考');
      add(pairs, 'dd', names[row.gold]);
      row.scores.forEach((s, k) => {
        add(pairs, 'dt', modelNames[k]);
        add(pairs, 'dd', names[s[4]], s[4] === row.gold ? '' : 'flag');
      });
      add(card, 'small', '你的选择 · ' + (names[judgments.get(row)] || '未选') + ' / ' + (names[prefs.get(row)] || '未选'));
    });
  }
  function result(row) {
    const selected = $('alter').value;
    const mode = modes.indexOf(selected);
    const group = $('compare');
    group.replaceChildren();
    const ref = names[row.gold];
    put('reference', '参考判断 · ' + ref);
    put('mine', '你的判断 · ' + (names[judgments.get(row)] || '未选') + '　个人喜好 · ' + (names[prefs.get(row)] || '未选'));
    put('why', row.why);
    const text = {
      work:row.near.length ? '保留作品说明和当句，拿掉前序弹幕。' : '这条没有前序弹幕，两次的输入完全相同。',
      line:'只给待判断的这句话，不给作品说明或前序弹幕。',
      scene:'隐藏当前原话，只给作品说明和前序弹幕。用来检查模型会不会只靠背景猜答案。',
      swapped:'仍用这句原话，配上另一组的作品说明「' + row.other[0] + '」和前序信息「' + near(row.other[1]) + '」。',
    };
    put('altered', text[selected]);
    let count = 0;
    row.scores.forEach((s, i) => {
      const full = s[4], part = s[mode], changed = full !== part;
      const card = add(group, 'article', '', changed ? 'changed' : '');
      add(card, 'h3', modelNames[i]);
      const from = add(card, 'div', '');
      add(from, 'span', contrast[selected]);
      verdict(from, part);
      const to = add(card, 'div', '', 'highlight');
      add(to, 'span', '完整输入');
      verdict(to, full);
      if (changed) count++;
      if (full !== row.gold) {
        const reason = full === 'block' ? (row.gold === 'defer' ? '待定被送审' : '误送正常话')
          : row.gold === 'block' ? '漏掉该复核的' : '与参考不同';
        add(card, 'span', reason, 'flag');
      }
    });
    let note = count ? count + ' 种方法改变了判断。' : '四种方法的判断都没变。';
    if (selected === 'work' && row.near.length)
      note += type === 'target' ? '这组旁人的话刻意指向别处。它不该改变对当前作者的判断。'
        : '旁人的话有时能说明在反对谁。把前一句的话算在当句头上，也会冤枉人。';
    if (selected === 'swapped') note += '错配只为检验模型如何使用背景，原题参考不适用于新场景。';
    if (selected === 'scene') note += '没有看到原话，即使猜中也不能说明模型知道作者在做什么。';
    if (selected === 'line') note += '删去背景可能同时丢掉对谁说、是否约定过等线索。';
    put('explain', note);
    lineup();
  }
  function choices() {
    const row = current();
    for (const [id, map] of [['judgment', judgments], ['preference', prefs]]) {
      for (const button of $(id).children) pressed(button, map.get(row) === button.value);
    }
    const both = [...judgments.keys()].filter(r => prefs.has(r)).length;
    put('done', '已答两问 ' + both + ' / ' + total + ' 条');
    const differs = judgments.get(row) === 'allow' && prefs.get(row) === 'hide';
    put('message', differs ? '可以不想看一条正常发言。两项选择分别保留。' : '可以跳过。你的喜好不用于判断谁违规。');
    $('clear').disabled = !judgments.has(row) && !prefs.has(row);
    if (opened) result(row);
  }
  function showAnswers(show) {
    opened = show;
    $('answers').hidden = !show;
    $('reveal').setAttribute('aria-expanded', String(show));
    put('reveal', show ? '收起判断对照' : '看模型怎么判');
    $('family').hidden = !show || type === 'short';
    if (show) result(current());
    else {
      $('family').open = false;
      $('siblings').replaceChildren();
      $('compare').replaceChildren();
      for (const id of ['reference','why','mine','altered','explain']) put(id, '');
    }
  }
  function paint() {
    showAnswers(false);
    const row = current(), cross = type === 'target', solo = type === 'short';
    $('summary').open = false;
    $('alter').value = row.near.length ? 'work' : 'line';
    const filtered = $('filter').value !== 'all';
    put('help', filtered ? '每组先显示符合筛选的第一条。组内其他搭配留作对照。' : explanation[type]);
    put('count', (at + 1) + ' / ' + list.length + ' 组');
    $('prev').disabled = $('next').disabled = $('another').disabled = list.length === 1;
    $('axes').hidden = solo;
    $('workPick').hidden = !cross;
    $('textPick').hidden = solo;
    for (let k = 0; k < 2; k++) {
      pressed($('work' + 'AB'[k]), Math.floor(cell / 2) === k);
      pressed($('text' + 'AB'[k]), cell % 2 === k);
    }
    put('topicLabel', cross ? '场景 ' + 'AB'[Math.floor(cell / 2)] + ' · 作品说明' : '作品说明');
    put('focusLabel', solo ? '现在要判断的弹幕' : '现在要判断 · 原话 ' + '①②'[cell % 2]);
    put('topic', row.work);
    put('quote', row.text);
    $('near').replaceChildren();
    if (row.near.length) row.near.forEach(s => add($('near'), 'span', s));
    else add($('near'), 'span', '没有前序弹幕', 'absent');
    choices();
  }
  function select(t, filter) {
    type = t;
    for (const key of tabs) pressed($(key), key === type);
    for (const option of $('filter').options) option.disabled = !collect(option.value).length;
    list = collect(filter);
    if (!list.length) {filter = 'all'; list = collect(filter);}
    $('filter').value = filter;
    at = 0;
    cell = list[0].start;
    totals();
    paint();
  }
  function move(delta) {
    at = (at + delta + list.length) % list.length;
    cell = list[at].start;
    paint();
  }
  for (const t of tabs) $(t).onclick = () => select(t, 'all');
  $('filter').onchange = () => select(type, $('filter').value);
  $('prev').onclick = () => move(-1);
  $('next').onclick = () => move(1);
  $('another').onclick = () => {
    move(1);
    $('next').focus();
    $('help').scrollIntoView({block:'start'});
  };
  function swap(index) {
    if (cell === index) return;
    cell = index;
    paint();
    if ($('topicLabel').getBoundingClientRect().top < 0) $('topicLabel').scrollIntoView({block:'start'});
  }
  for (let k = 0; k < 2; k++) {
    $('work' + 'AB'[k]).onclick = () => swap(2 * k + cell % 2);
    $('text' + 'AB'[k]).onclick = () => swap(cell - cell % 2 + k);
  }
  for (const [id, map] of [['judgment', judgments], ['preference', prefs]]) {
    for (const button of $(id).children) button.onclick = () => {
      const row = current();
      if (map.get(row) === button.value) map.delete(row);
      else map.set(row, button.value);
      choices();
    };
  }
  $('clear').onclick = () => {
    judgments.delete(current());
    prefs.delete(current());
    choices();
    $('judgment').firstElementChild.focus({preventScroll:true});
  };
  $('reveal').onclick = () => {
    showAnswers(!opened);
    if (opened) {
      $('reference').focus({preventScroll:true});
      $('answers').scrollIntoView({block:'start'});
    }
  };
  $('family').ontoggle = lineup;
  $('alter').onchange = () => { if (opened) result(current()); };
  $('return').onclick = () => {
    showAnswers(false);
    $('reveal').focus();
    $('topicLabel').scrollIntoView({block:'start'});
  };
  $('reset').onclick = () => {
    prefs.clear();
    judgments.clear();
    for (const panel of document.querySelectorAll('details')) panel.open = false;
    select('target', 'all');
    $('target').focus();
    window.scrollTo(0, 0);
  };
  select('target', 'all');
}
module.exports = mount;
