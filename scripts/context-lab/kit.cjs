'use strict';
// OB-AI-033. Derive public pages only from the tracked renderers, never a directory of user files.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {names,pack}=require('./kit_zip.cjs');
const {hash}=require('./method.cjs');
const {read}=require('./dm_cases.cjs');
const root=path.resolve(__dirname,'../..');
const files=names.slice(1,-2);
const exact=(a,b)=>assert.equal(a,b,'文件内容或校验值不一致');
const revision=/^[0-9a-f]{40}$/;
const csp=x=>"'sha256-"+createHash('sha256').update(x).digest('base64')+"'";
const plainFile=f=>assert(fs.lstatSync(f).isFile(),'仅接受普通文件');
function source(sha){
  const git=(...args)=>execFileSync('git',args,{cwd:root,windowsHide:true,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  if(sha!==undefined) assert(revision.test(sha),'需要完整的 40 位源码提交');
  const id=git('rev-parse','--verify',(sha||'HEAD')+'^{commit}');
  assert(revision.test(id)&&(!sha||id===sha),'无效的源码版本');
  // Ignore docs and development byproducts. Do not attribute new files to an old revision.
  const match=['LICENSE','scripts/context-lab',':(exclude)scripts/context-lab/*.md'];
  const clean=git('diff','--no-ext-diff','--name-only',id,'--',...match)===''&&
    git('ls-files','--others','--exclude-standard','--',...match)==='';
  assert(clean,'实验代码、题目和录制都必须与选定的源码提交相同');
  return id;
}
function localNames(values){
  assert(Array.isArray(values)&&values.length===4);
  for(const [i,x] of values.entries()){
    assert(typeof x==='string'&&(i?/^[A-Za-z0-9][A-Za-z0-9_.-]{0,110}\.html$/:/^(?=.{1,111}$)[A-Za-z0-9][A-Za-z0-9_-]*(?:\.\d+)*$/).test(x)
      &&!x.includes('..')&&!x.endsWith('.'),'仅接受同目录的独立文件名');
  }
  assert.equal(new Set(values.map(x=>x.toLowerCase())).size,4);
  const [folder,context,reading,timeline]=values;
  return {root:folder+'/',context,reading,timeline};
}
function portal(sha,local=null){
  assert(typeof sha==='string'&&revision.test(sha));
  const css=read('kit.css');
  const vars={revision:sha,root:'',edition:local?'本机工具':'离线体验',...(local?localNames(local):{})};
  const body=read('kit_body.html').replace('{{private}}',()=>local?read('kit_local.html'):'')
    .replace(/\{\{([a-z]+)\}\}/g,(_,key)=>{assert(Object.hasOwn(vars,key));return vars[key];});
  assert(!/[\r]|<\/style/i.test(css)&&!/<script|\{\{|\}\}|[\r]/i.test(body));
  const policy="default-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; "+
    "connect-src 'none'; script-src 'none'; style-src "+csp(css);
  return '<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8">\n'+
    '<meta http-equiv="Content-Security-Policy" content="'+policy+'">\n'+
    '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">\n'+
    '<title>OmniBlock 语境实验室 · '+vars.edition+'</title><style>'+css+'</style></head>\n<body>\n'+body+'</body></html>\n';
}
function publicPages(){
  const initial=require('./index.cjs');
  return new Map([
    ['blind.html',require('./blind-ui.cjs').render(require('./blind.cjs').deck())],
    ['context.html',initial.demo(initial.verify())],
    ['danmaku.html',require('./dm_replay.cjs').build()],
    ['studio.html',require('./studio.cjs').build()],
    ['reading.html',require('./reading.cjs').render()],
    ['pragmatics.html',require('./prag_replay.cjs').build()],
    ['timeline.html',require('./timeline_replay.cjs').render()],
    ['echo.html',require('./echo_replay.cjs').render()],
  ]);
}
function audit(html,name){
  assert(typeof html==='string'&&/^<!doctype html>/i.test(html)&&!/\r|\0/.test(html),'缺少本地 HTML 或行尾不符');
  // Defense in depth, for these specific single-file renderers. Also exercise the files offline in Chromium.
  assert(!/https?:|file:|<iframe\b|<base\b|<form\b|\b(?:src|srcset)\s*=|\.gguf\b|\.onnx\b|wasm-unsafe-eval|unsafe-inline|[0-9a-z+/]{8192}|[\w]:[\\/]|\b(?:localStorage|indexedDB|sessionStorage|XMLHttpRequest|WebSocket|sendBeacon)\b|\bfetch\s*\(/i.test(html),
    '页面包含非预期的网络、模型、持久化或路径标识 '+name);
  // 'i<a.length' in an inline script is not an anchor. Its exact contents are
  // still subject to the scans above and the single-script hash check below.
  const markup=html.replace(/<script>[^]*?<\/script>/gi,'');
  const links=Array.from(markup.matchAll(/<a\b[^>]*\bhref\s*=\s*"([^"]*)"/gi),m=>m[1]);
  assert.equal((markup.match(/<a\b/gi)||[]).length,links.length);
  if(name==='index.html'){
    assert.deepEqual([...new Set(links)].sort(),files.slice().sort());
    assert(!/id="mine"|\bOpen-(?:Studio|Tone)\.cmd\b/i.test(html));
  }else{
    assert(files.includes(name)&&links.length===0,'回放不应出站或跳转');
  }
  const policy=html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/i)?.[1];
  assert(policy&&policy.includes("default-src 'none'")&&policy.includes("base-uri 'none'")&&policy.includes("form-action 'none'"));
  for(const tag of ['style','script']){
    const matches=[...html.matchAll(new RegExp('<'+tag+'>([^]*?)</'+tag+'>','gi'))];
    const n=name==='index.html'&&tag==='script'?0:1;
    assert.equal(matches.length,n);
    assert.equal((html.match(new RegExp('<'+tag+'\\b','gi'))||[]).length,n);
    const expected=n?csp(matches[0][1]):"'none'";
    assert(policy.split(/;\s*/).includes(tag+'-src '+expected),'页面摘要不一致 '+name);
  }
}
function sums(entries){
  return names.slice(0,-1).map(n=>hash(entries.get(n))+'  '+n+'\n').join('');
}
function bundle(sha,pages=publicPages()){
  const start=portal(sha);
  const entries=new Map();
  assert.deepEqual([...pages.keys()],files);
  for(const [name,html] of [['index.html',start],...pages]){
    audit(html,name);
    entries.set(name,Buffer.from(html,'utf8'));
  }
  const license=read('../../LICENSE');
  assert(license.includes('GNU GENERAL PUBLIC LICENSE')&&license.includes('Version 3, 29 June 2007'));
  entries.set('LICENSE',Buffer.from(license));
  entries.set('SHA256SUMS',Buffer.from(sums(entries)));
  const archive=pack(entries);
  return {sha,entries,archive};
}
function inspect(dir,expected){
  assert(fs.lstatSync(dir).isDirectory(),'需要实际构建目录');
  assert.deepEqual(fs.readdirSync(dir).sort(),[...names].sort());
  const entries=new Map();
  for(const name of names){
    const file=path.join(dir,name);
    plainFile(file);
    const size=fs.statSync(file).size;
    assert(size>0&&size<=8*1024*1024);
    const value=fs.readFileSync(file);
    if(expected) assert(value.equals(expected.get(name)),'与来源不一致 '+name);
    entries.set(name,value);
  }
  exact(entries.get('SHA256SUMS').toString('utf8'),sums(entries));
  const sha=entries.get('index.html').toString('utf8').match(/<code>([0-9a-f]{40})<\/code>/)?.[1];
  assert(sha&&entries.get('index.html').equals(Buffer.from(portal(sha))),'入口与来源不符');
  return {sha,entries};
}
function verify(dir,archive,after){
  const {sha,entries}=inspect(dir,after?.entries);
  const wanted=after||bundle(source(sha));
  exact(sha,wanted.sha);
  for(const name of names) assert(entries.get(name).equals(wanted.entries.get(name)),'页面内容不符 '+name);
  plainFile(archive);
  exact(fs.statSync(archive).size,wanted.archive.length);
  assert(fs.readFileSync(archive).equals(wanted.archive),'ZIP 字节与构建不一致');
  return {source:sha,files:entries.size,bytes:wanted.archive.length,sha256:hash(wanted.archive)};
}
function build(to,ref){
  const dir=path.resolve(to),archive=dir+'.zip';
  assert(!fs.lstatSync(dir,{throwIfNoEntry:false})&&!fs.lstatSync(archive,{throwIfNoEntry:false}),'只写新的目录与 ZIP');
  const all=bundle(source(ref));
  exact(source(all.sha),all.sha);
  fs.mkdirSync(dir);
  for(const [name,bytes] of all.entries) fs.writeFileSync(path.join(dir,name),bytes,{flag:'wx'});
  fs.writeFileSync(archive,all.archive,{flag:'wx'});
  return verify(dir,archive,all);
}
// Local navigation is never added to the public archive. The HTML only links to
// the three model pages. The two Windows launchers are named in plain text.
function home(file,values){
  assert(/\.html$/.test(file));
  const {root:base}=localNames(values);
  const dir=path.dirname(path.resolve(file));
  const location=path.join(dir,base);
  const {sha,entries}=inspect(location);
  const content=bundle(source(sha));
  for(const name of names) assert(entries.get(name).equals(content.entries.get(name)));
  for(const f of values.slice(1)) plainFile(path.join(dir,f));
  const html=portal(sha,values);
  fs.writeFileSync(file,html,{flag:'wx'});
  return {source:sha,bytes:Buffer.byteLength(html),sha256:hash(html)};
}
module.exports={source,files,portal,audit,publicPages,bundle,build,inspect,verify,home};
if(require.main===module){
  try{
    const [verb,a,...rest]=process.argv.slice(2);
    let summary;
    if(verb==='build'&&a&&rest.length<=1) summary=build(a,...rest);
    else if(verb==='verify'&&a&&rest.length<=1) summary=verify(a,rest[0]||path.resolve(a)+'.zip');
    else if(verb==='home'&&a&&rest.length===4) summary=home(a,rest);
    else throw Error('usage');
    console.log(JSON.stringify(summary));
  }catch(e){
    console.error('OmniBlock',e.code==='ERR_ASSERTION'?e.message.split('\n')[0]:
      '构建或核验未完成。请检查参数、已提交的完整源码和全新输出路径。','用法见 KIT.md。');
    process.exitCode=1;
  }
}
