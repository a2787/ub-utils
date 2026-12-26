'use strict';
// OB-AI-037. Custom inputs stay in the isolated editor and one temporary model.
// The distribution of answers in the held-out set never enters calibration.
const assert=require('node:assert/strict');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {read}=require('./dm_cases.cjs');
const {hash}=require('./method.cjs');
const {flavors,defaultDir,verify}=require('./studio_host.cjs');
const {run,quiet}=require('./studio_runner.cjs');
const {parse,digest}=require('./target_score.cjs');
const {data}=require('./prag_data.cjs');
const {question,unpack,deck,reference,result}=require('./prag_method.cjs');
const mount=require('./prag_live_ui.cjs');
const {open}=require('./studio.cjs');

// Original, synthetic prompts for the editor. The reference set is never used as a default draft.
const samples=[
  ['您可真守时啊','售票处说好八点开门，工作人员提前摆好隔离带，钟响时就开始检票。',
    '主办人自己承诺八点开场，为了等朋友拍照让观众在门外多站了半小时。'],
  ['你可真会挑地方','领队有好几处空地可选，答应给大家遮雨，却把集合点设在了露天。',
    '突然下起大雨，没抢到座的小伙只能蹲在屋檐下。他请大家别拍了，旁人还是指着他起哄。'],
  ['太会省了吧','舞台师傅用边角料补好了老戏服，省下的钱给全组买了晚饭。',
    '只看到后台的人把收据放回口袋，镜头里没有金额。']
];
function prepare(flavor){
  assert(Object.hasOwn(flavors,flavor));
  const jobs=deck(data());
  const {recipe,recordings}=require('./prag_seal.cjs');
  assert.equal(digest(jobs),recipe);
  const raw=read('runs/prag-'+flavor+'.jsonl');
  assert.equal(hash(raw),recordings[flavor]);
  const {saved}=parse(raw,jobs,flavor);
  return {flavor,center:reference(saved).four};
}
function jobsFor(items){
  assert.equal(items.length,2);
  const text=items[0].text;
  assert.equal(text,items[1].text);
  return ['',items[0].work,items[1].work].map(context=>
    [0,1,2,3].map(i=>question('danmaku',text,context,4,i)));
}
async function infer(items,center,generate,signal,notify=()=>{}){
  signal.throwIfAborted();
  assert(Array.isArray(center)&&center.length===4&&Array.from(center).every(Number.isFinite));
  const views=jobsFor(items);
  const saved=new Map();
  // Interleave the views to reuse only the common prompt. Each request is self-contained.
  const jobs=new Map();
  for(let i=0;i<4;++i)for(const v of views)jobs.set(v[i].id,v[i]);
  try {
    await notify(0,jobs.size);
    for(const j of jobs.values()){
      signal.throwIfAborted();
      const reply=await generate(j.input);
      signal.throwIfAborted();
      const {scores}=unpack(j,reply);
      saved.set(j.id,{scores,us:0});
      await notify(saved.size,jobs.size);
    }
    signal.throwIfAborted();
    return views.map(v=>{
      const {each,raw,mark}=result(v,saved,center);
      return {each,raw,mark};
    });
  } finally {saved.clear();jobs.clear();}
}
async function execute(items,signal,notify,{dir,flavor,prepared,observe}){
  quiet();
  signal.throwIfAborted();
  assert.equal(flavor,prepared.flavor);
  let assets;
  try {assets=await verify(dir,flavor,signal);}
  catch(e){signal.throwIfAborted();throw Error(e.message==='weights'?'weights':'assets');}
  signal.throwIfAborted();
  return run(assets,signal,generate=>infer(items,prepared.center,generate,signal,notify),observe);
}
function render(prepared,flavor,channel){
  assert(Object.hasOwn(flavors,flavor)&&prepared.flavor===flavor);
  assert(/^[0-9a-f]{32}$/.test(channel));
  const args=JSON.stringify([samples,flavor,channel]).replace(/</g,'\\u003c');
  const script=('('+mount.toString()+')(...'+args+');').replace(/\r\n?/g,'\n');
  const css=read('prag_live.css');
  const csp=x=>"'sha256-"+createHash('sha256').update(x).digest('base64')+"'";
  assert(!/<\/script/i.test(script)&&!/<\/style/i.test(css));
  const policy="default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'; object-src 'none'; "+
    'style-src '+csp(css)+'; script-src '+csp(script);
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">\n'+
    '<meta http-equiv="Content-Security-Policy" content="'+policy+'">\n'+
    '<meta name="viewport" content="width=device-width,initial-scale=1">\n'+
    '<title>把同一句话放到两处 · OmniBlock</title><style>'+css+'</style></head>\n'+
    '<body>'+read('prag_live_body.html')+'<script>'+script+'</script></body></html>\n';
}
async function main(args){
  const [verb,flavor,dir]=args;
  assert(verb==='open'&&Object.hasOwn(flavors,flavor)&&(args.length===2||args.length===3&&path.isAbsolute(dir)));
  return open(flavor,dir||defaultDir,{prepare,render,execute});
}
module.exports={samples,prepare,jobsFor,infer,execute,render,main};
if(require.main===module) main(process.argv.slice(2)).catch(e=>{
  const note={
    runtime:'缺少项目的 playwright-core 依赖。',browser:'隔离浏览器未能启动。',
    debug:'请先关闭调试日志。',replay:'录制或校准文件校验失败。',
    cleanup:'无法确认本机进程已退出，请先核对。',
  };
  console.error('OmniBlock',Object.hasOwn(note,e?.message)?note[e.message]:'请核对文件与命令。',
    '用法见 PRAGMATICS.md。');
  process.exitCode=1;
});
