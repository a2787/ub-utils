'use strict';
// Separate lifecycle for interactive use. Leave the frozen research runner intact.
const fs=require('node:fs');
const path=require('node:path');
const net=require('node:net');
const http=require('node:http');
const crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const {setTimeout:pause}=require('node:timers/promises');
const {options,generation}=require('./runner.cjs');

function quiet(env=process.env) {
  if(['DEBUG','NODE_DEBUG','NODE_DEBUG_NATIVE','PWDEBUG','DEBUG_FILE','SSLKEYLOGFILE'].some(k=>env[k]))
    throw Error('debug');
}
function python() {
  for(const dir of (process.env.PATH||'').split(path.delimiter)) {
    if(!path.isAbsolute(dir) || /^[/\\]{2}/.test(dir) || /\\WindowsApps(?:\\|$)/i.test(dir)) continue;
    const file=path.join(dir,'python.exe');
    if(fs.statSync(file,{throwIfNoEntry:false})?.isFile()) return file;
  }
  throw Error('python');
}
const loop='127.0.0.1', endpoint='/v1/chat/completions';
function portNumber() {
  return new Promise((resolve,reject)=>{
    const s=net.createServer();
    s.once('error',reject);
    s.listen(0,loop,()=>{
      const port=s.address().port;
      s.close(e=>e?reject(e):resolve(port));
    });
  });
}
function request(port, access, signal, kind, input, peer) {
  signal.throwIfAborted();
  const health=kind==='health', infer=kind==='judge';
  const data=health?null:JSON.stringify(infer?{...generation,...input}:{});
  return new Promise((resolve,reject)=>{
    let sent=false;
    const req=http.request({
      host:loop,port,path:health?'/health':endpoint,method:health?'GET':'POST',signal,agent:false,
      headers:{...(health?{}:{Authorization:'Bearer '+(infer?access:'invalid')}),
        ...(data?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)}:{})},
    },res=>{
      if(!sent) {res.resume();reject(Error('guard'));return;}
      let raw='';
      res.setEncoding('utf8');
      res.on('data',s=>{
        raw+=s;
        if(raw.length>2000000) res.destroy(Error('size'));
      });
      res.on('error',reject);
      res.on('end',()=>{
        if(kind==='challenge') return res.statusCode===401?resolve(true):reject(Error('auth'));
        if(health && res.statusCode===503) return resolve(false);
        if(res.statusCode!==200) return reject(Error('status'));
        try {
          const value=JSON.parse(raw);
          resolve(health?value.status==='ok':value);
        } catch {reject(Error('response'));}
      });
    });
    req.once('error',reject);
    const timer=setTimeout(()=>req.destroy(Error('timeout')),infer?60000:3000);
    req.once('close',()=>{clearTimeout(timer);if(!sent) reject(Error('guard'));});
    // Keep headers, key and content buffered until the server half of THIS
    // connection belongs to the child. Do not rely on an available port or /health.
    req.once('socket',socket=>{
      const verify=async()=>{
        try {
          if(socket.remoteAddress!==loop || socket.remotePort!==port || socket.localAddress!==loop)
            throw Error('guard');
          await peer(socket.localPort);
          signal.throwIfAborted();
          if(socket.destroyed || req.destroyed || req.socket!==socket) throw Error('guard');
          sent=true;
          req.end(data);
        } catch {req.destroy(Error('guard'));}
      };
      if(socket.connecting) socket.once('connect',verify);
      else void verify();
    });
  });
}
function exists(pid) {
  try {process.kill(pid,0);return true;}
  catch(e) {return e.code!=='ESRCH';}
}
function start() {
  const env={};
  for(const k of ['SystemRoot','WINDIR','TEMP','TMP','USERPROFILE','LOCALAPPDATA','SystemDrive','LANG'])
    if(process.env[k]) env[k]=process.env[k];
  return spawn(python(),['-I','-S','-B','-X','utf8',path.join(__dirname,'studio_guard.py')],{
    cwd:__dirname,stdio:['pipe','pipe','ignore'],windowsHide:true,env,
  });
}
function lifecycle(child, signal, setup, observe=()=>{}, alive=exists) {
  let ready=false, sent=false, launched=0, stopped=false, finished=false, closing=false, fault=false;
  let complete, began, timer, pending;
  const peerDone=ok=>{
    const job=pending;
    if(!job) return;
    pending=null;
    clearTimeout(job.timer);
    if(ok) job.resolve();
    else job.reject(Error('guard'));
  };
  const end=new Promise(r=>{complete=r;});
  const launchedOrDone=new Promise(r=>{began=r;});
  const issue=()=>{fault=true;began(false);};
  const cancel=()=>{
    if(closing) return;
    closing=true;
    peerDone(false);
    began(false);
    if(!child.stdin.destroyed && !child.stdin.writableEnded) child.stdin.end();
  };
  const fail=()=>{issue();cancel();};
  child.on('error',fail);
  child.stdin.on('error',fail);
  child.stdout.on('error',fail);
  child.once('close',code=>{
    finished=true;
    peerDone(false);
    began(false);
    complete(code);
  });
  signal.addEventListener('abort',cancel,{once:true});
  if(signal.aborted) cancel();
  let output='';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data',s=>{
    output+=s;
    if(output.length>128) return fail();
    for(;;) {
      const i=output.indexOf('\n');
      if(i<0) break;
      const line=output.slice(0,i).trimEnd();
      output=output.slice(i+1);
      if(line==='READY' && !ready) {
        ready=true;
        if(!closing && !signal.aborted && !finished) {
          sent=true;
          try {child.stdin.write(JSON.stringify(setup)+'\n');} catch {fail();}
        } else cancel();
      } else if(/^START [1-9]\d{0,9}$/.test(line) && sent && !launched) {
        launched=Number(line.slice(6));
        began(true);
        try {observe(launched,Number(setup.args[5]));} catch {fail();}
      } else if(!closing && pending && line==='OWN '+pending.port) peerDone(true);
      else if(line==='STOPPED' && launched && !stopped) stopped=true;
      else fail();
    }
  });
  async function wait() {
    timer=setTimeout(fail,15000);
    try {
      if(!await launchedOrDone) throw Error('guard');
      check();
    } finally {clearTimeout(timer);}
  }
  function check() {
    signal.throwIfAborted();
    if(!launched || closing || finished || fault || !alive(launched)) throw Error('guard');
  }
  async function close() {
    signal.removeEventListener('abort',cancel);
    cancel();
    const force=setTimeout(()=>{
      if(!finished) {
        issue();
        try {child.kill('SIGKILL');} catch {issue();}
      }
    },4800);
    const deadline=setTimeout(()=>complete(null),8000);
    const code=await end;
    clearTimeout(force);
    clearTimeout(deadline);
    // A stream/kill error is not a child exit. Confirm both the actual process
    // and the guardian. Unknown startup after sending the command also fails closed.
    for(let i=0;i<30 && launched && alive(launched);++i) await pause(50);
    if(!finished || (launched && alive(launched)) || (sent && !launched && code!==1))
      throw Error('cleanup');
    if(!signal.aborted && (code!==0 || fault || !stopped)) throw Error('guard');
  }
  async function peer(port) {
    check();
    if(pending || !Number.isInteger(port) || port<1 || port>65535) throw Error('guard');
    await new Promise((resolve,reject)=>{
      pending={resolve,reject,port,timer:setTimeout(fail,2000)};
      try {child.stdin.write('PEER '+port+'\n');} catch {fail();}
    });
    check();
  }
  return {wait,check,close,peer};
}
async function run(assets, signal, work, observe) {
  quiet();
  signal.throwIfAborted();
  const port=await portNumber();
  signal.throwIfAborted();
  const access=crypto.randomBytes(24).toString('hex');
  const args=['-m',assets.model,'--host',loop,'--port',String(port),...options];
  const child=start();
  const control=lifecycle(child,signal,{server:assets.server,args,access},observe);
  const stop=()=>{if(child.exitCode===null) child.stdin.destroy();};
  process.once('exit',stop);
  try {
    await control.wait();
    const until=Date.now()+60000;
    for(;;) {
      control.check();
      if(Date.now()>=until) throw Error('timeout');
      try {
        if(await request(port,access,signal,'health',null,control.peer)) break;
      } catch(e) {
        if(!['ECONNREFUSED','ECONNRESET'].includes(e.code) && e.message!=='timeout') throw e;
      }
      await pause(250,undefined,{signal});
    }
    control.check();
    await request(port,access,signal,'challenge',null,control.peer);
    control.check();
    return await work(input=>{
      control.check();
      return request(port,access,signal,'judge',input,control.peer);
    });
  } finally {
    try {await control.close();}
    finally {process.off('exit',stop);}
  }
}
module.exports={run,lifecycle,quiet,request};
