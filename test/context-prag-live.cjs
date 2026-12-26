'use strict';
// OB-AI-037. 人工合成。默认只用模拟生成器，--local 才运行本机权重。
const assert=require('node:assert/strict');
const {launchChromium}=require('./runtime.cjs');
const {observe,gate,within,fit,released}=require('./context-studio.cjs');
const {attach}=require('../scripts/context-lab/studio.cjs');
const {flavors,defaultDir}=require('../scripts/context-lab/studio_host.cjs');
const {samples,prepare,render,execute}=require('../scripts/context-lab/prag_live.cjs');
const note='PASS OB-AI-037';
const fields=['utterance','first','second'];
async function editor(browser,prepared,dispatch){
  let stop;
  const app=await attach(browser,prepared,prepared.flavor,dispatch,{
    render,viewport:{width:1090,height:880},beforeLoad:p=>{stop=observe(p);}
  });
  const p=app.page;
  const loc=id=>p.locator('#'+id);
  return {...app,p,stop,loc,hit:id=>loc(id).click(),fill:(id,x)=>loc(id).fill(x),
    values:()=>Promise.all(fields.map(id=>loc(id).inputValue())),
    until:(s,ms=10000)=>p.waitForFunction(s=>{
      const status=document.getElementById('status');
      return status.textContent.includes(s)||status.classList.contains('error');
    },s,{timeout:ms}).then(async()=>assert((await loc('status').textContent()).includes(s),'未观察到预期状态 '+s)),
  };
}
async function displayed(p,expected){
  const seen=await p.evaluate(()=>{
    const marks={真心称赞:'S',反话批评:'C',借机取笑:'H',依据不足:'U'};
    const rows=[...document.querySelectorAll('#traces>div')];
    return [...document.querySelectorAll('article')].map((a,i)=>{
      const values=[...rows[i].querySelectorAll('dd')].map(dd=>marks[dd.textContent]);
      if(a.dataset.mark!==values[5]||marks[a.querySelector('strong').textContent]!==values[5]) throw Error('读法不符');
      return {each:values.slice(0,4),raw:values[4],mark:values[5]};
    });
  });
  assert.deepEqual(seen,expected);
  assert(await p.locator('#read').isVisible());
}
async function suite(browser){
  const results=[
    {each:['S','C','U','U'],raw:'S',mark:'U'},
    {each:['S','C','S','S'],raw:'S',mark:'C'},
    {each:['H','H','H','H'],raw:'H',mark:'H'},
  ];
  const marker='合成</script><em>引号“·”</em>';
  let task=null,calls=0,mode='success';
  const fake=async(items,signal,notify)=>{
    calls++;
    if(mode==='success'){
      assert.deepEqual(items,[{text:marker,work:'修谱。排曲。'},{text:marker,work:'交稿。'}]);
      await notify(0,12);
      await notify(12,12);
      return results;
    }
    if(mode==='missing') return results.slice(1);
    if(mode==='error') throw Error('合成错误不得出现在页面');
    const aborted=gate(),release=gate();
    task={aborted,release};
    signal.addEventListener('abort',()=>aborted.resolve(),{once:true});
    await notify(1,12);
    await release.wait;
    await notify(12,12);
    if(mode==='cleanup') throw Error('cleanup');
    return results;
  };
  const app=await editor(browser,{flavor:'2b'},fake);
  const {p,loc,hit,until,fill,values}=app;
  const empty=async()=>{
    assert(await loc('read').isHidden());
    assert.equal(await p.locator('#results>*,#traces>*').count(),0);
    assert.equal(await loc('insight').textContent(),'');
  };
  const start=async()=>{
    await hit('run');await until('1 / 12');
    assert(await loc('run').isDisabled());
    assert(await loc('cancel').isEnabled());
    assert.equal(await loc('meter').getAttribute('value'),'1');
    return task;
  };
  try{
    assert.equal(p.url(),'about:blank');
    assert.match(await loc('edition').textContent(),/2B/);
    assert.deepEqual(await p.evaluate(()=>window.__obCompare('invalid',1,{})),{error:'closed'});
    assert.equal(await p.evaluate(()=>window.__obCancel('invalid',1)),false);
    await empty();
    assert.deepEqual(await values(),samples[0]);
    await loc('sample').press('Enter');
    assert.deepEqual(await values(),samples[1]);
    await hit('clear');
    assert.deepEqual(await values(),['','','']);
    await hit('run');await until('每个场景');
    await fill('utterance','合\u200b成');await fill('first','交稿');await fill('second','修谱\n排曲。');
    await hit('run');await until('不可见字符');
    await fill('utterance',marker);await fill('first','同样。同样');
    await hit('run');await until('每个场景');
    assert.equal(calls,0);
    await fill('first','交稿');await hit('swap');
    await loc('run').press('Enter');await until('已完成');
    assert.equal(calls,1);
    assert.equal(await p.locator('body em').count(),0);
    assert.match(await loc('insight').textContent(),/反话批评.*借机取笑/);
    assert.match(await loc('caution').textContent(),/2 份换序.*2 份校准/);
    await p.locator('#orders summary').press('Space');
    await p.locator('#guide summary').press('Enter');
    await displayed(p,results);
    for(const width of [320,390,395,396,679,680,681,769,830,831,1160]) await fit(p,width);
    await fill('first','改写');
    await empty();
    mode='missing';await hit('run');await until('完整读法');await empty();
    mode='error';await hit('run');await until('完整读法');await empty();
    assert(!(await p.locator('body').textContent()).includes('合成错误'));
    mode='wait';
    for(const operation of ['cancel','input','swap','sample','clear']){
      const t=await start();
      if(operation==='input') await fill('utterance','铁匠真厉害');
      else await hit(operation);
      await within(t.aborted.wait);
      assert(await loc('run').isDisabled());
      await empty();
      t.release.resolve();
      await until('已停止');
      await empty();
      assert(await loc('run').isEnabled());
    }
    assert.deepEqual(await values(),['','','']);
    await hit('sample');
    const t=await start();
    await p.close();
    await within(t.aborted.wait);
    t.release.resolve();
    assert.equal(await app.done,true);
    assert.equal(calls,9);
    app.stop();
  }finally{task?.release.resolve();await app.close();}
  mode='cleanup';
  const fail=await editor(browser,{flavor:'4b'},fake);
  try{
    await fail.hit('run');await fail.until('1 / 12');
    await fail.hit('cancel');await within(task.aborted.wait);
    task.release.resolve();
    await fail.until('无法确认模型');
    await fail.hit('sample');
    assert(await fail.loc('run').isDisabled());
    assert(await fail.loc('read').isHidden());
    fail.stop();
  }finally{task?.release.resolve();assert.equal(await fail.close(),false);}
  console.log(note,'三个视角、12 次首选、校准、窄屏、键盘、5 种在途取消、关闭与释放失败锁定');
}
async function live(browser,flavor){
  const prepared=prepare(flavor);
  const runs=[];
  let finished=0,cancelled=0,result;
  const dispatch=async(items,signal,progress)=>{
    signal.addEventListener('abort',()=>cancelled++,{once:true});
    try{
      result=await execute(items,signal,progress,{dir:defaultDir,flavor,prepared,observe:(pid,port)=>runs.push({pid,port})});
      return result;
    }finally{finished++;}
  };
  const app=await editor(browser,prepared,dispatch);
  const {p,hit,until}=app;
  const verified=async n=>{
    assert.deepEqual([runs.length,finished,cancelled],[n,n,n-1]);
    await released(runs.at(-1));
  };
  try{
    assert.equal(runs.length,0);
    await hit('run');await until('已完成',240000);
    await verified(1);
    await displayed(p,result);
    await hit('sample');
    await hit('run');await until('本机对照中',150000);
    await hit('cancel');await until('已停止',30000);
    await verified(2);
    await hit('run');await until('本机对照中',150000);
    await p.close();assert.equal(await app.done,true);
    await verified(3);
    app.stop();
    console.log(note,flavor,'合成首题与三个视角逐一相符，正常结束、取消和关闭后分别核验进程与端口');
  } finally {await app.close();}
}
module.exports={suite,live,editor,displayed};
if(require.main===module)(async()=>{
  const args=process.argv.slice(2);
  assert(!args.length||args.length===2&&args[0]==='--local'&&Object.hasOwn(flavors,args[1]));
  const browser=await launchChromium({headless:true});
  try{if(!args.length)await suite(browser);else await live(browser,args[1]);}
  finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
