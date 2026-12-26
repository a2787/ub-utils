'use strict';
// OB-AI-030. Independent private inference. The only service is a temporary, local,
// authenticated llama.cpp subprocess. User input is never a command, URL or file.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {layout, choose, unpack} = require('./target_method.cjs');
const {interpret} = require('./method.cjs');
const {sha} = require('./target_score.cjs');
const {say} = require('./target_data.cjs');
const {run:serve,quiet} = require('./studio_runner.cjs');
const pins = require('./studio_assets.cjs');
const root = path.resolve(__dirname,'../..');
const defaultDir = path.join(root,'out','context-work','local');
const flavors = {'2b':'Qwen3.5-2B-Q4_K_M.gguf','4b':'Qwen3.5-4B-Q4_K_M.gguf'};
const stop = code => {throw new Error(code);};
const active = s => {if (s.aborted) stop('cancelled');};
const digest = async (file,signal) => {
  const hash=createHash('sha256');
  for await (const chunk of fs.createReadStream(file,{signal})) hash.update(chunk);
  return hash.digest('hex');
};
function simpleName(p) {
  if (!path.isAbsolute(p) || /^[/\\]{2}/.test(p)) stop('assets');
  return p;
}
async function verify(dir, flavor, signal) {
  if (!Object.hasOwn(flavors,flavor) || process.platform !== 'win32' || process.arch !== 'x64') stop('assets');
  const base = simpleName(fs.realpathSync(simpleName(dir)));
  const location = path.join(base,'llama-b13712');
  const server = path.join(location,'llama-server.exe');
  const model = path.join(base,flavors[flavor]);
  const files = fs.readdirSync(location,{withFileTypes:true});
  for(const entry of files) {
    if (/\.dll$/i.test(entry.name) && !Object.hasOwn(pins,entry.name)) stop('assets');
  }
  for (const [file,pin] of Object.entries(pins)) {
    const filePath = path.join(location,file);
    if (fs.realpathSync(filePath)!==filePath || !fs.lstatSync(filePath).isFile() || await digest(filePath,signal)!==pin) stop('assets');
  }
  if (fs.realpathSync(model)!==model || !fs.lstatSync(model).isFile() || await digest(model,signal)!==sha[flavor])
    stop('weights');
  return {model,server,flavor};
}
function authorize(payload) {
  if (!payload || typeof payload!=='object' || Array.isArray(payload) ||
    Object.keys(payload).sort().join(' ')!=='scenes text') stop('input');
  const {text,scenes}=payload;
  const line=(s,n)=>typeof s==='string' && s.trim()===s && s.length>0 && s.length<=n &&
    !/[\p{Cc}\p{Cs}\p{Cf}\p{Zl}\p{Zp}]/u.test(s) && /[\p{L}\p{N}\p{S}]/u.test(s);
  if (!line(text,80) || !Array.isArray(scenes) || scenes.length!==2) stop('input');
  const results=[];
  for (const parts of scenes) {
    if (!Array.isArray(parts) || parts.length<1 || parts.length>3) stop('input');
    for (const s of parts) if (!line(s,95) || s.includes('。')) stop('input');
    if (new Set(parts).size!==parts.length) stop('input');
    results.push({text,work:say(parts)});
  }
  return results;
}
function projection(q, saved) {
  const {pointers,ref,routed} = choose(q,k=>saved.get(k));
  const verdict = v => interpret(saved.get(v.id).scores).decision;
  return {pointers,ref,routed,each:q.each.map(verdict),full:verdict(q.full),line:verdict(q.line)};
}
async function infer(items, generate, signal, progress=()=>{}) {
  active(signal);
  const sides=items.map(layout);
  const jobs = new Map();
  for (const {point,each,full,line} of sides) {
    for (const j of [line,full,...each,...point]) jobs.set(j.id,j);
  }
  const saved=new Map();
  try {
    await progress(0,jobs.size);
    for(const j of jobs.values()) {
      active(signal);
      const result=await generate(j.input);
      active(signal);
      saved.set(j.id,unpack(j,result));
      await progress(saved.size,jobs.size);
    }
    active(signal);
    return sides.map(q=>projection(q,saved));
  } finally {
    jobs.clear();
    saved.clear();
  }
}
async function local(items, signal, progress, settings) {
  active(signal);
  quiet();
  let assets;
  try { assets=await verify(settings.dir,settings.flavor,signal); }
  catch(e) {active(signal);stop(e.message==='weights'?'weights':'assets');}
  active(signal);
  return serve(assets,signal,generate=>infer(items,generate,signal,progress),settings.observe);
}
// At most one job. Cancel releases the idle slot only after its child has stopped.
function host(execute, notify, limit=8000) {
  let current=null, closed=false, unconfirmed=false, last=0;
  const error = issue => ({error:issue});
  function run(id, payload) {
    if (unconfirmed) return error('cleanup');
    if (closed || !Number.isSafeInteger(id) || id<=last) return error('closed');
    if (current) return error('busy');
    let items;
    try {items=authorize(payload);} catch {return error('input');}
    const task={id,token:new AbortController()};
    current=task;
    last=id;
    const signal=task.token.signal;
    task.promise=(async()=>{
      try {
        await Promise.resolve();
        active(signal);
        const result=await execute(items,signal,(done,total)=>{
          if(closed || signal.aborted || current!==task) return;
          // A paused renderer must not hold the model open. Cancellation unblocks
          // the running job even if the Playwright call never settles.
          let abort,timeout;
          const stop=new Promise((resolve,reject)=>{
            abort=resolve;
            signal.addEventListener('abort',abort,{once:true});
            timeout=setTimeout(()=>reject(Error('progress')),limit);
          });
          const cleanup=()=>{
            clearTimeout(timeout);
            signal.removeEventListener('abort',abort);
          };
          try {return Promise.race([stop,notify(id,done,total)]).finally(cleanup);}
          catch (error) {cleanup();throw error;}
        });
        return closed || signal.aborted ? error('cancelled') : {result};
      } catch(e) {
        if(e?.message==='cleanup') {unconfirmed=true;return error('cleanup');}
        if(signal.aborted || closed) return error('cancelled');
        return error(['python','debug','weights','assets','guard'].includes(e?.message)?e.message:'model');
      } finally {
        items=null;
        if(current===task) current=null;
      }
    })();
    return task.promise;
  }
  function cancel(id) {
    if(!current || id!==current.id) return false;
    current.token.abort();
    return true;
  }
  async function close() {
    closed=true;
    if(current) {current.token.abort(); await current.promise;}
    return !unconfirmed;
  }
  return {run,cancel,close};
}
module.exports={defaultDir,flavors,verify,authorize,projection,infer,local,host};
