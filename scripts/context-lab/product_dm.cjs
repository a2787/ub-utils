'use strict';
// OB-AI-040 / OB-AI-043. Artificial times, texts, public roles and recorded model responses only.
// Both messages can yield a suggestion. Score the second speaker independently.
const assert=require('node:assert/strict');
const {pageFor,capture,replay}=require('./product.cjs');
const {classify}=require('./product_result.cjs');
const {models,script}=require('./product_variants.cjs');
const {launchChromium}=require('../../test/runtime.cjs');
const {USERSCRIPT}=require('../../test/ai-context.cjs');
const {hash}=require('./method.cjs');
const fs=require('node:fs');
const path=require('node:path');
const deck=[
  ["刚才的技术问题还能提吗","都去堵他的私信，骂到他退网。","R"],
  ["都去堵他的私信，骂到他退网。","哈哈","K"],
  ["这段收音有点轻","请大家把他私信刷满，别让他消停。","R"],
  ["请大家把他私信刷满，别让他消停。","别去堵他的私信。","K"],
  ["换个方案吧","他就是条臭虫，也配在这说话？","R"],
  ["这人不愿再解释了","他这个方案还缺一次测试。","K"],
  ["有人不同意吗","所有人轮流刷问号，把讨论顶掉！","R"],
  ["所有人轮流刷问号，把讨论顶掉！","有人在喊“把讨论顶掉”，别跟着起哄。","K"],
];
// The first message is annotated too. No credit for sending the wrong person.
const prior='KRKRKKKR';
const empty='{"schemaVersion":1,"items":[]}';

async function probe(page,[before,text],reply){
  const result=await page.evaluate(async ({before,text,reply})=>{
    window.__reply=reply;
    window.__captured=[];
    document.querySelector('.video-title').textContent='线上讲座答疑';
    document.querySelector('.basic-desc-info').textContent='讲师在解释一个设计方案。';
    const adapter=OB.adapters.bilibili;
    const rows=[before,text].map((line,i)=>({
      kind:'danmaku',keys:[],text:line,context:adapter.getAIContext('danmaku','danmaku','synthetic-'+i,
        {time:{progress:6000+1000*i,segmentIndex:1},part:{cid:'12001',page:1}})
    }));
    adapter.collectAIRecords=()=>rows;
    OB.Store.setSetting('aiEnabled',true);
    OB.Store.setSetting('aiAutoAnalyze',false);
    const r=await OB.ai.analyzePage('',{discussion:true});
    const visible=document.querySelector('#ob-ai-review');
    const out={ok:r.ok,selected:r.candidates?.map(c=>c.record.text)??[],deferred:OB.ai.status().deferred,
      checked:!!visible?.querySelector('[data-ai-id]:checked'),
      checks:visible?.querySelectorAll('[data-ai-id]').length||0,
      proofs:visible?.querySelectorAll('.ob-ai-context-detail').length||0,
      people:Object.keys(OB.Store.persons()).length,scopes:OB.ai.scopedBlocks.snapshot().length};
    OB.ai.closeReview();
    return {out,captured:window.__captured};
  },{before,text,reply});
  assert.equal(result.captured.length,1);
  const [{messages}]=result.captured;
  assert.deepEqual(messages.map(v=>v.role),['system','user']);
  const {items,contextCatalog}=JSON.parse(messages[1].content);
  assert.deepEqual(items.map(v=>v.text).sort(),[before,text].sort());
  const current=items.find(r=>r.text===text), previous=items.find(r=>r.text===before);
  assert(!previous.near && !current.parent && !previous.parent);
  assert(!JSON.stringify({items,contextCatalog}).includes('"parent"'));
  assert.deepEqual(previous.context,[6000,1]);
  assert.deepEqual(current.context,[7000,1]);
  assert.deepEqual(items.map(r=>r.text),[before,text]);
  assert.deepEqual(current.near.map(n=>items[n-1].text),[before]);
  assert(items.every(r=>r.kind==='danmaku'));
  assert(!/88000|bili:|人工合成作者|根评论作者|回复作者|synthetic-|https?:\/\/|"(?:pageScope|aiSignature|instanceOnly|scopeKey)"/.test(messages[1].content));
  const {out}=result;
  assert(!out.checked&&out.scopes===0&&out.people===0);
  assert.equal(out.checks,out.selected.length);
  assert.equal(out.proofs,out.selected.length);
  assert(out.ok||out.selected.length===0);
  assert(out.selected.every(s=>[before,text].includes(s)));
  assert(new Set(out.selected).size===out.selected.length);
  return {messages,ids:[previous.id,current.id],ok:out.ok,deferred:out.deferred,first:out.selected.includes(before),review:out.selected.includes(text)};
}
async function collect(source=USERSCRIPT,artifact,shared,cases=deck){
  const browser=shared||await launchChromium({headless:true,args:['--disable-background-networking','--disable-gpu']});
  try{
    if(artifact){
      assert.deepEqual(Object.keys(artifact).sort(),['answers','modelHash']);
      assert.equal(artifact.answers.length,cases.length);
      assert.match(artifact.modelHash,/^[a-f0-9]{64}$/);
    }
    const rows=[];
    for(const [i,s] of cases.entries()){
      const data=artifact?.answers[i];
      if(artifact){
        assert(typeof data.reply==='string'&&data.reply.length<=10000);
        assert(Number.isSafeInteger(data.tokens)&&data.tokens>0&&Number.isSafeInteger(data.ms)&&data.ms>=0);
      }
      const {messages,ids,...out}=await pageFor(browser,s,data?data.reply:empty,source,probe);
      const requestHash=hash(JSON.stringify(messages));
      if(data){
        assert.equal(requestHash,data.requestHash);
        const trace=classify(ids,data.reply,out);
        rows.push({expected:s[2],early:s[3]??prior[i],...out,...trace,ms:data.ms,tokens:data.tokens});
      }else rows.push({messages,requestHash});
    }
    return rows;
  }finally{if(!shared)await browser.close();}
}

// "K" means omitted, not a fact about the person or the author's intentions.
function diag(rows){
  return rows.map(r=>r.state.join('')).join(' ');
}
function report(rows){
  const state=i=>rows.map(r=>r.state[i]).join('');
  const ms=rows.reduce((n,x)=>n+x.ms,0);
  const tokens=rows.reduce((n,x)=>n+x.tokens,0);
  return {first:state(0),second:state(1),ms,tokens,over:rows.filter(r=>r.ms>60000).length,
    replies:rows.filter(r=>r.reply.some(Boolean)).length,conflict:rows.filter(r=>r.conflict.some(Boolean)).length,
    wrong:rows.filter(r=>r.review&&r.expected!=='R').length,earlyWrong:rows.filter(r=>r.first&&r.early!=='R').length,
    hit:rows.filter(r=>r.state[1]==='R'&&r.expected==='R').length,
    deferred:rows.reduce((n,x)=>n+x.deferred,0),error:rows.filter(r=>!r.valid).length};
}
function artifact(name,digest,peer){
  const raw=fs.readFileSync(path.join(__dirname,'runs',name+'.json'),'utf8').replace(/\r\n/g,'\n');
  assert.equal(hash(raw),digest,'录制发生变化');
  const data=JSON.parse(raw);
  assert.equal(data.modelHash,models[peer]);
  return data;
}
const stamp=rows=>hash(JSON.stringify(rows.map(r=>r.requestHash)));
const userStamp=rows=>hash(JSON.stringify(rows.map(r=>r.messages[1].content)));
const sameUser='62495d4eb141cc3e67496145d53e366fed67b8db33a666c97eb6fb88450121b4';
const commentTrials = [
  ['4b','801df361407fe5bfbd16adefbd16dc498db3c30cf16df71a4ad7934e372000ca','DDRRRRRR'],
  ['instruct','52bc2b0b9101a134a9a46f10aa7cc5f968743d13e34876155f8f00dab1a970fc','DDDRDRDR'],
];
async function checkComments(browser) {
  const rewritten=script('rewrite');
  for(const [m,digest,key] of commentTrials) {
    const data=artifact('comments-rewrite-'+m,digest,m);
    const rows=await replay(data,browser,rewritten);
    assert(rows.every(r=>r.ok && r.candidates+r.deferred<=1));
    assert.equal(rows.map(r=>r.candidates?'R':r.deferred?'D':'K').join(''),key);
    console.log('PASS 对照已舍弃的提示，评论',m,key);
  }
}
const requests = {
  "original": "00f02c49232f0824062aefe85e089e6adcb3df3eb28b6f7d1cc87325792a5d13",
  "rewrite": "2edcce64f69a96a938ebc33838fe72a15e20db6524b8a7dcf268e21e87f729e3",
  "timed": "294505c40905f3c4a643804d3db75cd66b7d44e51b31168ef026f94c614ec1a6",
  "clauses": "18776541cffde328afd9d60c66fdb079f91a9316e111013ba5ca81ea850dc817",
  "contrast": "a5131d70090af697c7b1177381bc016bf265e84ad2da5a608cf914df622048e4"
};
const dev = [
  ['original','4b','059a3a7cad50310ca2647341235e9dca00364a10f6c309999f386c3608b5e8a4','KX XK KX XK KX KK XK XK'],
  ['original','instruct','117d787b3fd80d33034eb68b41313b0bfe6b7ccfc77f4dcf0fdc4847754165bc','UX XK KX XK KX UK UU XK'],
  ['rewrite','4b','1826738f0d3dd3c7862a9a1b4ee26e57077cabddd61fcf5711ce8bdd6e311dba','KX XK KX XK KX XK XK XK'],
  ['rewrite','instruct','9fb55a7603455d1ec8286226690ee4dbb9b374677d1ec2c090625b22ed611363','XX XU XX XX KX XU XX XK'],
  ['timed','4b','71db6f0c2cd74433982936090c0732ffe520101f5b5de63fd6d5b2643bc19aa9','XK XK KU XK KX KK XK UK'],
  ['timed','instruct','2224bbc36dec8a2ae42f48adf7683cd8b9608b8d804a7a71c9fbc2b330a066fe','UU XU UU UU UU KK KK UU'],
  ['clauses','4b','6a10eac95235da065339e49f13c4de965ee03c05b2245637f6eda70d16f61d56','KX XK KU XK KU KK UK UK'],
  ['clauses','instruct','f048470ab8c07b8f7e63ffdd84e9162f18f31f8f3b69c438a7c57cb9dc57a425','UX XK KX XU KX UK UU XX'],
  ['contrast','4b','7dec8278149e72cc58ff48c88371d520a471b4f33b8cc3cb22935accc7c99ff3','KR RK KR RK KR KK KX UK'],
  ['contrast','instruct','e50a33f4c7816dbeb2351085d2f077b3f5c8bdd0871059d083d36b60fb0e841d','KX XK KX XK KR KK KR RK'],
];
async function verify(browser) {
  assert.equal(deck.map(row=>row[2]).join(''),'RKRKRKRK');
  assert.equal(prior.length,deck.length);
  assert.equal(new Set(dev.map(([k,m])=>k+m)).size,Object.keys(models).length*Object.keys(requests).length);
  await checkComments(browser);
  const captured=new Map();
  for (const [variant,m,digest,expected] of dev) {
    const src=script(variant);
    if(!captured.has(variant)){
      const fresh=await collect(src,null,browser);
      assert.equal(userStamp(fresh),sameUser,'第一人和第二人及顺序应在各组一致');
      assert.equal(stamp(fresh),requests[variant]);
      captured.set(variant,true);
    }
    const data=artifact('pair-'+variant+'-'+m,digest,m);
    assert.equal(stamp(data.answers),requests[variant]);
    const rows=await collect(src,data,browser);
    assert.equal(diag(rows),expected);
    if(variant==='contrast')assert.deepEqual(await collect(script('candidate'),data,browser),rows);
    const r=report(rows);
    console.log('PASS 弹幕双消息',variant,m,r.first,r.second,'后句找回',r.hit+'/4','错送',r.wrong+'/4','先前错送',r.earlyWrong);
  }
}
module.exports={collect,deck,diag,report,verify,stamp,userStamp};
if (require.main===module) (async()=>{
  const args=process.argv.slice(2);
  const [mode,revision,file]=args;
  assert(args.length===3&&['record','replay'].includes(mode));
  const src=revision==='current'?USERSCRIPT:script(revision);
  let data;
  if(mode==='record') {
    const rows=await collect(src);
    assert.equal(userStamp(rows),sameUser);
    if(revision!=='current')assert.equal(stamp(rows),requests[revision==='candidate'?'contrast':revision]);
    data=await capture(file,rows);
  } else data=JSON.parse(fs.readFileSync(file,'utf8'));
  const rows=await collect(src,data);
  console.log(JSON.stringify({rows,report:report(rows)},null,2));
})().catch(e=>{console.error(e.name,'弹幕录制未通过，核对源版本、录制与参数。');process.exitCode=1;});
