'use strict';
// OB-AI-030. Explicit local check, only artificial inputs (人工合成).
// No active PID, fixed port, profile or command is accepted from the user.
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const {fork}=require('node:child_process');
const {setTimeout:pause}=require('node:timers/promises');
const {local,defaultDir,authorize}=require('../scripts/context-lab/studio_host.cjs');
const {quiet}=require('../scripts/context-lab/studio_runner.cjs');
const cases=authorize({text:'木雕的翅膀还没装好',scenes:[['木雕仍在上漆'],['展示架上的木雕已经完工']]});

async function interrupted(flavor,phase) {
  const {released}=require('./context-studio.cjs');
  let resolve, reject, started;
  const signal=new Promise((yes,no)=>{resolve=yes;reject=no;});
  // Only this private fork can be stopped. Never accept a PID as input.
  const proc=fork(__filename,['child',flavor,phase],{silent:true,windowsHide:true});
  let bytes=0;
  for(const s of [proc.stdout,proc.stderr]) s.on('data',chunk=>{bytes+=chunk.length;});
  proc.once('message',r=>{
    started=r;
    if(phase!=='exit' && !proc.kill('SIGKILL')) reject(Error('fork'));
  });
  proc.once('error',reject);
  proc.once('close',(code,killed)=>resolve({code,killed}));
  const {code,killed}=await signal;
  assert.equal(bytes,0,'测试子进程不应产生输出');
  if(phase==='exit') assert.equal(code,86,'独立宿主没有在预期阶段退出');
  else assert.equal(killed,'SIGKILL','强制退出未触发');
  assert(started);
  const deadline=Date.now()+12000;
  for(;;) {
    try {await released(started);break;}
    catch(e) {if(Date.now()>deadline) throw e;}
    await pause(150);
  }
  console.log('PASS OB-AI-030',flavor,phase,'宿主退出后，模型 PID 消失，原回环端口可用');
}
async function parentGone(flavor,phase) {
  const ac=new AbortController();
  const timer=setTimeout(()=>ac.abort(),150000);
  let session,requests=0;
  const send=http.request;
  http.request=function(options,...args) {
    assert.equal(options.host,'127.0.0.1');
    assert.equal(options.port,session.port);
    assert(['/health','/v1/chat/completions'].includes(options.path));
    ++requests;
    return send.call(this,options,...args);
  };
  const observe=(pid,port)=>{
    session={pid,port};
    if(phase==='load') process.send(session);
  };
  try {
    await local(cases,ac.signal,async n=>{
      if(n===1 && phase!=='load') {
        assert(requests>=3 && session);
        await new Promise(()=>{
          if(phase==='exit') process.send(session,()=>process.exit(86));
          else process.send(session);
        });
      }
    },{dir:defaultDir,flavor,observe});
  } finally {
    http.request=send;
    clearTimeout(timer);
  }
}
async function checkAborts(flavor) {
  const {released}=require('./context-studio.cjs');
  let active, starts=0, reads=0;
  const real=fs.createReadStream;
  const ac=new AbortController();
  try {
    fs.createReadStream=function(file,...args) {
      const stream=real.call(this,file,...args);
      if(file.endsWith('.gguf')) stream.once('data',()=>{++reads;ac.abort();});
      return stream;
    };
    await assert.rejects(local(cases,ac.signal,()=>{},{
      dir:defaultDir,flavor,observe(){++starts;},
    }),{message:'cancelled'});
  } finally {fs.createReadStream=real;}
  assert.equal(reads,1,'应在权重核对期间取消');
  assert.equal(starts,0);
  const ab=new AbortController();
  const observe=(pid,port)=>{active={pid,port};++starts;ab.abort();};
  let notifications=0;
  await assert.rejects(local(cases,ab.signal,()=>{++notifications;},{dir:defaultDir,flavor,observe}));
  assert.equal(starts,1);
  assert.equal(notifications,0,'启动中取消不该进入试句');
  await released(active);
  console.log('PASS OB-AI-030',flavor,'校验权重时取消零启动，加载中取消零推理并确认释放');
}

if(require.main===module) (async()=>{
  quiet();
  const [mode,flavor,phase]=process.argv.slice(2);
  assert.equal(process.platform,'win32');
  assert(['2b','4b'].includes(flavor));
  if(mode==='child' && process.send && ['exit','load','active'].includes(phase)) return parentGone(flavor,phase);
  assert.equal(process.argv.length,4);
  assert.equal(mode,'--local');
  await checkAborts(flavor);
  for(const step of ['exit','load','active']) await interrupted(flavor,step);
})().catch(e=>{
  if(!process.send) console.error(e.name,String(e.message).split('\n')[0].slice(0,120));
  process.exitCode=1;
});
