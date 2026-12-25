'use strict';
// 只启动用户明确指定的本机程序。独立子进程、随机本机端口和临时访问凭证。
// 不接收远程 URL，不下载模型，也不读取浏览器数据或已有服务配置。
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {spawn} = require('node:child_process');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const sleep = require('node:timers/promises').setTimeout;

function freePort() {
  return new Promise((resolve,reject) => {
    const s = net.createServer();
    s.once('error',reject);
    s.listen(0,'127.0.0.1',()=>{
      const {port} = s.address();
      s.close(()=>resolve(port));
    });
  });
}

async function fileHash(file) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

function asset(name) {
  const file = process.env[name];
  if (!file || !path.isAbsolute(file) || /^[/\\]{2}/.test(file) || !fs.statSync(file,{throwIfNoEntry:false})?.isFile())
    throw Error('请将 '+name+' 设为可信本机文件的绝对路径');
  return file;
}

function send(port, key, uri, body, timeout=60000) {
  return new Promise((resolve,reject)=>{
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({
      host:'127.0.0.1', port, path:uri, method:data?'POST':'GET', agent:false,
      headers:{'Content-Type':'application/json', Authorization:'Bearer '+key,
        ...(data ? {'Content-Length':Buffer.byteLength(data)} : {})},
    }, response=>{
      let raw = '';
      response.setEncoding('utf8');
      response.on('data',chunk=>{
        raw += chunk;
        if (raw.length > 2000000) response.destroy(Error('本机响应过大'));
      });
      response.on('error',reject);
      response.on('end',()=>{
        if (response.statusCode!==200) return reject(Error('本机推理 HTTP '+response.statusCode));
        try {resolve(JSON.parse(raw));} catch {reject(Error('本机响应不是 JSON'));}
      });
    });
    req.on('error',reject);
    req.setTimeout(timeout,()=>req.destroy(Error('本机推理超时')));
    req.end(data);
  });
}

const options = ['-ngl','0','-t','3','-tb','3','--parallel','1','-c','2048','-b','256','-ub','128',
  '--offline','--no-webui','--no-slots','--no-warmup','--cache-ram','0',
  '--no-repack','--reasoning','off','--no-context-shift','--prio','-1','--alias','context-lab'];
const generation = {model:'context-lab',temperature:0,seed:42,stream:false,cache_prompt:true,
  chat_template_kwargs:{enable_thinking:false}};

async function withModel(fn, {productFixture=false, embeddingMode=false}={}) {
  if (productFixture && embeddingMode) throw Error('一个进程只能选择一种任务');
  const exe = asset('OB_LLAMA_SERVER'), model = asset('OB_GGUF');
  const sha = await fileHash(model);
  const port = await freePort();
  const key = crypto.randomBytes(24).toString('hex');
  const env = {LLAMA_API_KEY:key};
  for (const name of ['SystemRoot','WINDIR','TMP','TEMP','LOCALAPPDATA','USERPROFILE','HOME','SystemDrive','LANG'])
    if (process.env[name]) env[name] = process.env[name];
  // 完整 userscript 的双消息比单标签题长。独立的协议测试需要足够窗口和本机离线录制时间。
  const settings = [...options];
  if (productFixture) settings[settings.indexOf('-c')+1]='4096';
  if (embeddingMode) {
    settings.push('--embedding','--pooling','last');
    for (const key of ['-c','-b','-ub']) settings[settings.indexOf(key)+1]='512';
  }
  const endpoint=embeddingMode ? '/v1/embeddings' : '/v1/chat/completions';
  const args = ['-m',model,'--host','127.0.0.1','--port',String(port),...settings];
  const child = spawn(exe,args,{cwd:path.dirname(exe),env,windowsHide:true,stdio:'ignore'});
  let ended = false, interrupted = false;
  const done = new Promise(resolve=>{
    const finish = ()=>{ ended = true; resolve(); };
    child.once('exit',finish);
    child.once('error',finish);
  });
  const stop = ()=>{ if (!ended) child.kill(); };
  const onStop = ()=>{ interrupted=true; stop(); process.exitCode=130; };
  process.once('SIGINT',onStop);
  process.once('SIGTERM',onStop);
  process.once('exit',stop);
  try {
    let ready = false;
    for (let i=0;i<180 && !ended && !interrupted;i++) {
      try {
        if ((await send(port,key,'/health',null,1500)).status==='ok') { ready=true; break; }
      } catch (e) {
        if (!/ECONNREFUSED|503|超时|ECONNRESET/.test(e.message)) throw e;
      }
      await sleep(350);
    }
    if (!ready || ended || interrupted) throw Error('本机模型启动失败，请检查版本、内存和文件');
    // 确认私有端点已启用鉴权，防止意外连到同端口的其他服务。
    try {
      await send(port,'invalid',endpoint,{},2000);
      throw Error('本机鉴权未生效');
    } catch (e) {
      if (!/HTTP 401$/.test(e.message)) throw e;
    }
    try {os.setPriority(child.pid,os.constants.priority.PRIORITY_BELOW_NORMAL);}
    catch { /* llama-server 仍以 --prio -1 运行。 */ }
    const generate = input=>{
      if (ended || interrupted) throw Error('本机推理已停止');
      if (embeddingMode) {
        if (typeof input!=='string' || !input.trim()) throw Error('一次只接受一段非空文本');
        return send(port,key,endpoint,{model:generation.model,input,encoding_format:'float'},60000);
      }
      return send(port,key,endpoint,{...generation,...input},productFixture ? 300000 : 60000);
    };
    return await fn({sha,generate});
  } finally {
    stop();
    const timer = setTimeout(()=>{ if (!ended) child.kill('SIGKILL'); },3000);
    await done;
    clearTimeout(timer);
    process.off('SIGINT',onStop);
    process.off('SIGTERM',onStop);
    process.off('exit',stop);
  }
}
module.exports = {withModel, options, generation};
