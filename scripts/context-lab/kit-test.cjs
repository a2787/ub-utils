'use strict';
// OB-AI-033. 人工合成。拒绝夹带试写链接、附加页和篡改内容。
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {createHash}=require('node:crypto');
const {names}=require('./kit_zip.cjs');
const {files,portal,audit,bundle,source}=require('./kit.cjs');
const sha='b'.repeat(40), local=['Example','Context.html','Reading.html','Time.html'];
const links=raw=>Array.from(raw.matchAll(/<a [^>]*href="([^"]+)"/gi),m=>m[1]);
function page(){
  const {render}=require('./blind-ui.cjs');
  return render(require('./blind.cjs').deck());
}
test('公开首页只有内部链接，不会运行脚本，不显示启动器或盲读答案',()=>{
  const raw=portal(sha);
  audit(raw,'index.html');
  assert(raw.includes(sha)&&raw.includes('先做一卷'));
  assert.deepEqual([...new Set(links(raw))].sort(),files.slice().sort());
  assert.deepEqual(links(raw).slice(0,2),['blind.html','pragmatics.html']);
  assert(!/\.cmd|<script|本机专用|\.gguf|\.onnx|<form|github\.com\/.*\.git\b|localStorage|\.jsonl\b/.test(raw));
  assert.doesNotMatch(raw,/\{\{[a-z]+\}\}/);
  assert.equal(raw,portal(sha));
  for(const x of ['a','a'.repeat(41),'X'.repeat(40),'</body>','--help',{}])assert.throws(()=>portal(x));
  for(const x of ['--help',sha+'~1','HEAD'])assert.throws(()=>source(x));
});
test('私有入口只加本机页面，命令为纯文字，不能填脚本、网络地址或父目录',()=>{
  const raw=portal(sha,local);
  assert(raw.includes('本机专用')&&raw.includes('Open-Tone.cmd')&&raw.includes('Open-Studio.cmd'));
  assert.deepEqual(links(raw),[...links(portal(sha)).map(l=>'Example/'+l),...local.slice(1).reverse()]);
  assert(!/<script|<form|https?:|\.gguf|\.onnx|file:|localStorage|sessionStorage/i.test(raw));
  assert.throws(()=>audit(raw,'index.html'));
  for(const x of ['','.', '..','../', 'domain/a.html','//name','script.cmd','x?.html','a..html','e/','c:\\work.html','"><script>']){
    assert.throws(()=>portal(sha,[x,...local.slice(1)]));
    assert.throws(()=>portal(sha,[...local.slice(0,3),x]));
  }
  assert.throws(()=>portal(sha,local.slice(1)));
  assert.throws(()=>portal(sha,[...local.slice(0,3),'reading.html']));
});
test('公开页审计核对内联摘要、固定链接和本地数据边界',()=>{
  const raw=page();
  audit(raw,'blind.html');
  const inject=value=>raw.replace('</body>',()=>value+'</body>');
  for(const s of ['<script>run()</script>','<script src="p"></script>','<img src="x">','<IFRAME>',
    '<a href="//example.invalid">next</a>','<a href="local.html">local</a>',
    'C:\\Private','file:///','disabled.onnx','B'.repeat(9500),'sessionStorage','fetch (','\r']){
    assert.throws(()=>audit(inject(s),'blind.html'));
  }
  assert.throws(()=>audit(raw.replace('<script>','<script> '),'blind.html'));
  assert.throws(()=>audit(raw.replace('<style>','<style> '),'blind.html'));
  assert.throws(()=>audit(raw.replace("default-src 'none'","default-src *"),'blind.html'));
  const start=portal(sha);
  assert.throws(()=>audit(start.replace('studio.html','studio-private.html'),'index.html'));
  assert.throws(()=>audit(start.replace('studio.html','blind.html'),'index.html'));
});
test('源码内的小于号不作为网页链接，实际锚点和脱离标签的内容仍拒绝',()=>{
  const add=stmt=>{
    const raw=page(),script=raw.match(/<script>([^]*?)<\/script>/i)[1];
    const h=s=>createHash('sha256').update(s).digest('base64');
    const next=stmt+'\n'+script;
    return raw.replace(h(script),h(next)).replace(script,()=>next);
  };
  const clean=add('function compare(i,a){return i<a.length && i<a[0] && i<a }');
  assert.doesNotThrow(()=>audit(clean,'timeline.html'));
  for(const mark of ['<a>','<a/>','<A href=abc>','<a\nhref="x">','<a\tid="here">']){
    assert.throws(()=>audit(clean.replace('</body>',mark+'</a></body>'),'timeline.html'));
  }
  assert.throws(()=>audit(add('</script><a href="x"><script>'),'timeline.html'));
  assert.throws(()=>audit(add('fetch("x");'),'timeline.html'));
});
test('只允许八种回放文件，十份 LF 摘要与内容逐字节相符，源码版本不同可区分',()=>{
  const raw=page();
  // Use a small, public renderer for every entry so no inference or external fixture is needed.
  const mock=new Map(files.map(f=>[f,raw]));
  const a=bundle(sha,mock),b=bundle(sha,mock);
  assert.deepEqual([...a.entries.keys()],names);
  const sums=names.slice(0,-1).map(f=>{
    const x=a.entries.get(f);
    assert(!x.includes(13));
    return createHash('sha256').update(x).digest('hex')+'  '+f+'\n';
  }).join('');
  assert.equal(a.entries.get('SHA256SUMS').toString('ascii'),sums);
  assert(a.archive.equals(b.archive));
  assert(!a.archive.equals(bundle('a'.repeat(40),mock).archive));
  assert(!a.archive.includes(Buffer.from('Open-Tone.cmd')));
  assert.throws(()=>bundle(sha,new Map([...mock,['secret.txt','extra']])));
  assert.throws(()=>bundle(sha,new Map([...mock].slice(1))));
  assert.throws(()=>bundle(sha,new Map(mock).set('studio.html',raw+'\0')));
});
