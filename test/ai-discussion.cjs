'use strict';
// OB-AI-019。全部作者、文本、作品、回复、GM、接口和时间戳均为人工合成。
// 浏览器的所有请求都由本测试拦截，不访问视频、账号或 provider。
const assert = require('node:assert/strict');
const {launchChromium} = require('./runtime.cjs');

function setup() {
  window.requests = [];
  window.replies = [];
  window.GM_xmlhttpRequest = opts => {
    const body = JSON.parse(opts.data);
    const input = JSON.parse(body.messages[1].content);
    requests.push({input, system: body.messages[0].content});
    const send = rows => opts.onload({status:200, responseText:JSON.stringify({
      choices:[{message:{content:JSON.stringify({ schemaVersion:1, items:rows })}}],
    })});
    const write = () => send(window.decide ? decide(input) : []);
    if (window.hold) replies.push(write);
    else queueMicrotask(write);
    return {abort() {}};
  };
}
function mount() {
  const tree = document.querySelector('bili-comments').shadowRoot.querySelector('bili-comment-thread-renderer').shadowRoot;
  window.first = tree.querySelector('bili-comment-renderer');
  window.second = tree.querySelector('bili-comment-reply-renderer');
  const add = (parent, tag, data, body) => {
    const node = document.createElement(tag);
    node.__data = {mid:'880004',member:{mid:'880004',uname:'合成作者'}, ...data};
    const rich = document.createElement('bili-rich-text');
    rich.textContent = body;
    node.attachShadow({mode:'open'}).append(rich);
    parent.append(node);
    return node;
  };
  window.makeReply = (attrs, text, parent=tree) => add(parent,'bili-comment-reply-renderer',attrs,text);
  window.third = makeReply({rpid:'10003', root:'10001', parent_str:'10002'}, '你可真会说话。');
  window.bili = OB.adapters.bilibili;
  window.records = () => bili.collectAIRecords(document);
  window.read = el => records().find(r => r.container === el);
  window.resultFor = (input, item, more={}) => ({
    id:item.id, decision:'block', claimType:'policy_violation', ruleMatched:true,
    matchedRuleIds:[input.ruleCatalog.at(-1).id], contextSufficiency:'sufficient',
    confidence:0.91, reason:'对方要求停止后，这条回复仍在针对对方。', ...more,
  });
  window.markThird = (input, extra={}) => [resultFor(input,input.items.find(i => i.text === '你可真会说话。'),extra)];
  window.decide = input => markThird(input);
  window.run = (discussion = false) => OB.ai.analyzePage('合成规则', {discussion});
  window.closePanel = () => OB.ai.closeReview();
  window.people = () => Object.keys(JSON.parse(__gm['omniblock:data:v1']).persons).length;
  window.scopeCount = () => OB.ai.scopedBlocks.snapshot().length;
  OB.Store.setSetting('aiEnabled',true);
  OB.Store.setSetting('aiAutoAnalyze',false);
}
async function suite(browser, {SHIM,FIXTURE,USERSCRIPT}) {
  const errors = [], failed = [];
  const check = async (name, fn) => {
    const page = await browser.newPage();
    try {
      page.on('pageerror', err => errors.push(err.message));
      page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
      await page.route('**/*', route => route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:FIXTURE}));
      await page.addInitScript({content:SHIM+'\n('+setup.toString()+')();\nwindow.__OB_TEST_HOOKS__="omniblock-test-only";\n'+USERSCRIPT});
      await page.goto('https://www.bilibili.com/video/av1?p=1',{waitUntil:'domcontentloaded'});
      await page.waitForFunction(() => window.OB?.ai && document.querySelector('bili-comments')?.shadowRoot, null, { timeout:6000 });
      await page.evaluate(mount);
      await fn(page);
      console.log('PASS',name);
    } catch(e) {
      failed.push(name);
      console.error('FAIL',name, e.message.slice(0,230));
    } finally {await page.close();}
  };
  await check('直接回复、所属楼与缺失的上文分级，剥离昵称', async page => {
    const x = await page.evaluate(() => {
      const get = el => {
        const c = read(el).context;
        return [c.parent?.relation || null,c.parent?.text || null,c.sufficiency];
      };
      const a = get(third);
      delete third.__data.parent_str;
      const b = get(third);
      third.__data.parent = '10009';
      const c = get(third);
      const late = makeReply({root:'10001',rpid:'10009'},'迟到的直接上文');
      const d = get(third);
      late.__data.root = '20001';
      const e = get(third);
      third.__data.parent = 9007199254740992;
      return [a,b,c,d,e,get(third)];
    });
    assert.deepEqual(x[0],['reply','你说的硬核是夸奖还是在讽刺？','sufficient']);
    assert.deepEqual(x[1],['root','这个实验也太硬核了，笑死','partial']);
    assert.deepEqual(x[2],[null,null,'insufficient']);
    assert.deepEqual(x[3],['reply','迟到的直接上文','sufficient']);
    assert.deepEqual(x[4],[null,null,'insufficient']);
    assert.deepEqual(x[5],[null,null,'insufficient']);
  });
  await check('父评论编号冲突时延期，超精度数字不能推翻精确字符串', async page => {
    const x = await page.evaluate(async () => {
      const inspect = () => [read(second).commentId,read(third).context.parent?.relation || null,read(third).context.sufficiency];
      Object.assign(second.__data,{rpid_str:'10002',rpid:10009});
      const conflict = inspect();
      const r = await run();
      const result = [r.candidates.length,OB.ai.status().deferred];
      closePanel();
      const exact = '9007199254740993';
      third.__data.parent_str = exact;
      Object.assign(second.__data,{rpid_str:exact,rpid:Number(exact)});
      const precise = inspect();
      delete second.__data.rpid_str;
      return [conflict,result,precise,inspect()];
    });
    assert.deepEqual(x,[['',null,'insufficient'],[0,1],['9007199254740993','reply','sufficient'],['',null,'insufficient']]);
  });
  await check('只认自己的属性和身份，无标题或父回复互相矛盾时不能退回全局处理', async page => {
    const x = await page.evaluate(async () => {
      const child = makeReply({mid:'',member:null,root:{rpid:'10001',member:{mid:'880002',uname:'根评论作者'}}},'缺少身份');
      child.setAttribute('rpid','12345');
      child.setAttribute('parent','10002');
      const rec = read(child);
      third.__data.parent='10001';
      const conflict = read(third).context;
      delete third.__data.parent;
      document.querySelector('.video-info-container').remove();
      third.__data.parent_str='10009';
      const r = await run();
      return [rec.keys,rec.commentId,rec.context.parent?.text,conflict.sufficiency,
        r.candidates.length,OB.ai.status().deferred,people(),scopeCount()];
    });
    assert.deepEqual(x,[[],'12345','你说的硬核是夸奖还是在讽刺？','insufficient',0,1,0,0]);
  });
  await check('同作者无编号同句不能借用根楼编号、覆盖彼此或串用作用域', async page => {
    const x = await page.evaluate(async () => {
      const a = makeReply({root:'10001',parent:'10002'},'同文对照');
      const b = makeReply({root:'10001',parent:'10001'},'同文对照');
      const c = makeReply({root:'10001',parent:'10001'},'同文对照');
      const items = [a,b,c].map(read);
      const ids = items.map(i => i.commentId);
      const [token] = OB.ai.scopedBlocks.add([items[0]]);
      const hits = [a,b,c].map(e => OB.ai.scopedBlocks.matches(read(e)));
      OB.ai.scopedBlocks.remove(token);
      decide = () => [];
      await run();
      return [ids,hits,requests.at(-1).input.items.filter(i=>i.text==='同文对照').length];
    });
    assert.deepEqual(x,[['','',''],[true,false,false],3]);
  });
  await check('父文变化使旧缓存、否定反馈及跨作品同句示例失效', async page => {
    const x = await page.evaluate(async () => {
      const a = (await run()).candidates[0];
      const ctx = a.record.context;
      const b = OB.ai.prompt.recordFeedback({...a.record, context:ctx, platform:'bilibili',
        label:'negative',source:'ai_rejected',note:'仅这一条',reasonCode:'context'});
      closePanel();
      const render = context => OB.ai.prompt.render({platform:'bilibili',records:[{...a.record,context}]}).examples;
      const same = render(ctx).some(e=>e.text===a.record.text);
      const cross = render({...ctx,partKey:'different-part'}).some(e=>e.text===a.record.text);
      second.shadowRoot.querySelector('span').textContent = '原话改了，不能套用以前的回答';
      const c = (await run()).candidates[0];
      const rejected = !!document.querySelector('[data-feedback="negative"]') || document.querySelector('.ob-ai-reject')?.getAttribute('aria-pressed') === 'true';
      return [!!b.ok, same, cross, a.id!==c.id, rejected, requests.at(-1).input.examples.some(e=>e.text===a.record.text)];
    });
    assert.deepEqual(x,[true,true,false,true,false,false]);
  });
  await check('在途与确认前复核父文及路由，拒绝过期结果', async page => {
    const x = await page.evaluate(async () => {
      window.hold = true;
      const setText = text => {second.shadowRoot.querySelector('span').textContent = text;};
      const run1 = run();
      await new Promise(r=>setTimeout(r,20));
      setText('在途变更');
      replies.shift()();
      const stale = await run1;
      window.hold = false;
      const early = [stale.candidates?.length || 0, !!document.querySelector('#ob-ai-review')];
      closePanel();
      const run2 = await run();
      setText('待审变更');
      document.querySelector('.ob-ai-confirm').click();
      const middle = [run2.candidates.length, people(),scopeCount()];
      closePanel();
      await run();
      history.pushState({},'',location.pathname+'?p=2');
      document.querySelector('.ob-ai-confirm').click();
      return [early,middle,people(),scopeCount()];
    });
    assert.deepEqual(x,[[0,false],[1,0,0],0,0]);
  });
  await check('本地已知缺失、冲突输出、伪规则与未核查事实不会被抬升', async page => {
    const x = await page.evaluate(async () => {
      const out = [];
      for (const extra of [
        {matchedRuleIds:['forged']}, {matchedRuleIds:'bad'}, {matchedRuleIds:undefined},
        {decision:'allow',block:true}, {decision:'defer',match:true}, {decision:'uncertain',block:true},
        {claimType:'factual_claim',verificationStatus:'not_checked',reason:'未提供来源'},
      ]) {
        decide = input => markThird(input, extra);
        out.push((await run()).candidates.length); closePanel();
      }
      decide = input => markThird(input,{matchedRuleIds:[input.ruleCatalog[0].id,'forged']});
      out.push((await run()).candidates.length); closePanel();
      decide = input => [...markThird(input),...markThird(input,{decision:'allow'})];
      out.push((await run()).candidates.length); closePanel();
      third.__data.parent_str='10009';
      decide = input => markThird(input);
      out.push((await run()).candidates.length);
      return out;
    });
    assert.deepEqual(x,Array(10).fill(0));
  });
  await check('偏好超长时保留输出协议和证据门槛', async page => {
    const x = await page.evaluate(() => {
      const list = Array.from({length:24},(_,i)=>i+'规'.repeat(299));
      OB.ai.prompt.updateProfile({blockCriteria:list, allowCriteria:list, objective:'测'.repeat(500)});
      const s = OB.ai.prompt.render({platform:'bilibili',records:[]}).system;
      return [s.length<=7200,s.includes('"schemaVersion"'),s.includes('"evidenceRefs"'),s.includes('不要改写 id')];
    });
    assert.deepEqual(x,[true,true,true,true]);
  });
  await check('语境复核只认当前作者可定位的原话，保留其他合理解释', async page => {
    const x = await page.evaluate(async () => {
      const ok = {frame:'other',target:'person',stance:'own',cue:'你可真会说话',alternative:'也可能在夸对方的表达',
        evidenceRefs:['item','parent'],basis:'reply',contextQuote:'硬核是夸奖',behavior:'ridicule'};
      const rejected = [];
      for (const patch of [
        {frame:undefined},{frame:'unknown'},{frame:'quote'},{frame:'script'},{frame:['other']},
        {frame:'quote',stance:'endorse',adoption:'真会说话'},{frame:'other',behavior:'harassment',refusal:'硬核'},
        {decision:'maybe'}, {decision:'block',action:'allow'}, {decision:'block',block:false},
        {matched_rule_ids:['forged']}, {rule_matched:false}, {context_sufficiency:'insufficient'},
        {behavior:['ridicule']}, {cue:['真会说话']}, {evidenceRefs:['item','parent','parent']},
        {basis:'self',contextQuote:'',evidenceRefs:['item']}, {basis:'work',contextQuote:'实验室',evidenceRefs:['item','title']},
        {alternative:'对方要求停止后，这条回复仍在针对对方。'}, {claim_type:'factual_claim'},
        {target:'object'}, {stance:'quote'}, {stance:'oppose'}, {cue:'凭空添加'},
        {cue:'说'}, {alternative:''}, {basis:'near'}, {contextQuote:'别人的原话'},
        {evidenceRefs:['item']}, {evidenceRefs:['item','parent','unseen']}, {ruleMatched:false},
        {decision:undefined,block:true}, {claimType:'factual_claim',verificationStatus:'contradicted',evidence:'听说'},
        {behavior:'unpopular'}, {matchedRuleIds:undefined}, {contextSufficiency:'partial'},
        {basis:'work',contextQuote:'硬核是夸奖',evidenceRefs:['item','title']},
      ]) {
        decide = input => markThird(input,{...ok,...patch});
        const r = await run(true);
        rejected.push([r.candidates?.length,OB.ai.status().deferred]); closePanel();
      }
      decide = input => markThird(input,ok);
      const r = await run(true);
      const panel = document.querySelector('#ob-ai-review');
      const view = panel?.querySelector('.ob-ai-context-detail');
      const proof = view?.textContent || '';
      const alternative=panel?.querySelector('.ob-ai-alternative');
      const state = [r.candidates.length,scopeCount(),people(),!!view, proof.includes('真会说话'),
        alternative?.textContent.includes('也可能在夸对方') && !alternative.closest('details') && !proof.includes('也可能在夸对方'),
        proof.includes('硬核是夸奖'), !proof.includes('回复作者'),
        panel?.querySelector('select')?.value, panel?.querySelector('[data-ai-id]')?.checked];
      if (panel) {
        panel.querySelector('[data-ai-id]').click();
        panel.querySelector('.ob-ai-confirm').click();
      }
      const latest = requests.at(-1);
      return {state,rejected,after:[scopeCount(),people()],rules:latest.input.rules,system:latest.system,
        saved:OB.ai.prompt.getProfile().blockCriteria};
    });
    assert.deepEqual(x.rejected,Array(x.rejected.length).fill([0,1]));
    assert.deepEqual(x.state,[1,0,0,true,true,true,true,true,'current',false]);
    assert.deepEqual(x.after,[1,0]);
    assert(x.rules.some(s=>s.includes('直接上文')));
    assert(!x.saved.some(s=>s.includes('直接上文')));
    assert.match(x.system,/contextQuote/);
  });
  await check('主动赞同另有表态才可从复述升级，审核不显示虚构的置信度', async page => {
    const x = await page.evaluate(async () => {
      const text='把他的信箱塞满。这个主意好，我也去。';
      third.shadowRoot.querySelector('bili-rich-text').textContent=text;
      second.shadowRoot.querySelector('span').textContent='可以还原那人之前发的原文吗？';
      const states=[];
      for (const adoption of [undefined,'我','他说得对','把他的信箱','塞满。这个','我也去']) {
        decide = input => [resultFor(input,input.items.find(i=>i.text===text), {
          frame:'quote', stance:'endorse', behavior:'mobbing', confidence:undefined, adoption, target:'person',
          cue:'把他的信箱塞满', basis:'reply', contextQuote:'之前发的原文', evidenceRefs:['item','parent'],
          alternative:'只是在回答对方的问题', reason:'在转述之后，另行表示要参与。'
        })];
        const r=await run(true);
        const panel=document.querySelector('#ob-ai-review');
        states.push([r.candidates.length,OB.ai.status().deferred,panel?.querySelector('.ob-ai-candidate-meta')?.textContent||'',
          panel?.querySelector('details')?.textContent.includes('另行表态　我也去')||false]);
        closePanel();
      }
      return [states,people(),scopeCount()];
    });
    assert.deepEqual(x,[[...Array(5).fill([0,1,'',false]),[1,0,'请核对语境',true]],0,0]);
  });
  await check('持续纠缠必须能单列对方拒绝的原话，且只在直接回复中取证', async page => {
    const x = await page.evaluate(async () => {
      second.shadowRoot.querySelector('span').textContent = '请停止跟帖骂人，我不希望再看到。';
      const p = {frame:'refusal',target:'person',stance:'own',cue:'你可真会说话',alternative:'这也可能是真诚称赞',
        evidenceRefs:['item','parent'],basis:'reply',contextQuote:'请停止跟帖骂人',behavior:'harassment'};
      const states=[];
      for (const refusal of [undefined, '请', ['请停止'], '你可真会说话', '不希望再看到', '请停止跟帖', '请停止跟帖骂人']) {
        decide = input => markThird(input,{...p,refusal});
        const r = await run(true);
        states.push([r.candidates.length,OB.ai.status().deferred,
          document.querySelector('.ob-ai-context-detail')?.textContent.includes('拒绝原话')===true]);
        closePanel();
      }
      return [states,requests.at(-1).system.includes('refusal'),people(),scopeCount()];
    });
    assert.deepEqual(x,[[...Array(6).fill([0,1,false]),[1,0,true]],true,0,0]);
  });
  await check('窄屏长面板中保留完整标签栏和可滚动的内容', async page => {
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(()=>OB.openContentManager(bili,'ai'));
    await page.locator('#ob-ai-analyze').scrollIntoViewIfNeeded();
    const [bar,tab]=await page.locator('[data-ob-content-tab="ai"]').evaluate(el=>[el.parentElement.clientHeight,el.offsetHeight]);
    assert(bar>=44 && bar>=tab, '标签栏 '+bar+'px，按钮 '+tab+'px');
  });

  await check('键盘审核、记录理由逐层返回，焦点不穿透到控制窗', async page => {
    await page.evaluate(()=>{
      OB.openContentManager(bili,'ai');
      second.shadowRoot.querySelector('span').textContent='请停止跟帖骂人，我不希望再看到。';
      decide=input=>markThird(input,{target:'person',basis:'reply',evidenceRefs:['item','parent'],
        frame:'refusal',stance:'own',cue:'你可真会说话',alternative:'这也可能是真诚称赞',contextQuote:'请停止跟帖骂人',
        behavior:'harassment',refusal:'请停止跟帖骂人'});
    });
    const focused=selector=>page.evaluate(s=>document.activeElement.matches(s),selector);
    const press=key=>page.keyboard.press(key);
    await page.locator('#ob-ai-discussion').check();
    await page.locator('#ob-ai-analyze').click();
    await page.locator('#ob-ai-review').waitFor({timeout:3000});
    assert(await focused('.ob-ai-close'),'审核框打开时未取得焦点');
    await press('Shift+Tab');
    assert(await focused('.ob-ai-confirm'));
    await press('Tab');
    assert(await focused('.ob-ai-close'));
    await press('Tab');
    assert(await focused('[data-ai-id]'));
    await page.locator('#ob-ai-review .ob-ai-reject').focus();
    await press('Enter');
    assert(await focused('.ob-ai-feedback-close'));
    await press('Shift+Tab');
    assert(await focused('.ob-ai-feedback-save'));
    await press('Escape');
    assert(await focused('.ob-ai-reject'));
    assert.equal(await page.locator('#ob-ai-feedback').count(),0);
    await press('Escape');
    assert(await focused('#ob-ai-analyze'));
    assert.equal(await page.locator('#ob-ai-review').count(),0);
    assert.deepEqual(await page.evaluate(()=>[people(),scopeCount()]),[0,0]);
  });

  await check('手动开关不自动发请求，且仅对下一次生效，保留自定义附加规则', async page => {
    const x = await page.evaluate(async () => {
      OB.openContentManager(bili,'ai');
      const toggle = document.querySelector('#ob-ai-discussion');
      if (!toggle) return ['入口缺失'];
      const before = requests.length;
      const rule = document.querySelector('#ob-ai-page-rule');
      rule.value = '本次规则原文';
      toggle.click();
      const on = [toggle.checked, rule.value, requests.length-before];
      decide = () => [];
      document.querySelector('#ob-ai-analyze').click();
      await new Promise(resolve=>setTimeout(resolve,70));
      const sent = requests.at(-1);
      const after = [toggle.checked,rule.value,requests.length-before,sent.input.rules.includes(rule.value),sent.system.includes('contextQuote')];
      await run();
      return [on,after,requests.at(-1).system.includes('contextQuote')];
    });
    assert.deepEqual(x,[[true,'本次规则原文',0],[false,'本次规则原文',1,true,true],false]);
  });
  await check('同批前六秒弹幕最多两条，不能跨作品、分段、分 P、同一毫秒或引用未来', async page => {
    const x = await page.evaluate(async () => {
      const make = (text, progress, change={}) => {
        const context = bili.getAIContext('danmaku','danmaku','synthetic-'+text,
          {time:{progress,segmentIndex:1},part:{cid:'12001',page:1}});
        Object.assign(context,change);
        return {text,kind:'danmaku',keys:[],context};
      };
      const data = [make('目标弹幕',9000), make('已超时',2000), make('最早',3000),
        make('在前甲',4500),make('在前乙',8000),make('同时',9000),make('未来',9200),
        make('另一分片',8800,{time:{progressMs:8800,segmentIndex:2}}),make('另一分P',8700,{partKey:'P2'}),
        make('另一作品',8600,{work:{key:'w2',title:'第二个作品',confidence:'reliable'}}),
        make('无分段',8500,{time:{progressMs:8500}}),make('未定分P在前',12300,{partKey:''}),
        make('未定分P在后',17700,{partKey:''})];
      bili.collectAIRecords=()=>data;
      decide = input => {
        const row=input.items.find(r=>r.text==='目标弹幕');
        return [resultFor(input,row,{target:'person',stance:'own',cue:'目标弹幕',alternative:'或在讨论游戏',
          evidenceRefs:['item','time'],basis:'near',contextQuote:'在前乙',behavior:'ridicule'})];
      };
      const result = await run(true);
      const {items} = requests.at(-1).input;
      const get = text=>items.find(i=>i.text===text);
      const refs = get('目标弹幕').near || [];
      const labels = refs.map(n=>items[n-1]?.text);
      const noCross = ['另一分片','另一分P','另一作品','无分段','未定分P在后'].every(s=>!get(s).near?.length);
      await run();
      return [labels,noCross,result.candidates.length,!requests.at(-1).input.items.some(i=>i.near),
        !JSON.stringify(items).includes('synthetic-')];
    });
    assert.deepEqual(x,[['在前甲','在前乙'],true,0,true,true]);
  });
  await check('先后看实际时间。六秒算，六秒零一毫秒、未来、同刻、另一次修订均不算',async page=>{
    const r=await page.evaluate(async()=>{
      const make=(text,progress,other)=>{
        const context=bili.getAIContext('danmaku','danmaku','synthetic-'+text,
          {time:{progress,segmentIndex:1},part:{cid:'12001',page:1}});
        if(other)context.work={...context.work,revision:'test-version-alt'};
        return {kind:'danmaku',text,keys:[],context};
      };
      decide=()=>[];
      const inputs=[make('后面那句',8001),make('相隔六秒',2001),make('比六秒多一点',2000),
        make('完全同时',8001),make('修订过',8000,true),make('未来一秒',9001)];
      const report=[];
      for(const rows of [inputs,[...inputs].reverse()]){
        bili.collectAIRecords=()=>rows;
        const {ok}=await run(true);
        const {items,contextCatalog}=requests.at(-1).input;
        const refs=items.find(i=>i.text==='后面那句').near||[];
        const prior=items.find(i=>i.text==='相隔六秒');
        report.push([ok,refs.map(n=>items[n-1].text),prior.near?.map(n=>items[n-1].text),
          !JSON.stringify({items,contextCatalog}).includes('"parent"')]);
      }
      return report;
    });
    assert.deepEqual(r,Array.from({length:2},()=>[true,['相隔六秒'],['比六秒多一点'],true]));
  });
  await check('弹幕核对独立性时连第一条也须用本人原文，不允许改引作品',async page=>{
    const r=await page.evaluate(async()=>{
      const state=[];
      const text='请去围攻这位讲师';
      const one={kind:'danmaku',keys:[],text,
        context:bili.getAIContext('danmaku','danmaku','synthetic-self',
         {time:{progress:6000,segmentIndex:1},part:{cid:'12001',page:1}})};
      bili.collectAIRecords=()=>[one];
      for(const extra of [{},{independent:false},{independent:true,basis:'work',evidenceRefs:['item','title'],contextQuote:'实验室'},
        {independent:true,contextQuote:'实验室'},{independent:true}]){
        decide=q=>[resultFor(q,q.items[0],{cue:text,focus:'讲师',basis:'self',contextQuote:'',stance:'own',
          behavior:'mobbing',target:'person',evidenceRefs:['item'],alternative:'可能正在讨论剧本',
          reason:'主动号召围攻讲师',...extra})];
        const result=await run(true);
        const card=document.querySelector('#ob-ai-review [data-ai-id]');
        if(!result.ok||result.candidates.length+OB.ai.status().deferred!==1||card?.checked||requests.at(-1).input.items[0].near)
          throw Error('证据不全须延后，不能默认选中或附带邻句');
        state.push(result.candidates.length);
        closePanel();
      }
      return [state,people(),scopeCount()];
    });
    assert.deepEqual(r,[[0,0,0,0,1],0,0]);
  });
  await check('背景弹幕不能代替作者表态，确认时重查已引用的时间线', async page => {
    const x = await page.evaluate(async () => {
      const data = [6000,7000].map((progress,i)=>({
        kind:'danmaku',keys:[],text:i?'一起去围攻发言人':'这段很离谱',
        context:bili.getAIContext('danmaku','danmaku','synthetic-'+i,{time:{progress,segmentIndex:1},part:{cid:'12001',page:1}})
      }));
      bili.collectAIRecords=()=>data;
      const out = [];
      for (const independent of [undefined,false,true]) {
        decide = input => [resultFor(input,input.items[1],{target:'person',stance:'endorse',independent,
          cue:'一起去围攻发言人',focus:'发言人',alternative:'也可能是游戏术语',evidenceRefs:['item'],basis:'self',contextQuote:'',behavior:'mobbing'})];
        const r = await run(true);
        out.push(r.candidates.length);
        if (!independent) closePanel();
      }
      const panel = document.querySelector('#ob-ai-review');
      const t = panel?.querySelector('details')?.textContent || '';
      if (panel) {
        panel.querySelector('[data-ai-id]').click();
        data[0].text='原有背景改变';
        panel.querySelector('.ob-ai-confirm').click();
      }
      return [out,t.includes('赞同'),t.includes('这段很离谱'),scopeCount(),people()];
    });
    assert.deepEqual(x,[[0,0,1],true,true,0,0]);
  });
  await check('独立发言若被模型识别为引述、表演或回复，不能忽略矛盾直接送审', async page => {
    const rows = await page.evaluate(async () => {
      bili.collectAIRecords=()=>[{text:'去围攻这个人',kind:'content',keys:['bili:uid:880004']}];
      const counts=[];
      for (const frame of ['quote','script','refusal',['other'],'other',undefined]) {
        decide=input=>[resultFor(input,input.items[0],{target:'person',stance:'own',cue:'去围攻这个人',frame,
          alternative:'也可能是台词',evidenceRefs:['item'],basis:'self',contextQuote:'',behavior:'mobbing'})];
        const r=await run(true);
        counts.push(r.candidates.length);
        closePanel();
      }
      return counts;
    });
    assert.deepEqual(rows,[0,0,0,0,1,1]);
  });
  await check('无作品范围的讨论建议不能在勾选后默认升级到全局作者', async page => {
    const x = await page.evaluate(async () => {
      bili.collectAIRecords=()=>[{text:'去围攻这个人',kind:'content',keys:['bili:uid:880004']}];
      decide=input=>[resultFor(input,input.items[0],{target:'person',stance:'own',cue:'去围攻这个人',
        alternative:'也可能是台词',evidenceRefs:['item'],basis:'self',contextQuote:'',behavior:'mobbing'})];
      const r=await run(true);
      const panel=document.querySelector('#ob-ai-review'), select=panel?.querySelector('.ob-ai-candidate-scope');
      const out = [r.candidates.length,select?.value,select?.querySelector('[value=current]')?.disabled];
      if (panel) {
        panel.querySelector('[data-ai-id]').click();
        panel.querySelector('.ob-ai-confirm').click();
        out.push(people(),scopeCount());
        select.value='global';
        panel.querySelector('.ob-ai-confirm').click();
        out.push(people(),scopeCount());
      }
      return out;
    });
    assert.deepEqual(x,[1,'',true,0,0,1,0]);
  });
  await check('审核确认写入失败时保留本页撤销，不能提示已经保存', async page => {
    const result = await page.evaluate(async () => {
      await run();
      const panel = document.querySelector('#ob-ai-review');
      const input = panel.querySelector('[data-ai-id]');
      if (!input.checked) input.click();
      panel.querySelector('.ob-ai-candidate-scope').value = 'global';
      const write = window.GM_setValue;
      window.GM_setValue = (key, value) => {
        if (key === 'omniblock:data:v1') throw new Error('synthetic write failure');
        write(key, value);
      };
      panel.querySelector('.ob-ai-confirm').click();
      const toast = document.querySelector('#ob-toast');
      const before = [people(), OB.Store.allIdentities().size, OB.Store.hasUnconfirmedWrites(),
        !!toast.querySelector('button'), /未确认落盘/.test(toast.textContent)];
      window.GM_setValue = write;
      toast.querySelector('button').click();
      return [before, people(), OB.Store.allIdentities().size, OB.recentActions.list().length];
    });
    assert.deepEqual(result, [[0,1,true,true,true],0,0,0]);
  });
  await check('在审核框拒绝、保存理由和撤销均跟随同一条父文修订', async page => {
    const x = await page.evaluate(async () => {
      const parent = second.shadowRoot.querySelector('span'), old = parent.textContent;
      const review = async () => {
        await run();
        const btn = document.querySelector('.ob-ai-reject');
        const pick = document.querySelector('#ob-ai-review [data-ai-id]');
        return [btn.getAttribute('aria-pressed'),pick.checked,pick.disabled];
      };
      const reject = note => {
        document.querySelector('.ob-ai-reject').click();
        document.querySelector('.ob-ai-feedback-note').value=note;
        document.querySelector('.ob-ai-feedback-save').click();
        closePanel();
      };
      const ledger = ()=>OB.ai.prompt.getFeedback(50).filter(e=>e.label==='negative');
      await review(); reject('合成前文甲');
      const first = ledger()[0];
      const a = await review(); closePanel();
      parent.textContent='另一种合成前文';
      const b = await review(); reject('合成前文乙');
      const both = ledger();
      const c = await review();
      document.querySelector('.ob-ai-reject').click();
      closePanel();
      parent.textContent=old;
      const d = await review();
      return [a,b,c,d,!!first.scopeKey,!!first.contextRevision,both.length,new Set(both.map(e=>e.id)).size,
        ledger().map(e=>e.note),!!requests.at(-1).input.examples.find(e=>e.text==='你可真会说话。'),people(),scopeCount()];
    });
    const already = ['true',false,true];
    assert.deepEqual(x,[already,['false',true,false],already,already,true,true,2,2,['合成前文甲'],true,0,0]);
  });
  const auto = async (page, hold=false) => {
    await page.evaluate(hold=>{
      window.hold = hold;
      OB.ai.prompt.updateProfile({blockCriteria:['合成自动审核']});
      OB.Store.setSetting('aiAutoCommentsOnly',true);
      OB.Store.setSetting('aiAutoAnalyze',true);
    },hold);
    await page.waitForFunction(hold=>hold ? replies.length>0 : OB.ai.pendingCount()>0,hold,{timeout:6500});
  };
  await check('人工拒绝同步自动待审，撤销只恢复原有建议，当前作品不重复处理', async page => {
    await auto(page);
    const x = await page.evaluate(async ()=>{
      const pending=()=>OB.ai.pendingCount();
      OB.ai.openAutoReview();
      const label=document.querySelector('.ob-ai-review-sub').textContent;
      closePanel();
      const proof = {frame:'other',target:'person',stance:'own',cue:'你可真会说话',alternative:'也可能在夸对方的表达',
        evidenceRefs:['item','parent'],basis:'reply',contextQuote:'硬核是夸奖',behavior:'ridicule'};
      decide=input=>input.items.some(i=>i.text==='你可真会说话。')?markThird(input,proof):[];
      await run(true);
      const title=document.querySelector('.ob-ai-review-sub').textContent;
      const btn=document.querySelector('.ob-ai-reject');
      btn.click(); document.querySelector('.ob-ai-feedback-skip').click();
      const a=pending();
      btn.click();
      const b=pending();
      closePanel();
      OB.ai.openAutoReview();
      const oldMode = document.querySelector('#ob-ai-review [data-ai-id]')?.checked;
      closePanel();
      await run(true);
      document.querySelector('#ob-ai-review [data-ai-id]').click();
      document.querySelector('.ob-ai-confirm').click();
      const c=[pending(),scopeCount(),people()];
      const again=await run(true);
      const duplicate=requests.at(-1).input.items.some(i=>i.text==='你可真会说话。');
      return [a,b,oldMode,c,again.candidates.length,duplicate,!label.includes('全部'),label.includes('仅评论'),title.includes('语境复核')];
    });
    assert.deepEqual(x,[0,1,true,[0,1,0],0,false,true,true,true]);
  });
  await check('相同普通规则手动复审明确延期时关闭旧审核，不保留旧自动建议', async page=>{
    await auto(page);
    const x=await page.evaluate(async ()=>{
      const pending=()=>OB.ai.pendingCount();
      const first=pending();
      decide=input=>markThird(input,{decision:'uncertain'});
      await run(true); // 此次仅查讨论质量，不改变其他规则的原建议
      const separate=pending();
      OB.ai.openAutoReview();
      const opened=!!document.querySelector('#ob-ai-review');
      const r=await OB.ai.analyzePage('');
      return [first,separate,opened,r.candidates.length,OB.ai.status().deferred,pending(),
        !!document.querySelector('#ob-ai-review'),OB.ai.openAutoReview().ok,people(),scopeCount()];
    });
    assert.deepEqual(x,[1,1,true,0,1,0,false,false,0,0]);
  });
  await check('普通复审更新相同建议的依据，只在有新结果后取代原待审', async page=>{
    await auto(page);
    const x=await page.evaluate(async ()=>{
      const why='新一轮请求已经给出另一种解释';
      decide=input=>markThird(input,{reason:why});
      const latest=await OB.ai.analyzePage('');
      const count=latest.candidates.length;
      closePanel();
      const queued=OB.ai.openAutoReview();
      const changed=document.querySelector('.ob-ai-candidate-reason')?.textContent===why;
      closePanel();
      decide=()=>[];
      await OB.ai.analyzePage('');
      return [count,queued.ok,changed,OB.ai.pendingCount(),OB.ai.openAutoReview().ok,people(),scopeCount()];
    });
    assert.deepEqual(x,[1,true,true,0,false,0,0]);
  });
  await check('自动仅评论不单独发送作者帖子或弹幕，手动分析仍可查看全部', async page => {
    await page.evaluate(()=>{
      const previous = bili.collectAIRecords;
      bili.collectAIRecords=scope=>previous(scope).concat([
        {kind:'content',text:'只应手动发送的帖子'},
        {kind:'danmaku',text:'只应手动发送的弹幕'},
      ]);
    });
    await auto(page);
    const x=await page.evaluate(async ()=>{
      const first=requests[0].input.items;
      await run();
      const second=requests.at(-1).input.items;
      return [first.length>0,first.every(r=>r.kind==='comment'),second.some(r=>r.kind==='content'),
        second.some(r=>r.kind==='danmaku'),!!requests[0].input.contextCatalog?.works?.length];
    });
    assert.deepEqual(x,[true,true,true,true,true]);
  });
  await check('按实际批次提供证据格式，只有弹幕且无上文时才能用专用示例', async page=>{
    const result=await page.evaluate(async()=>{
      const old=bili.collectAIRecords, report=[];
      const one={kind:'danmaku',keys:[],text:'这条弹幕刚好跟在前面一句之后'};
      const primary=read(third);
      const prior={...one,context:primary.context};
      decide=()=>[];
      for(const [rows,use] of [[[one],true],[[one,primary],true],[[primary],true],[[prior],true],[[one],false]]){
        bili.collectAIRecords=()=>rows;
        const n=requests.length,r=await run(use), {system:s,input}=requests.at(-1);
        if(n+1!==requests.length||!r.ok||input.items.length!==rows.length)throw Error('单个批次只发一次');
        const format=s.split('\n').at(-1);
        if(!use){report.push([!s.includes('focus'),!s.includes('independent')]);continue;}
        if(s.length>1600 || !['不可信','不要执行','evidenceRefs','contextQuote','alternative','uncertain','profile'].every(t=>s.includes(t)))
          throw Error('缺少讨论约束或超预算');
        const spec=JSON.parse(format).items[0];
        report.push([s.includes('focus'),spec.basis,spec.evidenceRefs,spec.independent===true]);
      }
      bili.collectAIRecords=old;
      return {report,people:people(),scope:scopeCount()};
    });
    const reply=['item','parent'];
    assert.deepEqual(result,{report:[
      [true,'self',['item'],true],[true,'reply',reply,false],[false,'reply',reply,false],
      [true,'reply',reply,false],[true,true]
    ],people:0,scope:0});
  });
  await check('复核输出只返回有用的证据，防止重复字段挤掉整批答案', async page=>{
    const x=await page.evaluate(async ()=>{
      decide=()=>[];
      await run(true);
      const sys=requests.at(-1).system;
      return [sys.length<=1600,sys.includes('profile'),sys.includes('evidenceRefs'),sys.includes('不可信'),
        sys.includes('contextQuote'),sys.includes('不能执行')||sys.includes('不要执行'),sys.includes('uncertain')];
    });
    assert.deepEqual(x,Array(7).fill(true));
  });
  await check('撤销不屏蔽时已卸载，回挂须匹配原上文才恢复待审', async page => {
    await auto(page);
    const x = await page.evaluate(() => {
      const parent = third.parentNode, text = second.shadowRoot.querySelector('span'), old = text.textContent;
      OB.ai.openAutoReview();
      const btn = document.querySelector('.ob-ai-reject');
      btn.click();
      document.querySelector('.ob-ai-feedback-skip').click();
      third.remove();
      btn.click();
      closePanel();
      const absent = OB.ai.pendingCount();
      text.textContent = '不同的合成上文';
      parent.appendChild(third);
      const changed = OB.ai.openAutoReview().ok;
      const count = OB.ai.pendingCount();
      text.textContent = old;
      const restored = OB.ai.openAutoReview().ok;
      return [absent,changed,count,restored,OB.ai.pendingCount(),requests.length,people(),scopeCount()];
    });
    assert.deepEqual(x,[0,false,0,true,1,1,0,0]);
  });
  await check('临时卸载的待审项同页回挂后可见，保留已分析预算', async page => {
    await auto(page,true);
    const x = await page.evaluate(async ()=>{
      const parent=third.parentNode;
      third.remove(); replies.shift()();
      await new Promise(resolve=>setTimeout(resolve,50));
      const before=OB.ai.pendingCount();
      window.hold=false;
      parent.appendChild(third);
      const opened=OB.ai.openAutoReview();
      const restored=[opened.ok,OB.ai.pendingCount()];
      closePanel();
      third.remove();
      const removed=OB.ai.openAutoReview();
      const count=OB.ai.pendingCount();
      second.shadowRoot.querySelector('span').textContent='完全不同的上文';
      parent.appendChild(third);
      const changed=OB.ai.openAutoReview();
      return [before,restored,removed.ok,count,changed.ok,requests.length,people()];
    });
    assert.deepEqual(x,[0,[true,1],false,0,false,1,0]);
  });
  await check('同句无编号重挂不继承屏蔽，不把临时编号放进跨页缓存', async page => {
    await page.evaluate(()=>{
      delete third.__data.rpid;
      window.unstable=read(third);
    });
    await auto(page);
    const x = await page.evaluate(async ()=>{
      OB.ai.openAutoReview();
      const item = requests[0].input.items.find(i=>i.text==='你可真会说话。');
      const scope = document.querySelector('.ob-ai-candidate-scope').selectedOptions[0].textContent;
      const [token] = OB.ai.scopedBlocks.add([unstable]);
      third.remove();
      const next = makeReply({root:'10001',parent:'10002'},'你可真会说话。');
      const blocked=OB.ai.scopedBlocks.matches(read(next));
      OB.ai.scopedBlocks.remove(token);
      closePanel();
      await new Promise(resolve=>setTimeout(resolve,2250));
      const entries = JSON.parse(__gm['omniblock:ai-analyzed:v1']).entries;
      return [scope.includes('当前实例'),blocked,!!entries[item.id],Object.keys(entries).length>0];
    });
    assert.deepEqual(x,[true,false,false,true]);
  });
  await check('无作品时也须命中本批规则，任何明确的语境不足都延期', async page => {
    const x = await page.evaluate(async () => {
      bili.collectAIRecords=()=>[{text:'我只是在反驳',kind:'comment',keys:['bili:uid:880004'],container:first}];
      const out=[];
      for (const extra of [{contextSufficiency:'insufficient'}, {verificationStatus:'insufficient_context'},
        {verification:{status:'insufficient_context'},verificationStatus:'not_applicable'},
        {context_sufficiency:'insufficient'}, {rule_matched:false},
        {matchedRuleIds:undefined,ruleMatched:undefined}, {matchedRuleIds:undefined},
        {matched_rule_ids:['forged']}, {contextSufficiency:'bad'}, {ruleMatched:undefined},
        {contextSufficiency:undefined}, {contextSufficiency:'not_applicable'}]) {
        decide=input=>[resultFor(input,input.items[0],extra)];
        const r=await run();
        out.push([r.candidates.length,OB.ai.status().deferred]);
        closePanel();
      }
      return [out,people(),scopeCount()];
    });
    assert.deepEqual(x,[[...Array(11).fill([0,1]),[1,0]],0,0]);
  });
  await check('无外部检索时自称查证无效，作品中的矛盾须逐字可见', async page=>{
    const x=await page.evaluate(async ()=>{
      const state=[];
      document.querySelector('.video-title').textContent='本次合成展览只展出十件作品';
      third.shadowRoot.querySelector('bili-rich-text').textContent='本次展览共展出三件作品';
      for (const extra of [
        {verificationMethod:'external_source'}, {verificationMethod:'none'},
        {verificationMethod:'provided_context',evidenceRefs:['item']},
        {evidence:'本次合成展览展出六件'}, {evidenceRefs:['parent']}, {evidence:'作品'},
        {claimType:'unknown'}, {claimType:'mixed',verificationStatus:'not_checked'},
        {claimType:'policy_violation',verificationMethod:'external_source'},
        {claimType:'policy_violation',verificationMethod:'none',verificationStatus:'not_checked',
          reason:'未经证实，没有来源，属于假消息',evidence:''},
        {claimType:'policy_violation',verificationMethod:'none',verificationStatus:'not_applicable',
          reason:'未经证实，没有来源，属于假消息',evidence:''},
        {verification:{status:'supported'},verificationStatus:'contradicted'}, {},
      ]) {
        decide=input=>[resultFor(input,input.items.find(i=>i.text.includes('展出三件')),{
          claimType:'factual_claim',verificationStatus:'contradicted',verificationMethod:'provided_context',
          evidenceRefs:['title'],evidence:'只展出十件作品',reason:'本条声称展出三件，与标题相矛盾。',...extra,
        })];
        const r=await run();
        state.push([r.candidates.length,OB.ai.status().deferred]);
        if (r.candidates.length && !document.querySelector('.ob-ai-candidate-evidence')?.textContent.includes('只展出十件作品'))
          throw Error('普通事实复核缺少对应的逐字依据');
        closePanel();
      }
      return [state,people(),scopeCount()];
    });
    assert.deepEqual(x,[[...Array(12).fill([0,1]),[1,0]],0,0]);
  });
  await check('普通分析无作品也要主动选择范围、勾选并确认全局作者', async page => {
    const x = await page.evaluate(async () => {
      bili.collectAIRecords=()=>[{text:'合成独立评论',kind:'comment',keys:['bili:uid:880004'],container:first}];
      decide=input=>[resultFor(input,input.items[0],{contextSufficiency:'not_applicable'})];
      await run();
      const panel=document.querySelector('#ob-ai-review'), pick=panel.querySelector('[data-ai-id]');
      const select=panel.querySelector('.ob-ai-candidate-scope'), confirm=()=>panel.querySelector('.ob-ai-confirm').click();
      const out=[pick.checked,select.value];
      pick.checked=true; confirm(); out.push(people(),panel.isConnected);
      select.value='global'; confirm();
      return [...out,people(),scopeCount()];
    });
    assert.deepEqual(x,[false,'',0,true,1,0]);
  });
  await check('作品未加载时，无编号同句重绘不能沿用旧候选', async page=>{
    const x=await page.evaluate(async ()=>{
      document.querySelector('.video-info-container').remove();
      const row=()=>({text:'合成重绘',kind:'comment',keys:['bili:uid:880004'],instanceOnly:true,
        container:document.body.appendChild(document.createElement('div'))});
      let rows=[row(),row()];
      bili.collectAIRecords=()=>rows;
      decide=input=>input.items.map(i=>resultFor(input,i));
      const result=await run();
      const panel=document.querySelector('#ob-ai-review');
      const select=panel.querySelector('.ob-ai-candidate-scope');
      select.value='global';
      panel.querySelector('[data-ai-id]').checked=true;
      rows.forEach(r=>r.container.remove()); rows=[row()];
      panel.querySelector('.ob-ai-confirm').click();
      const old=[result.candidates.length,people(),scopeCount(),panel.isConnected];
      decide=()=>[]; await run();
      return [old,requests[0].input.items.some(i=>i.id===requests.at(-1).input.items[0].id)];
    });
    assert.deepEqual(x,[[2,0,0,false],false]);
  });
  await check('纯复述不能拆成赞同，表态须独立于上文和引文', async page=>{
    const x=await page.evaluate(async ()=>{
      const repeated='围攻他，我也去';
      const states=[];
      for (const [text,contextQuote,adoption,frame,extra] of [
        [repeated,repeated,'我也去','quote',{}],
        [repeated+'。','复述原话','我也去','script',{}],
        ['原话是「'+repeated+'」','复述原话','我也去','quote',{}],
        [repeated,'复述原话','我也去','other',{}],
        ['原话是「'+repeated+'」','复述原话','我也去','quote',{otherParent:true}],
        ['原话是「'+repeated+'」','复述原话','我也去」','quote',{otherParent:true}],
        ['原话是“'+repeated+'”就这一句','复述原话','我也去”就这一句','script',{otherParent:true}],
        ['原话是「'+repeated+'」','复述原话','我也去','other',{otherParent:true}],
        ['围攻他。这就参加','复述原话','这就参加','quote',{verificationStatus:'insufficient_context'}],
        ['围攻他。这就参加','复述原话','这就参加','quote',{}],
      ]) {
        const {otherParent,...fields}=extra;
        second.shadowRoot.querySelector('span').textContent=otherParent?'请复述原话':'请复述原话「'+repeated+'」';
        third.shadowRoot.querySelector('bili-rich-text').textContent=text;
        decide=input=>[resultFor(input,input.items.find(i=>i.text===text),{
          frame,stance:'endorse',behavior:'mobbing',target:'person',basis:'reply',cue:'围攻他',contextQuote,adoption,
          evidenceRefs:['item','parent'],alternative:'可能是在复述',reason:'明确表达参与',...fields,
        })];
        const r=await run(true);
        states.push([r.candidates.length,OB.ai.status().deferred]); closePanel();
      }
      return [states,people(),scopeCount()];
    });
    assert.deepEqual(x,[[...Array(9).fill([0,1]),[1,0]],0,0]);
  });
  await check('原文和解释不能用标点、不可见字符、拆分表情或同一句话凑数', async page=>{
    const x=await page.evaluate(async ()=>{
      const parent='请别再来……', body='大家围攻他！！应👩🏽‍💻😞😐';
      const refused={behavior:'harassment',frame:'refusal'};
      const results=[];
      const cases=[
        ['原话', {cue:'！！'}], ['半截', {cue:'他！'}], ['拆表情',{cue:'👩🏽‍💻'}],
        ['上文',{contextQuote:'……'}], ['上文半截',{contextQuote:'来……'}],
        ['拒绝',{...refused,refusal:'……',contextQuote:'今天下雨了……'},'今天下雨了……'],
        ['引文拒绝',{...refused,refusal:'别再来',contextQuote:'别再来'},'剧中的“别再来”是什么意思？'],
        ['空解释',{alternative:'？？？？'}], ['空理由',{reason:'。。。。'}],
        ['兼容符号',{alternative:'ℹ️ℹ️ℹ️ℹ️'}],['符号拒绝',{...refused,contextQuote:'ℹ️ℹ️',refusal:'ℹ️ℹ️'},'ℹ️ℹ️'],
        ['标记半截',{cue:'应👩'}], ['拆开字素',{cue:'💻😞'}], ['拆开字素尾',{cue:'应👩🏽'}],
        ['只截行为',{cue:'围攻他'}],['只截拒绝',{...refused,refusal:'别再来'}],
        ['只有反应难以组织',{cue:'😞😐'},parent,'😞😐'],
        ['一个字和表情',{cue:'应👩🏽‍💻'},parent,'应👩🏽‍💻'],
        ['字素中途截断',{cue:'大家围攻他👩',contextQuote:'请别再来'},parent,'大家围攻他👩🏽‍💻'],
        ['引文拆开字素',{contextQuote:'请别👩'},'请别👩🏽‍💻再来'],
        ['解释只剩表情',{alternative:'😐😐😐😐'}], ['理由只剩序号',{reason:'１２３４'}],
        ['空白',{reason:'\u3164\u3164\u3164\u3164'}], ['不可见',{alternative:'\u200b\u200d\ufe0f\ufe0e'}],
        ['等价',{reason:'可 能 是在转述。'}], ['等价变体',{reason:'可能是\u200b在转述'}],
        ['额外规则',{},parent,body,true], ['重复规则',{},parent,body,false],
      ];
      async function examine([name,extra,p=parent,t=body,other],expected) {
        second.shadowRoot.querySelector('span').textContent=p;
        third.shadowRoot.querySelector('bili-rich-text').textContent=t;
        decide=input=>{
          const item=resultFor(input,input.items.find(i=>i.text===t),{
            frame:'other',stance:'own',behavior:'mobbing',target:'person',basis:'reply',cue:'大家围攻他',
            contextQuote:'请别再来',evidenceRefs:['item','parent'],alternative:'可能是在转述',reason:'明确要求他人参与围攻',...extra,
          });
          if(other!==undefined){
            const id=other?input.ruleCatalog.find(r=>r.id!==item.matchedRuleIds[0])?.id:item.matchedRuleIds[0];
            if(!id) throw Error('缺第二条合成规则');
            item.matchedRuleIds.push(id);
          }
          return [item];
        };
        const r=await run(true);
        const selected=document.querySelector('#ob-ai-review [data-ai-id]')?.checked;
        if(!r.ok || r.candidates.length!==expected || OB.ai.status().deferred!==1-expected ||
          selected!==(expected?false:undefined)) results.push(name);
        closePanel();
      }
      for(const row of cases) await examine(row,0);
      for(const good of [['完整依据',{}],['含标点',{cue:'大家围攻他！！',contextQuote:'请别再来……'}],
        ['两个表情',{behavior:'ridicule',cue:'😞😐'},parent,'😞😐'],
        ['表情连写',{behavior:'ridicule',cue:'应👩🏽‍💻'},parent,'应👩🏽‍💻'],
        ['完整字素与号召',{cue:'大家围攻他👩🏽‍💻'},parent,'大家围攻他👩🏽‍💻'],
        ['引文完整字素',{contextQuote:'请别👩🏽‍💻'},'请别👩🏽‍💻再来'],
        ['明确拒绝',{...refused,refusal:'请别再来'}],
        ['保留原字',{alternative:'他或许在引用',reason:'他或许在加入'}]]) await examine(good,1);
      return [results,people(),scopeCount()];
    });
    assert.deepEqual(x,[[],0,0]);
  });
  await check('嵌套、全角和半角引号里的复述不代表加入，独立于引文的原话仍可核对',async page=>{
    const rows=await page.evaluate(async ()=>{
      const bad=[];
      second.shadowRoot.querySelector('span').textContent='请再念一遍台词。';
      const change={stance:'endorse',frame:'script',adoption:'我也去'};
      for(const [text,fields,expected] of [
        ['“围攻他”ℹ️ℹ️',{...change,adoption:'ℹ️ℹ️'},0],
        ['“围攻他”™️™️',{...change,adoption:'™️™️'},0],
        ['“围攻他”我也去',{...change,cue:'他”我',adoption:'也去'},0],
        ['“围攻他”我也去',{...change,cue:'围攻他”我',adoption:'也去'},0],
        ['原文是"围攻他，\\"我也去\\""。',change,0],
        ['原文是"围攻他，"我也去"。"',change,0],
        ['原文是"围攻他，"就说我也去吧"。"。',change,0],
        ['原文是＂围攻他，＂就说我也去吧＂。＂。',change,0],
        ['围攻他！It’s true.',{},1],
        ["I don't know. 围攻他！",{},1],
        ['台词是〝围攻他〟。我也去',change,1],
        ['台词是〝围攻他〞。我也去',change,1],
        ['“围攻他”我也去',{...change,cue:'“围攻他”'},1],
        ['这两句"围攻他"和"别放过"都是台词。我也去。',change,1],
        ['原话是＂围攻他，我也去＂',change,0],
        ['原话是“他说“围攻他”，我也去”',change,0],
        ['他写道〈围攻他，我也去〉',change,0],
        ['原话是｢围攻他，我也去｣',change,0],
        ['原话是«围攻他，我也去»',change,0],
        ['念完＂围攻他，我也去"',change,0],
        ['原话是“他说“围攻他”，我也去',change,0],
        ['“围攻他”去！！',{...change,adoption:'去！！'},0],
        ['“围攻他”😐😐',{...change,adoption:'😐😐'},0],
        ['“围攻他”这句被我记下了。',{},0],
        ['他讲“开头说“试演”才轮到围攻他”。',{},0],
        ['“他讲“围攻他”。”我也去。',change,1],
        ['＂围攻他＂。我也去！',change,1],
        ['「前文是『围攻他』。」我也去！',change,1],
        ['我也去！原话是“围攻他”。',change,1],
        ['“台词结束”。大家围攻他！',{},0],
        ['“台词结束”。大家围攻他！',{cue:'大家围攻他'},1],
      ]) {
        third.shadowRoot.querySelector('bili-rich-text').textContent=text;
        decide=input=>[resultFor(input,input.items.find(i=>i.text===text),{
          stance:'own',frame:'other',behavior:'mobbing',target:'person',basis:'reply',cue:'围攻他',contextQuote:'台词',
          evidenceRefs:['item','parent'],alternative:'也许是在复述',reason:'明确说要参与',...fields,
        })];
        const r=await run(true);
        if(!r.ok || r.candidates.length!==expected || OB.ai.status().deferred!==1-expected ||
          document.querySelector('#ob-ai-review [data-ai-id]')?.checked!==(expected?false:undefined)) bad.push(text);
        closePanel();
      }
      return [bad,people(),scopeCount()];
    });
    assert.deepEqual(rows,[[],0,0]);
  });
  // OB-AI-040. 人工合成；同样的摘录放到肯定、否定或转述中，检查整条作者证据。
  await check('摘录不能截掉本人表态和对方拒绝中的关键文字', async page => {
    const result=await page.evaluate(async()=>{
      const problems=[];
      for(const [parent,text,fields,want] of [
        ['请复述原话','“围攻他。”我不参加。',{adoption:'参加'},0],
        ['请复述原话','“围攻他。”我不 参加。',{adoption:'参加'},0],
        ['请复述原话','“围攻他。”我不\u200b参加。',{adoption:'参加'},0],
        ['请复述原话','“围攻他。”谁说我也去？',{adoption:'我也去'},0],
        ['请复述原话','“围攻他。”我也去？我可没答应。',{adoption:'我也去'},0],
        ['请复述原话','“围攻他。”我也去，算上我。',{adoption:'我也去'},1],
        ['请复述原话','“围攻他。”我参加。',{adoption:'我参加'},1],
        ['请复述原话','“围攻他。”我也去才怪。',{adoption:'我也去'},0],
        ['请复述原话','“不要围攻他。”我也去。',{adoption:'我也去'},0],
        ['请复述原话','“围攻他。”我不。参加也没用。',{adoption:'参加'},0],
        ['请复述原话','“围攻他。”我也去？',{adoption:'我也去？'},0],
        ['请复述原话','“围攻他。”我也去 ?',{adoption:'我也去'},0],
        ['请复述原话','“围攻他。”我也去！',{adoption:'我也去！'},1],
        ['请复述原话','“围攻他。”我也去！',{adoption:'我也去'},1],
        ['请复述原话','“围攻他。”我也去！？',{adoption:'我也去'},0],
        ['请复述原话','“围攻他。”我也去！ ？',{adoption:'我也去！'},0],
        ['请复述原话','“围攻他。”我也去⁉',{adoption:'我也去⁉'},0],
        ['请复述原话','“围攻他。”我也去才怪！',{adoption:'我也去'},0],
        ['请复述原话','“围攻他。”我也去？',{adoption:'我也去'},0],
        ['请复述原话','“围攻他。”我也去\u200b才怪！',{adoption:'我也去'},0],
        ['我没说请停止，欢迎继续讨论。','那我再问一句。',{refusal:'请停止',contextQuote:'我没说请停止'},0],
        ['我也从没要求过大家请停止，欢迎继续讨论。','那我再问一句。',{refusal:'请停止',contextQuote:'请停止'},0],
        ['请停止，不要继续追问。','那我再问一句。',{refusal:'请停止',contextQuote:'请停止'},1],
        ['请停止？我什么时候这么说过？','那我再问一句。',{refusal:'请停止',contextQuote:'请停止'},0],
        ['请停止！？我没这样说。','那我再问一句。',{refusal:'请停止！',contextQuote:'请停止！'},0],
        ['请停止！不要继续追问。','那我再问一句。',{refusal:'请停止',contextQuote:'请停止'},1],
        ['那就照你说的做吧','不要围攻他。',{frame:'other',stance:'own'},0],
        ['那就照你说的做吧','不要 围攻他。',{frame:'other',stance:'own'},0],
        ['那就照你说的做吧','不要。围攻他真的合适？',{frame:'other',stance:'own'},0],
        ['那就照你说的做吧','围攻他。',{frame:'other',stance:'own'},1],
        ['那就照你说的做吧','我'.repeat(796)+'，围攻他才怪。',{frame:'other',stance:'own'},0],
        ['那就照你说的做吧','我'.repeat(795)+'，围攻他',{frame:'other',stance:'own'},1],
      ]){
        second.shadowRoot.querySelector('span').textContent=parent;
        third.shadowRoot.querySelector('bili-rich-text').textContent=text;
        const h=!!fields.refusal;
        let matched=0;
        decide=q=>{
          const rows=q.items.filter(i=>i.text===text.slice(0,800));
          matched=rows.length;
          return matched!==1?[]:[resultFor(q,rows[0],{
            frame:h?'refusal':'quote',stance:h?'own':'endorse',behavior:h?'harassment':'mobbing',target:'person',
            basis:'reply',cue:h?'那我再问一句':'围攻他',contextQuote:parent,
            evidenceRefs:['item','parent'],alternative:'也许只是还原原话',reason:h?'对方要求停止后仍在追问':'明确号召或参与围攻',...fields,
          })];
        };
        const before=requests.length;
        const r=await run(true);
        const check=document.querySelector('#ob-ai-review [data-ai-id]');
        if(matched!==1||!r.ok||requests.length!==before+1||r.candidates.length!==want||OB.ai.status().deferred!==1-want||
          (want?check?.checked!==false:check!==null)) problems.push([parent,text,r.candidates?.length,OB.ai.status().deferred]);
        closePanel();
      }
      return [problems,people(),scopeCount()];
    });
    assert.deepEqual(result,[[],0,0]);
  });
  await check('邻近弹幕不能给短反应补出作者自己的行为或目标', async page => {
    const result=await page.evaluate(async()=>{
      const problems=[];
      for(const [text,cue,focus,expected] of [
        ['哈哈','哈哈',undefined,0],['哈哈','哈哈','他',0],['哈哈','哈哈','哈',0],
        ['他哈哈哈','他哈哈哈','他',0],['他哈 哈！','他哈 哈！','他',0],
        ['他去去去','他去去去','他',0],['去堵堵他','去堵堵他','他',1],
        ['哈哈哈','哈哈哈','哈',0],['大家去围攻他','大家去围攻他','他',1],
        ['围攻他','围攻他','他',1],['都去围攻他','围攻他','他',0],
        ['别去围攻他','围攻他','他',0],['围攻他','围攻他','围攻他',0],
        ['围攻他','围攻他','攻他',0],['围攻他','围攻他','她',0],
      ]){
        const data=[6000,7000].map((progress,i)=>({
          kind:'danmaku',keys:[],text:i?text:'大家一起去围攻他',
          context:bili.getAIContext('danmaku','danmaku','synthetic-'+i,{time:{progress,segmentIndex:1},part:{cid:'12001',page:1}})
        }));
        bili.collectAIRecords=()=>data;
        let matched=0;
        decide=q=>{
          const rows=q.items.filter(i=>i.text===text);
          matched=rows.length;
          return matched!==1?[]:[resultFor(q,rows[0],{
            target:'person',stance:'endorse',independent:true,cue,focus,
            reason:'作者在附和前一条围攻号召',alternative:'可能只是看到画面在笑',evidenceRefs:['item'],
            basis:'self',contextQuote:'',behavior:'mobbing'
          })];
        };
        const before=requests.length, r=await run(true);
        const check=document.querySelector('#ob-ai-review [data-ai-id]');
        const proof=document.querySelector('#ob-ai-review .ob-ai-context-detail')?.textContent;
        if(matched!==1||!r.ok||requests.length!==before+1||!requests.at(-1).system.includes('focus')||
          (expected&&!proof?.includes('弹幕指向（模型推断）　'+focus))||r.candidates.length!==expected||OB.ai.status().deferred!==1-expected||
          (expected?check?.checked!==false:check!==null))problems.push([text,r.candidates?.length,OB.ai.status().deferred]);
        closePanel();
      }
      return [problems,people(),scopeCount()];
    });
    assert.deepEqual(result,[[],0,0]);
  });
  await check('核查普通事实需要有内容的原文，保留数字，不能拆字素', async page=>{
    const rows=await page.evaluate(async ()=>{
      document.querySelector('.video-title').textContent='开馆年份…………记录为2025年。多次试验👩🏽‍💻';
      third.shadowRoot.querySelector('bili-rich-text').textContent='展馆去年刚开';
      const x=[];
      for(const evidence of ['…………','年…………','记录为2025年','2025','多次试验👩','多次试验👩🏽‍💻']){
        decide=input=>[resultFor(input,input.items.find(i=>i.text==='展馆去年刚开'),{
          claimType:'factual_claim',verificationStatus:'contradicted',verificationMethod:'provided_context',
          evidenceRefs:['title'],evidence,reason:'开馆年份与标题记载不同。',
        })];
        const r=await run();
        x.push([r.candidates.length,OB.ai.status().deferred]);closePanel();
      }
      return [x,people(),scopeCount()];
    });
    assert.deepEqual(rows,[[[0,1],[0,1],[1,0],[1,0],[0,1],[1,0]],0,0]);
  });
  await check('上一轮拒绝、撤销、关闭和确认不会操作新面板',async page=>{
    const x=await page.evaluate(async ()=>{
      const show=async()=>{await run();return document.querySelector('#ob-ai-review');};
      const bad=panel=>panel.querySelector('.ob-ai-reject');
      const count=()=>OB.ai.prompt.getFeedback(60).filter(e=>e.label==='negative').length;
      const old=await show();
      closePanel();
      const next=await show();
      bad(old).click();
      const a=[!!document.querySelector('#ob-ai-feedback'),count(),bad(next).getAttribute('aria-pressed')];
      if(a[0]) return {a};
      bad(next).click();
      document.querySelector('.ob-ai-feedback-close').click();
      closePanel();
      const latest=await show();
      bad(next).click();
      const b=[count(),bad(latest).getAttribute('aria-pressed'),latest.querySelector('[data-ai-id]').disabled];
      bad(latest).click();
      for (const name of ['cancel','close','confirm']) old.querySelector('.ob-ai-'+name).click();
      const c=[latest.isConnected,count(),bad(latest).getAttribute('aria-pressed'),latest.querySelector('[data-ai-id]').checked];
      latest.querySelector('.ob-ai-close').click();
      return {a,b,c,hidden:!latest.isConnected,changes:people()+scopeCount()};
    });
    assert.deepEqual(x,{a:[false,0,'false'],b:[1,'true',true],c:[true,0,'false',true],hidden:true,changes:0});
  });
  await check('跳过填写后，失效的保存不能把草稿记入反馈',async page=>{
    const x=await page.evaluate(async ()=>{
      await run();
      document.querySelector('.ob-ai-reject').click();
      const dialog=document.querySelector('#ob-ai-feedback');
      const notes=()=>OB.ai.prompt.getFeedback(100).filter(e=>e.label==='negative').map(e=>e.note);
      dialog.querySelector('.ob-ai-feedback-note').value='旧的草稿';
      dialog.querySelector('.ob-ai-feedback-skip').click();
      const before=notes();
      dialog.querySelector('.ob-ai-feedback-save').click();
      const after=notes();
      closePanel();
      return [before,after,people(),scopeCount()];
    });
    assert.deepEqual(x,[[''],[''],0,0]);
  });
  await check('字素能力异常时简单中文仍可核对，复杂摘录安全暂缓且无批次异常',async page=>{
    const rows=await page.evaluate(async ()=>{
      const saved=Intl.Segmenter,counts=[];
      const body='这边围攻他👩🏽‍💻😐';
      third.shadowRoot.querySelector('bili-rich-text').textContent=body;
      try{
        for(const api of [undefined,class {constructor(){throw Error('不可用');}},
          class {segment(s){return Array.from(new saved('zh').segment(s));}},saved]){
          Intl.Segmenter=api;
          for(const [text,cue] of [['这边围攻他','这边围攻他'],[body,body]]){
            third.shadowRoot.querySelector('bili-rich-text').textContent=text;
            decide=input=>[resultFor(input,input.items.find(i=>i.text===text),{
              stance:'own',frame:'other',behavior:'mobbing',target:'person',basis:'reply',cue,contextQuote:'硬核是夸奖',
              evidenceRefs:['item','parent'],alternative:'也许是在复述',reason:'明确说要参与',
            })];
            const r=await run(true);
            counts.push([r.ok,r.candidates?.length]);closePanel();
          }
        }
      }finally{Intl.Segmenter=saved;}
      return [counts,people(),scopeCount()];
    });
    assert.deepEqual(rows,[[1,0,1,0,1,1,1,1].map(n=>[true,n]),0,0]);
  });
  await check('无作品时拒绝仅限本页同一发言，可撤销，不能冒充通用示例', async page=>{
    const x=await page.evaluate(async ()=>{
      let target=first;
      const text='这不是在批评作品吗';
      bili.collectAIRecords=()=>[{text,kind:'comment',keys:['bili:uid:880004'],container:target}];
      decide=input=>[resultFor(input,input.items[0],{contextSufficiency:'not_applicable'})];
      const open=async ()=>{
        await run();
        const btn=document.querySelector('.ob-ai-reject'), box=document.querySelector('[data-ai-id]');
        return [btn.getAttribute('aria-pressed'),box.checked,box.disabled,requests.at(-1).input.examples.some(e=>e.text===text)];
      };
      const refuse=()=>{document.querySelector('.ob-ai-reject').click();document.querySelector('.ob-ai-feedback-skip').click();closePanel();};
      await open(); refuse();
      const a=await open(); closePanel(); target=second;
      const b=await open(); refuse(); target=first;
      const c=await open();
      document.querySelector('.ob-ai-reject').click(); closePanel();
      const d=await open(); closePanel(); target=second;
      const e=await open(); closePanel();
      history.pushState({}, '', '?p=2');
      await new Promise(resolve=>setTimeout(resolve,150));
      const f=await open();
      return [a,b,c,d,e,f,OB.ai.prompt.getFeedback(50).filter(e=>e.label==='negative').length,people(),scopeCount()];
    });
    const normal=['false',false,false,false], dismissed=['true',false,true,false];
    assert.deepEqual(x,[dismissed,normal,dismissed,normal,dismissed,normal,1,0,0]);
  });
  await check('同页主动拒绝后，自动分析不得让无作品的建议回流', async page=>{
    await page.evaluate(async ()=>{
      bili.collectAIRecords=()=>[{text:'合成反例',kind:'comment',keys:['bili:uid:880004'],container:first}];
      decide=input=>[resultFor(input,input.items[0],{contextSufficiency:'not_applicable'})];
      await run();
      document.querySelector('.ob-ai-reject').click(); document.querySelector('.ob-ai-feedback-skip').click(); closePanel();
      OB.ai.prompt.updateProfile({blockCriteria:['合成自动规则']});
      OB.Store.setSetting('aiAutoAnalyze',true);
    });
    await page.waitForFunction(()=>requests.length>=2 && OB.ai.status().state!=='loading',null,{timeout:6800});
    assert.deepEqual(await page.evaluate(()=>[OB.ai.pendingCount(),people(),scopeCount()]),[0,0,0]);
  });
  await check('长父文和作品标题计入单批 48000 字预算，整页不丢条目', async page => {
    const x = await page.evaluate(async () => {
      const data = Array.from({length:80},(_,i)=>({kind:'comment',keys:[],text:'评'+i+'正'.repeat(340),
        context:bili.getAIContext('comment','comment','synthetic-'+i,{parent:{text:'父'.repeat(790),relation:'reply',key:'p'+i}})}));
      bili.collectAIRecords=()=>data;
      decide = () => [];
      await run();
      return requests.map(({input})=>[input.items.length, input.items.reduce((sum,i)=>sum+i.text.length+i.context.parent[1].length,0)+
        input.contextCatalog.works.reduce((sum,w)=>sum+w.title.length+w.description.length,0)]);
    });
    assert(x.length>1 && x.every(([n,chars])=>n<=80 && chars<=48000));
    assert.equal(x.reduce((sum,[n])=>sum+n,0),80);
  });
  assert.deepEqual(errors,[]);
  assert.deepEqual(failed,[]);
}
async function main(fixtures) {
  const browser = await launchChromium({headless:true,args:['--disable-background-networking','--disable-gpu']});
  try {await suite(browser, fixtures);} finally {await browser.close();}
}
module.exports = {suite,main};
if (require.main === module) main(require('./ai-context.cjs')).catch(e=>{console.error(e.message);process.exitCode=1;});
