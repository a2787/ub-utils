'use strict';
// OB-AI-030. 人工合成的进程、消息、PID 和文件校验。这里不启动程序或模型。
const assert=require('node:assert/strict');
const test=require('node:test');
const {EventEmitter}=require('node:events');
const {PassThrough}=require('node:stream');
const {lifecycle,quiet,run,request}=require('./studio_runner.cjs');
const {host}=require('./studio_host.cjs');
function mock() {
  const child=new EventEmitter();
  child.stdin=new PassThrough();
  child.stdout=new PassThrough();
  const controller=new AbortController();
  const log=[];
  const config={args:['-m','test','--host','127.0.0.1','--port','31337']};
  let writes=0,live=false;
  child.stdin.on('data',()=>{++writes;});
  child.kill=()=>{throw Error('unexpected');};
  const onStart=(pid,port)=>{live=true;log.push([pid,port]);};
  const ctrl=lifecycle(child,controller.signal,config,onStart,()=>live);
  const reply=line=>child.stdout.write(line);
  function finish(code) {live=false;child.emit('close',code);}
  return {child,controller,log,ctrl,reply,writes:()=>writes,finish};
}
test('未取得端口即取消不能启动，已退出子进程不会再接收提交',async()=>{
  const controller=new AbortController();
  controller.abort();
  let calls=0;
  await assert.rejects(run(null,controller.signal,()=>{++calls;}),{name:'AbortError'});
  assert.equal(calls,0);
  const a=mock();
  const wait=a.ctrl.wait();
  a.controller.abort();
  a.reply('READY\r\n');
  a.finish(0);
  await assert.rejects(wait);
  await a.ctrl.close();
  assert.equal(a.writes(),0);
});
test('仅收到隔离准备完成信号后启动一次，取消后阻断后续请求',async()=>{
  const a=mock();
  const wait=a.ctrl.wait();
  a.reply('REA');
  assert.equal(a.writes(),0);
  a.reply('DY\r\n');
  assert.equal(a.writes(),1);
  a.reply('START 1');
  a.reply('23\n');
  await wait;
  assert.deepEqual(a.log,[[123,31337]]);
  a.ctrl.check();
  a.controller.abort();
  assert(a.child.stdin.writableEnded);
  assert.throws(a.ctrl.check,{name:'AbortError'});
  a.reply('STOPPED\n');
  a.finish(0);
  await a.ctrl.close();
});
test('每次连接单独核验，同一端口旧响应、意外序号和未确认连接都不能放行',async()=>{
  const a=mock();
  a.reply('READY\nSTART 123\n');
  await a.ctrl.wait();
  const first=a.ctrl.peer(53123);
  await assert.rejects(a.ctrl.peer(53124));
  a.reply('OWN 53123\n');
  await first;
  await assert.rejects(a.ctrl.peer(-1));
  const second=a.ctrl.peer(53124);
  a.reply('OWN 53123\n');
  await assert.rejects(second);
  assert.throws(a.ctrl.check);
  a.finish(1);
  await assert.rejects(a.ctrl.close());
  const b=mock();
  b.reply('READY\nSTART 123\n');
  await b.ctrl.wait();
  const waiting=b.ctrl.peer(1234);
  b.controller.abort();
  await assert.rejects(waiting);
  b.finish(0);
  await b.ctrl.close();
});
test('回环端口被占时，即使响应兼容也不发送一字节，已核实的连接可接收原请求',async()=>{
  const http=require('node:http');
  let n=0,bytes=0,seen;
  const server=http.createServer((req,res)=>{
    ++n;
    seen=req.socket.remotePort;
    req.resume();
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end('{"status":"ok"}');
  });
  server.on('connection',s=>s.on('data',v=>{bytes+=v.length;}));
  await new Promise((r,e)=>{server.once('error',e);server.listen(0,'127.0.0.1',r);});
  const start=(kind,peer)=>request(server.address().port,'test',new AbortController().signal,kind,
    {text:'人工合成，不可发送给未核实进程'},peer);
  try {
    let deny=0;
    for(const kind of ['health','challenge','judge']) {
      await assert.rejects(start(kind,async()=>{++deny;throw Error('拒绝');}));
    }
    assert.deepEqual([deny,n,bytes],[3,0,0]);
    let verified;
    await start('judge',p=>{verified=p;});
    assert.equal(n,1);
    assert.equal(seen,verified);
    assert(bytes>0);
  } finally {await new Promise(r=>server.close(r));}
});
test('收到进程错误仍须等待 close，未证实退出前不报告成功',async()=>{
  const a=mock();
  a.reply('READY\nSTART 123\n');
  await a.ctrl.wait();
  a.child.emit('error',Error('人工合成操作失败'));
  let settled=false;
  const done=a.ctrl.close().finally(()=>{settled=true;});
  await Promise.resolve();
  assert(!settled);
  a.finish(1);
  await assert.rejects(done,{message:'guard'});
  assert(settled);
});
test('命令发出后意外断开且没有身份时不宣称已清理，锁住新任务',async()=>{
  const a=mock();
  a.reply('READY\n');
  a.finish(null);
  await assert.rejects(a.ctrl.wait());
  const app=host(()=>a.ctrl.close(),()=>{});
  const p={text:'看这里',scenes:[['左边'],['右边']]};
  assert.deepEqual(await app.run(1,p),{error:'cleanup'});
  assert.deepEqual(await app.run(2,p),{error:'cleanup'});
  assert.equal(await app.close(),false);
});
test('调试记录环境被拒，错误提示不回显正文或路径',async()=>{
  quiet({});
  for(const k of ['DEBUG','NODE_DEBUG','NODE_DEBUG_NATIVE','PWDEBUG','DEBUG_FILE','SSLKEYLOGFILE'])
    assert.throws(()=>quiet({[k]:'人工合成标记'}),{message:'debug'});
  const app=host(()=>{throw Error('人工合成标记');},()=>{});
  assert.deepEqual(await app.run(1,{text:'比比看',scenes:[['甲'],['乙']]}),{error:'model'});
  assert.equal(await app.close(),true);
});
