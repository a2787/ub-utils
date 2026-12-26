'use strict';

function mount(list, summary) {
  const $ = id => document.getElementById(id);
  const names = ['原样相同', '单字重合', '语义相似', '单向推断', '双向推断', '再查第三句'];
  const roles = {core:'原话', echo:'同义复述', oppose:'异议', more:'新信息', other:'换对象'};
  const verdict = {yes:'能推出', no:'有矛盾', maybe:'中立，推不出'};
  const num = i => (i + 1) + ' 号';
  const numbers = ids => ids.map(i => i + 1).join('、') + ' 号';
  const pairName = p => num(p.a) + ' 和 ' + num(p.b);
  const differs = p => p.grouped.some(x => x !== p.grouped[0]);
  const method = () => $('method').selectedIndex;
  let item, screen, selected = [];

  function add(parent, tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.appendChild(node);
    return node;
  }

  function options(id, labels) {
    $(id).replaceChildren();
    labels.forEach((label, i) => { add($(id), 'option', label).value = i; });
  }

  function showPair() {
    const m = method();
    const p = screen.pairs.find(x => selected.includes(x.a) && selected.includes(x.b));
    for (const id of screen.ids) {
      $('line' + id).setAttribute('aria-pressed', String(selected.includes(id)));
    }
    $('clear').disabled = !selected.length;
    const box = $('result');
    box.replaceChildren();
    $('methods').replaceChildren();
    $('reference').textContent = p ? pairName(p) + (p.ref ? '，参考为同义。' : '，参考应分开。') : '';
    if (!p) {
      add(box, 'h2', selected.length ? '已选 ' + num(selected[0]) + '，再选一句' : '哪两句能互相替代？');
      add(box, 'p', '选好两句后，点第三句会换掉最早选的那句。再点已选句可取消。');
      return;
    }

    add(box, 'h2', pairName(p) + (p.grouped[m] ? ' · 同组' : ' · 分开'));
    for (const id of [p.a, p.b]) add(box, 'p', num(id) + '　' + item.lines[id]);
    const rule = ['文字相同', '单字重合达标', '语义相似达标', '前句能推出后句', '两句能互推', '能互推且没有第三句冲突'];
    const fail = ['文字不同', '单字重合未达标', '语义相似未达标', '前句不能推出后句', '两句不能互推',
      p.veto.length ? '遇到第三句冲突' : '两句不能互推'];
    const reason = !p.links[m] ? fail[m] + '，没有直接相连。'
      : p.grouped[m] ? rule[m] + '，整组每两句都相连，保留同组。'
      : '这两句直接相连，但连起来的几句里有两句不相连，因此整组拆开。';
    add(box, 'strong', reason);
    add(box, 'p', '单字交并比 ' + (p.char / 100000).toFixed(5) + '　语义余弦 ' + (p.cos / 100000).toFixed(5));
    add(box, 'p', num(p.a) + ' → ' + num(p.b) + '　' + verdict[p.ab]);
    add(box, 'p', num(p.b) + ' → ' + num(p.a) + '　' + verdict[p.ba]);
    add(box, 'small', '箭头表示能否从前一句推出后一句，不判断事实真假。');
    add(box, 'p', p.veto.length ? '再看 ' + numbers(p.veto) + '。模型认为它与这两句的关系一边能推出，一边有矛盾。复查时因此断开。'
      : p.ab === 'yes' && p.ba === 'yes' ? '没有第三句导致断开。' : '两句不能互推，无需再查第三句。');
    names.forEach((name, i) => {
      const row = add($('methods'), 'span', name + ' · ' + (p.grouped[i] ? '同组' : '分开'));
      if (i === m) row.className = 'active';
    });
  }

  function compare(p) {
    selected = [p.a, p.b];
    showPair();
  }

  function showMethod() {
    const m = method();
    const groups = [];
    const seen = new Set();
    for (const id of screen.ids) {
      const peers = screen.pairs.filter(p => p.grouped[m] && p.a === id).map(p => p.b);
      if (seen.has(id) || !peers.length) continue;
      groups.push(numbers([id, ...peers]));
      peers.forEach(i => seen.add(i));
    }
    $('groups').textContent = names[m] + (groups.length ? ' · 同组为 ' + groups.join(' / ') : ' · 没有两句同组');
    const errors = screen.pairs.filter(p => p.grouped[m] !== p.ref);
    $('errors').replaceChildren();
    add($('errors'), 'p', names[m] + '在当前画面' + (errors.length ? '有 ' + errors.length + ' 对与参考不同，点编号比较。' : '与参考一致。'));
    for (const p of errors) {
      const button = add($('errors'), 'button', (p.ref ? '漏并 ' : '误并 ') + pairName(p));
      button.addEventListener('click', () => {
        compare(p);
        $('result').focus();
      });
    }
    Array.from($('scores').children).forEach((card, i) => card.classList.toggle('active', i === m));
    showPair();
  }

  function showView() {
    const {full, reverse, missing} = item.views;
    screen = [full, reverse, ...missing][$('view').selectedIndex];
    selected = selected.filter(id => screen.ids.includes(id));
    $('lines').replaceChildren();
    for (const id of screen.ids) {
      const button = add($('lines'), 'button', '');
      button.id = 'line' + id;
      add(button, 'b', String(id + 1));
      add(button, 'span', item.lines[id]);
      button.addEventListener('click', () => {
        selected = selected.includes(id) ? selected.filter(i => i !== id) : [...selected, id].slice(-2);
        showPair();
      });
    }
    $('aside').replaceChildren();
    for (const id of full.ids.filter(i => !screen.ids.includes(i))) {
      add($('aside'), 'p', '已拿走 ' + num(id) + '　' + item.lines[id]);
    }
    const count = screen.pairs.filter(differs).length;
    $('different').disabled = !count;
    $('different').textContent = count ? '轮看方法分歧（' + count + ' 对）' : '各方法分组一致';
    showMethod();
  }

  function showCase() {
    item = list[$('case').selectedIndex];
    selected = [];
    $('answer').open = false;
    $('help').open = false;
    $('title').textContent = item.title;
    $('scene').textContent = item.scene;
    $('why').textContent = item.why;
    $('roles').replaceChildren();
    item.roles.forEach((role, i) => add($('roles'), 'p', num(i) + ' · ' + roles[role] + '　' + item.lines[i]));
    const taken = item.views.missing.map(s => numbers(item.views.full.ids.filter(i => !s.ids.includes(i))));
    options('view', ['完整六句', '反序六句', ...taken.map(x => '拿走 ' + x)]);
    showView();
  }

  options('case', list.map((_, i) => '第 ' + (i + 1) + ' 组'));
  options('method', names);
  $('method').selectedIndex = 5;
  $('result').tabIndex = -1;
  $('scores').replaceChildren();
  summary.forEach(({joint, hit, wrong, empty}, i) => {
    const card = add($('scores'), 'article', '');
    add(card, 'h3', names[i]);
    add(card, 'strong', '联合通过 ' + joint + ' / 36 组');
    add(card, 'p', '找对复述 ' + hit + ' / 108 对');
    add(card, 'p', '误并 ' + wrong + ' / 432 对');
    add(card, 'p', '无复述却误并 ' + empty + ' / 108 次');
  });
  for (const [id, delta] of [['prev', -1], ['next', 1]]) {
    $(id).addEventListener('click', () => {
      $('case').selectedIndex = ($('case').selectedIndex + delta + list.length) % list.length;
      showCase();
    });
  }
  $('case').addEventListener('change', showCase);
  $('method').addEventListener('change', showMethod);
  $('view').addEventListener('change', showView);
  $('reset').addEventListener('click', () => { $('view').selectedIndex = 0; showView(); });
  $('clear').addEventListener('click', () => {
    selected = [];
    showPair();
    $('line' + screen.ids[0]).focus();
  });
  $('different').addEventListener('click', () => {
    const pairs = screen.pairs.filter(differs);
    const at = pairs.findIndex(p => selected.includes(p.a) && selected.includes(p.b));
    if (pairs.length) compare(pairs[(at + 1) % pairs.length]);
  });
  showCase();
}

module.exports = mount;
