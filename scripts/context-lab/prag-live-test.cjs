'use strict';
// OB-AI-037. 人工合成的映射和首项得分。无进程、无外部输入。
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {authorize}=require('./studio_host.cjs');
const {samples,prepare,jobsFor,infer,execute,render,main}=require('./prag_live.cjs');
const {question}=require('./prag_method.cjs');

const material=([text,...contexts])=>authorize({text,scenes:contexts.map(s=>s.split('。').filter(Boolean))});
const pair=material(['真难得','三角形。菱形','圆形']);
const base=[-1,-1,-1,-1];
const signal=()=>new AbortController().signal;

function answer(scores) {
  const letters=Array.from('ABCD');
  const top=letters.map((token,i)=>({token,logprob:scores[i]}));
  const content=letters[scores.indexOf(Math.max(...scores))];
  return {usage:{total_tokens:100},choices:[{message:{content},logprobs:{content:[{top_logprobs:top}]}}]};
}
test('试写为三份独立输入，各自固定四种问法，不引用另一幕或参考读法',()=>{
  for(const items of [pair,...samples.map(material)]){
    const jobs=jobsFor(items);
    assert.deepEqual(jobs.map(v=>v.length),[4,4,4]);
    for(const [j,work] of ['',items[0].work,items[1].work].entries()){
      for(let i=0;i<4;i++){
        const q=jobs[j][i];
        assert.deepEqual(q,question('danmaku',items[0].text,work,4,i));
        const item=JSON.parse(q.input.messages[1].content);
        assert.deepEqual(item,{类型:'弹幕',...(work?{主题:work}:{}),当前作者的话:items[0].text});
      }
    }
  }
  assert.throws(()=>jobsFor(pair.slice(1)));
  assert.throws(()=>jobsFor([pair[0],{...pair[1],text:'另一句话'}]));
});
test('真实映射两次逆旋，去除开发偏置后保留初选和未决',async()=>{
  const seen=[],progress=[];
  const generate=async input=>{
    seen.push(input);
    const pos=(seen.length-1)%3,offset=Math.floor((seen.length-1)/3);
    const scores=[[-1,-1,-1,-1],[-1,-1.2,-3,-4],[-3,-2,-.01,-4]][pos];
    return answer(scores.slice(offset).concat(scores.slice(0,offset)));
  };
  const got=await infer(pair,[-1,-1.5,-1.5,-1],generate,signal(),(n,total)=>progress.push([n,total]));
  assert.deepEqual(got,[
    {each:['U','U','U','U'],raw:'U',mark:'U'},
    {each:['S','S','S','S'],raw:'S',mark:'C'},
    {each:['H','H','H','H'],raw:'H',mark:'H'}
  ]);
  assert.deepEqual(progress,Array.from({length:13},(_,i)=>[i,12]));
  const views=jobsFor(pair);
  assert.deepEqual(seen,Array.from({length:12},(_,i)=>views[i%3][Math.floor(i/3)].input));
});
test('相同试句只算一次。换序偏好同一字母会被还原成不同读法',async()=>{
  let hits=0;
  const got=await infer([pair[1],pair[1]],base,async()=>{hits++;return answer([-.2,-2,-2,-2]);},signal());
  assert.equal(hits,8);
  for(const r of got) assert.deepEqual(r,{each:['S','C','H','U'],raw:'U',mark:'U'});
});
test('无部分答案、无迟到结果，取消后不发下一个请求',async()=>{
  for(const when of ['start','before','during','last']){
    const c=new AbortController();
    let hits=0;
    if(when==='start') c.abort();
    await assert.rejects(infer(pair,base,async()=>{
      hits++;
      if(when==='during') c.abort();
      return answer([-1,-2,-3,-4]);
    },c.signal,(n,total)=>{
      if(when==='before'&&!n||when==='last'&&n===total) c.abort();
    }),{name:'AbortError'});
    assert.equal(hits,({start:0,before:0,during:1,last:12})[when]);
  }
  let count=0;
  await assert.rejects(infer(pair,base,async()=>answer(++count===5?[-1,-2,-3]:base),signal()));
  assert.equal(count,5);
  await assert.rejects(infer(pair,[-1,NaN,-1,-2],()=>answer(base),signal()));
  await assert.rejects(infer(pair,base,()=>answer(base),signal(),()=>{throw Error('progress');}),/progress/);
});
test('本机窗口带脚本与样式哈希，不含权重、存储或外连。错误模型、路径、标识均拒绝',async()=>{
  const channel='a'.repeat(32);
  const page=render({flavor:'2b'},'2b',channel);
  for(const tag of ['script','style']){
    const body=page.split('<'+tag+'>')[1].split('</'+tag+'>')[0];
    assert(page.includes(tag+"-src 'sha256-"+createHash('sha256').update(body).digest('base64')+"'"));
  }
  assert(page.includes("default-src 'none'")&&page.includes("connect-src 'none'"));
  assert(!/\r|\.gguf|<form\b|https?:|localStorage|sessionStorage|indexedDB|innerHTML|fetch\(/i.test(page));
  assert.throws(()=>render({flavor:'4b'},'2b',channel));
  assert.throws(()=>render({flavor:'2b'},'2b','</script>'));
  assert.throws(()=>prepare('__proto__'));
  for(const args of [[],['open','giant'],['open','4b','.'],['build','2b']]) await assert.rejects(main(args));
  await assert.rejects(execute(pair,signal(),()=>{},{prepared:{flavor:'2b'},flavor:'2b',dir:'.'}),/^Error: assets$/);
});
