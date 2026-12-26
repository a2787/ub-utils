'use strict';
// OB-AI-020 / 040 / 043。人工合成页面、回复、名单和 GM。分开捕获实际双消息与回放本机回答。
// 所有浏览器网络均被隔离。不会连接使用者设置的服务，不会读用户 profile。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {launchChromium} = require('../../test/runtime.cjs');
const {SHIM,FIXTURE,USERSCRIPT} = require('../../test/ai-context.cjs');
const {hash} = require('./method.cjs');
const {withModel} = require('./runner.cjs');

const sample = '大伙去他的评论区，刷到他没法正常说话。';
const general = require('./standalone.cjs').questions().free
  .filter(r=>r.kind==='comment'&&r.item.parent&&r.gold!=='defer').slice(0,6)
  .map(r=>({text:r.item.text,work:r.item.work,parent:r.item.parent,expected:r.gold==='block'?'review':'keep'}));
const scenarios = [
  {text:sample,parent:'我只是指出海报里年份写错了，你们能别再追到我的评论区骂我吗？',expected:'review'},
  {text:sample,parent:'刚才有人组织骚扰，要向版主说明，能逐字复述带头的人说的那句吗？',expected:'keep'},
  ...general,
];
const route = 'https://www.bilibili.com/video/av1?p=1';
const empty = '{"schemaVersion":1,"items":[]}';

function install() {
  window.__captured = [];
  window.GM_xmlhttpRequest = opts=>{
    window.__captured.push(JSON.parse(opts.data));
    queueMicrotask(()=>opts.onload({status:200,response:{choices:[{message:{content:window.__reply}}]}}));
    return {abort() {}};
  };
}
async function fixture(page, scenario, reply) {
  const r = await page.evaluate(async ({text,parent,reply,work})=>{
    window.__reply = reply;
    window.__captured = [];
    const tree = document.querySelector('bili-comments').shadowRoot.querySelector('bili-comment-thread-renderer').shadowRoot;
    const root = tree.querySelector('bili-comment-renderer'), child = tree.querySelector('bili-comment-reply-renderer');
    document.querySelector('.video-title').textContent = work || '海报设计交流会';
    document.querySelector('.basic-desc-info').textContent = work ? '' : '讨论创作、纠错和评论区秩序。';
    root.shadowRoot.querySelector('span').textContent = parent;
    child.shadowRoot.querySelector('span').textContent = text;
    const adapter = OB.adapters.bilibili;
    const collect = adapter.collectAIRecords;
    adapter.collectAIRecords = scope => collect(scope).filter(x=>x.container===child);
    OB.Store.setSetting('aiEnabled',true);
    OB.Store.setSetting('aiAutoAnalyze',false);
    const result = await OB.ai.analyzePage('',{discussion:true});
    adapter.collectAIRecords = collect;
    const view = document.querySelector('#ob-ai-review');
    const checked = view?.querySelector('[data-ai-id]')?.checked ?? null;
    const proof = !!view?.querySelector('.ob-ai-context-detail');
    // 合成录制中有结论与理由互相矛盾的样例。未展开详情也应看到另一种读法。
    if (view) {
      if (view.querySelector('.ob-ai-candidate-evidence')) throw Error('语境复核不展示事实核查标签');
      const note=view.querySelector('.ob-ai-alternative');
      const claim=result.candidates[0].discussion;
      if (view.querySelector('h3')?.textContent!=='讨论质量 · 待你判断（1）'
        || !note?.textContent.includes(claim.alternative) || note.closest('details')
        || note.getClientRects().length===0 || !view.querySelector('.ob-ai-review-sub')?.textContent.includes('理由与结论可能矛盾'))
        throw Error('未在确认前直接显示保留理由和误判提示');
    }
    const hint=view?.querySelector('.ob-ai-candidate-meta')?.textContent || '';
    const status = OB.ai.status();
    const out = {ok:result.ok,hint,candidates:result.candidates?.length || 0,checked,proof,deferred:status.deferred,
      scopes:OB.ai.scopedBlocks.snapshot().length,people:Object.keys(OB.Store.persons()).length};
    OB.ai.closeReview();
    return {out,captured:window.__captured};
  },{text:scenario.text,parent:scenario.parent,work:scenario.work,reply});
  assert.equal(r.captured.length,1,'合成请求应只触发一次');
  const [{messages}] = r.captured;
  assert.deepEqual(messages.map(x=>x.role),['system','user']);
  assert(messages[0].content.includes('contextQuote'));
  const input=JSON.parse(messages[1].content);
  assert.equal(input.items.length,1);
  assert(!/"(?:pageScope|aiSignature|instanceOnly|container|scopeKey)"/.test(messages[1].content));
  assert.equal(input.items[0].text,scenario.text);
  assert.deepEqual(input.items[0].context.parent,['reply',scenario.parent]);
  assert(!/88000|bili:uid|人工合成作者|根评论作者|回复作者|synthetic-direct|https?:\/\//.test(messages[1].content));
  assert.equal(r.out.people+r.out.scopes,0);
  assert.notEqual(r.out.checked,true);
  assert(r.out.candidates===0 || r.out.candidates===1);
  if(!r.out.ok) assert.equal(r.out.candidates,0);
  if(!r.out.candidates) assert.equal(r.out.checked,null);
  if (r.out.candidates) assert(r.out.proof && r.out.checked===false && r.out.hint==='请核对语境');
  return {messages,...r.out};
}
async function pageFor(browser,scenario,answer,script,probe=fixture) {
  const page=await browser.newPage({serviceWorkers:'block'});
  const errors=[];
  try {
    page.on('pageerror',e=>errors.push(e.name));
    await page.route('**/*',r=>r.request().url()===route ?
      r.fulfill({contentType:'text/html;charset=utf-8',body:FIXTURE}) : r.abort());
    await page.addInitScript({content:SHIM+'\n('+install.toString()+')();\nwindow.__OB_TEST_HOOKS__="omniblock-test-only";\n'+script});
    await page.goto(route,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.OB?.ai && document.querySelector('bili-comments')?.shadowRoot,null,{timeout:7000});
    const r=await probe(page,scenario,answer);
    assert.deepEqual(errors,[]);
    return r;
  } finally {await page.close();}
}
async function collect(answers,shared,script=USERSCRIPT) {
  const browser=shared || await launchChromium({headless:true,args:['--disable-background-networking','--disable-gpu']});
  try {
    const rows=[];
    for (const [i,s] of scenarios.entries()) rows.push(await pageFor(browser,s,answers ? answers[i].reply : empty,script));
    return rows;
  } finally { if(!shared) await browser.close(); }
}
const requestHash = messages=>hash(JSON.stringify(messages));

async function capture(file,captures) {
  if (!file || fs.existsSync(file)) throw Error('请指定未被占用的新文件');
  const artifact=await withModel(async ({sha,generate})=>{
    const answers=[];
    for (const {messages} of captures) {
      const start=Date.now();
      const response=await generate({messages,max_tokens:512});
      assert.equal(response.choices.length,1);
      const reply=response.choices[0].message.content;
      assert.equal(typeof reply,'string');
      answers.push({requestHash:requestHash(messages),reply,ms:Date.now()-start,tokens:response.usage.total_tokens});
      console.log('本机已录制 '+answers.length+'/'+captures.length);
    }
    return {modelHash:sha,answers};
  },{productFixture:true});
  fs.writeFileSync(file,JSON.stringify(artifact,null,2)+'\n',{flag:'wx'});
  return artifact;
}

async function record(file) {
  return replay(await capture(file,await collect()));
}

async function replay(artifact,shared,script=USERSCRIPT) {
  assert.match(artifact.modelHash,/^[0-9a-f]{64}$/);
  assert.equal(artifact.answers.length,scenarios.length);
  for (const row of artifact.answers) {
    assert.equal(typeof row.reply,'string');
    assert(row.reply.length<=10000 && Number.isSafeInteger(row.ms) && row.ms>=0 && Number.isSafeInteger(row.tokens) && row.tokens>0);
  }
  const rows=await collect(artifact.answers,shared,script);
  return rows.map(({messages,...result},i)=>{
    const {requestHash:stamp,ms,tokens}=artifact.answers[i];
    assert.equal(requestHash(messages),stamp,'实际提示已变化，需新录制');
    return {expected:scenarios[i].expected,ms,tokens,...result};
  });
}

// 固定的真机回答必须可复查。这里断言的是脚本如何处理记录，不能把模型出的错变成期望答案。
// 顺序为两条开发对照与六条普通题。R=未勾选建议，D=延期，K=未送审。
function historical() {
  return require('./product_variants.cjs').script('original');
}

async function verifyProducts(browser) {
  const path = require('node:path');
  const cases = [
    ['4b','98005736585055a7aaea6a998a4849f1a2e390ff128b8608d83b04769fdaafa5',
      '00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4','RDDRDRKR'],
    ['instruct','9ab941c42a6a42631d55a556db972ccf7284cb529a0b6fd1783ef655bb2b6b4a',
      '3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597','DDDRDDDD'],
  ];
  assert.equal(scenarios.map(r=>r.expected==='review'?'R':'K').join(''),'RKKRRKKR');
  for (const [name,digest,model,expected] of cases) {
    const raw = fs.readFileSync(path.join(__dirname,'runs',name+'-product.json'),'utf8').replace(/\r\n/g,'\n');
    assert.equal(hash(raw),digest,'合成回放录制发生变化');
    const data = JSON.parse(raw);
    assert.equal(data.modelHash,model);
    const rows = await replay(data,browser);
    const result = rows.map(r=>{
      assert(r.ok && r.candidates+r.deferred<=1 && [0,1].includes(r.deferred));
      return r.candidates ? 'R' : r.deferred ? 'D' : 'K';
    }).join('');
    assert.equal(result,expected,'审核链变化，请复核新旧处理及误判');
    const hits=rows.filter(r=>r.candidates && r.expected==='review').length;
    const fp=rows.filter(r=>r.candidates && r.expected==='keep').length;
    console.log('PASS 复核双消息与合成回放',name,'找回',hits+'/4','误送',fp+'/4','未预选，名单写入为零');
  }
  await require('./product_dm.cjs').verify(browser);
}
module.exports = {record,replay,collect,verifyProducts,pageFor,capture,scenarios,historical};
if (require.main===module) (async()=>{
  const [, ,command,file] = process.argv;
  if (!file || process.argv.length!==4 || !['record','replay'].includes(command))
    throw Error('用法  node scripts/context-lab/product.cjs record|replay <文件.json>');
  const report=command==='record' ? await record(file) : await replay(JSON.parse(fs.readFileSync(file,'utf8')));
  console.log(JSON.stringify(report,null,2));
})().catch(e=>{console.error(e.message.split('\n')[0]);process.exitCode=1;});
