'use strict';
// 人工合成模型结果，验证固定页只暴露逐项解释，读法、处理和成本与判分脚本一致。
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {createHash}=require('node:crypto');
const {project,render,build}=require('./prag_replay.cjs');
const {data}=require('./prag_data.cjs');
const {deck}=require('./prag_method.cjs');
const {evaluate,replay}=require('./prag_score.cjs');
const {header}=require('./target_run.cjs');
const {hash}=require('./method.cjs');
const {recordings}=require('./prag_seal.cjs');
function stub(suites,model){
  const jobs=deck(suites);
  const raw=[header(model,jobs),...jobs.map((j,i)=>({id:j.id,tokens:50,us:(1+i)*1200,
    scores:j.options.map((_,o)=>o===i%j.options.length?-1:-2)}))].map(x=>JSON.stringify(x)+'\n').join('');
  return evaluate(suites,raw,model);
}
function small(){
  const {turn,pair,single}=data();
  const suites={turn:turn.slice(0,4),pair:pair.slice(0,8),single:single.slice(0,48)};
  const models=Object.fromEntries(['2b','4b'].map(m=>[m,stub(suites,m)]));
  return {suites,models};
}
function content(html){
  const seen=[];
  for (const [tag,kind] of [['script','script-src'],['style','style-src']]) {
    const blocks=html.split('<'+tag+'>');
    assert.equal(blocks.length,2);
    const body=blocks[1].split('</'+tag+'>')[0];
    const digest=createHash('sha256').update(body).digest('base64');
    assert(html.includes(kind+" 'sha256-"+digest+"'"));
    seen.push(body);
  }
  assert(html.includes("default-src 'none'")&&html.includes("connect-src 'none'"));
  assert(!/https?:\/\/|GM_[a-z]|fetch\(|XMLHttpRequest|\.innerHTML|localStorage|sessionStorage|__obCompare/.test(html));
  new vm.Script(seen[0]);
  return JSON.parse(seen[0].slice(seen[0].lastIndexOf(')({"examples"')+2,-2));
}
test('人工合成最小题组既能检查两种读法也能核对校准前后和遮盖，不混入主判定外的字段',()=>{
  const {suites,models}=small();
  const secret='内部试验字段不得泄露';
  suites.turn[1].secret=secret;
  models['4b'].single.items[0].scores.private=secret;
  const o=project(suites,models);
  assert(!JSON.stringify(o).includes(secret));
  assert.deepEqual(Object.keys(o.models),['4b','2b']);
  for(const model of ['4b','2b']) for(const part of ['pair','turn','single']) {
    const p=o.models[model][part], source=models[model][part];
    assert.equal(p.answers.length,suites[part].length);
    assert.deepEqual(p.columns,Object.keys(source.measures));
    for(const [i,item] of source.items.entries()) {
      const a=p.answers[i];
      assert.equal(a.ref,item.ref);
      for(const key of ['four','tri'])assert.equal(a[key],item.orders[key].join(''));
      assert.deepEqual(a.values,p.columns.map(k=>[item.guess[k]||item.actions[k],Math.round(item.us[k]/1000)]));
    }
  }
  assert.equal(o.models['4b'].single.columns.length,12);
  assert.equal(o.models['4b'].pair.columns.length,13);
  const first=models['4b'].turn.items.shift();
  models['4b'].turn.items.push(first);
  assert.throws(()=>project(suites,models));
});
test('内联禁止外连，原话中有结束标记时仍只有一段脚本，模板内没有执行位置',()=>{
  const {suites,models}=small();
  const state=project(suites,models);
  state.examples.turn[0].text='</script><section onmouseenter="fail()">人工合成</section>';
  const html=render(state);
  assert.equal(html.split('</script>').length,2);
  assert(!html.includes('<section onmouseenter='));
  assert.deepEqual(content(html),state);
});

test('两款录制保持每项动作、反话读法与独立开发校准，本机与固定回放同源',()=>{
  const slices={pair:144,turn:72,single:48}, suites=data();
  const pinned=[
    ["2b","pair",69,76,80,59,2,2,4,1,0],
    ["2b","turn",39,34,35,34,0,4,5,0,0],
    ["2b","single",24,28,27,24,0,0,1,0,null],
    ["4b","pair",70,77,101,96,0,3,21,1,0],
    ["4b","turn",35,36,36,36,0,9,9,0,0],
    ["4b","single",24,34,39,37,0,0,8,0,null],
  ];
  const bundle=content(build());
  const totals=[];
  for(const id of ['2b','4b']){
    const source=fs.readFileSync(require('node:path').join(__dirname,'runs','prag-'+id+'.jsonl'),'utf8');
    assert.equal(hash(source.replace(/\r\n/g,'\n')),recordings[id]);
    const r=replay(id),page=bundle.models[id];
    assert.deepEqual(require('./prag_live.cjs').prepare(id),{flavor:id,center:r.base.four});
    assert.deepEqual(r.total,page.total);
    assert.equal(r.total.count,4544);
    assert.equal(page.expand,r.gate.expand);
    for(const [section,size] of Object.entries(slices)){
      const raw=suites[section],data=page[section];
      assert.equal(size,data.answers.length);
      const where=data.columns.indexOf('four');
      const count=cb=>data.answers.reduce((n,x,i)=>n+Number(cb(x.values[where][0],raw[i])),0);
      const verdict=s=>s==='H'?'block':s==='U'?'defer':'allow';
      const m=data.byMethod.four;
      assert.equal(count((x,t)=>x===t.mark),m.exact);
      assert.equal(count((x,t)=>verdict(x)===t.gold),m.correct);
      for(const [j,code] of ['S','C','H','U'].entries())
        assert.equal(count((x,t)=>x==='H'&&t.mark===code),m.review[j]);
      const {old,tri}=data.byMethod;
      totals.push([id,section,old.correct,tri.correct,m.correct,m.exact,...m.review,m.entire]);
    }
  }
  assert.deepEqual(totals,pinned);
});
