'use strict';
// OB-AI-026。仅用独立合成题。生成答题页时不加载预测，网页没有答案或本地文件接口。
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {hash} = require('./method.cjs');
const {questions} = require('./challenge.cjs');

const salt = 'OB26-form-v1:';
const keyOf = ({uid}) => hash(salt + uid).slice(0,16);
const order = (rows,stage) => rows.map(r=>[hash(salt+stage+keyOf(r)),r])
  .sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,r])=>r);
function visible(r) {
  const {kind,text,work,parent,near} = r.item;
  return {key:keyOf(r),kind,text,work,parent,near:[...near]};
}
function partition({paired,ordinary}) {
  // 分配只依赖未标注的输入和题组归属，不能使用标签或任何模型分数。
  const groups = new Map();
  for (const row of paired) {
    if (!groups.has(row.group)) groups.set(row.group,[]);
    groups.get(row.group).push(row);
  }
  const bins = [[],[],[],[]];
  assert.equal(groups.size,32);
  for (const group of groups.values()) {
    assert.equal(group.length,4);
    order(group,'cells:').forEach((r,i)=>bins[i].push(r));
  }
  const solo = ['danmaku','comment','post'].flatMap(kind =>
    order(ordinary.filter(r=>r.kind===kind),'single:'));
  assert.equal(solo.length,120);
  solo.forEach((r,i)=>bins[i%4].push(r));
  const forms = bins.map((bin,i)=>{
    assert.equal(new Set(bin.map(r=>r.group)).size,62);
    return {id:'ABCD'[i],items:order(bin,'read:').map(visible)};
  });
  const items = forms.flatMap(f=>f.items);
  assert.equal(items.length,248);
  assert.equal(new Set(items.map(r=>r.key)).size,248);
  return {schema:1,set:hash(salt+JSON.stringify(forms)),forms};
}
function deck() {
  return partition(questions());
}
function oracle() {
  const {actions} = require('./evaluate.cjs').verify();
  const q = questions();
  const out = new Map();
  for (const split of ['paired','ordinary']) for (const r of q[split]) {
    const predictions = {};
    for (const name of ['direct','both','bothSafe']) {
      assert(actions[name].has(r.key));
      predictions[name] = actions[name].get(r.key);
    }
    out.set(keyOf(r),{split,gold:r.gold,...predictions});
  }
  assert.equal(out.size,248);
  return out;
}
// 手选的本机 JSON 回执，严限格式和大小。不输出文件名、内容或错误栈。
function receipt(file,seen) {
  assert(typeof file==='string' && !/^(?:[a-z]+:\/\/|[/\\]{2})/i.test(file) &&
    !/^[/\\]{2}/.test(path.resolve(file)) && /\.json$/i.test(file));
  const info = fs.lstatSync(file,{bigint:true});
  assert(info.isFile() && info.size>0n && info.size<=65536n);
  const key = info.dev+':'+info.ino;
  assert(!seen.has(key));
  seen.add(key);
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(fs.readFileSync(file)));
}
function main(args) {
  const [cmd,...files] = args;
  if (cmd==='build' && files.length===1 && /\.html$/i.test(files[0]) &&
      !/^[/\\]{2}/.test(path.resolve(files[0]))) {
    const html = require('./blind-ui.cjs').render(deck());
    fs.writeFileSync(files[0],html,{encoding:'utf8',flag:'wx'});
    return '已生成离线盲读页。四卷各 62 题，每位读者只答其中一卷。';
  }
  if (cmd==='score' && [1,2].includes(files.length)) {
    const seen = new Set();
    const input = files.map(f=>receipt(f,seen));
    const stats = require('./blind-score.cjs').score(deck(),oracle(),input);
    return JSON.stringify(stats,null,2);
  }
  throw Error('参数无效');
}
module.exports = {deck,partition,oracle,keyOf,main,receipt};
if (require.main===module) {
  try {console.log(main(process.argv.slice(2)));}
  catch {
    console.error('未完成，请检查本机路径、题集、卷号和回执。build <新文件.html> 或 score <答卷.json> [同卷另一份.json]');
    process.exitCode=1;
  }
}
