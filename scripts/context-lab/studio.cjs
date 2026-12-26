'use strict';
// OB-AI-030. The replay is just data + a self-contained view. No web app server.
// The separate, opt-in editor lives in an offline, nonpersistent Chromium context.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {read} = require('./dm_cases.cjs');
const {hash} = require('./method.cjs');
const {data,split} = require('./target_data.cjs');
const {layout,deck} = require('./target_method.cjs');
const {parse,digest} = require('./target_score.cjs');
const {defaultDir,flavors,projection,host,local} = require('./studio_host.cjs');
const {quiet}=require('./studio_runner.cjs');
const mount = require('./studio_ui.cjs');

function project(grid, sources) {
  const rows = new Map();
  for (const item of grid) {
    const {text,j,ref,gold,why,work} = item;
    if (!rows.has(text)) rows.set(text,{text,scenes:[]});
    const {scenes} = rows.get(text);
    assert.equal(j,scenes.length);
    const q = layout(item);
    const views = Object.fromEntries(Object.keys(flavors).map(m=>[m,projection(q,sources[m])]));
    scenes.push({facts:split(work), ref, gold, why, views});
  }
  for (const r of rows.values()) assert.equal(r.scenes.length,3);
  return [...rows.values()];
}
function collection() {
  const suites=data(), jobs=deck(suites), sources={};
  const {recipe,recordings}=require('./target_seal.cjs');
  assert.equal(digest(jobs),recipe);
  for (const m of Object.keys(flavors)) {
    const raw=read('runs/target-'+m+'.jsonl');
    assert.equal(hash(raw),recordings[m]);
    sources[m]=parse(raw,jobs,m).saved;
  }
  const result=project(suites.grid,sources);
  assert.equal(result.length,54);
  return result;
}
const canonical = s=>s.replace(/\r\n?/g,'\n');
const checksum = s=>crypto.createHash('sha256').update(s).digest('base64');
function render(list, flavor=null, channel=null) {
  assert(list.length>0);
  assert((flavor===null && channel===null) ||
    (Object.hasOwn(flavors,flavor) && /^[0-9a-f]{32}$/.test(channel)));
  const args = JSON.stringify([list,flavor,channel]).replace(/</g,'\\u003c');
  const js = canonical('(' + mount.toString() + ')(...' + args + ');');
  const css=canonical(read('studio.css'));
  assert(!/<\/script/i.test(js) && !/<\/style/i.test(css));
  const policy="default-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; connect-src 'none'; "+
    "style-src 'sha256-"+checksum(css)+"'; script-src 'sha256-"+checksum(js)+"'";
  return '<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8">\n'+
    '<meta http-equiv="Content-Security-Policy" content="'+policy+'">\n'+
    '<meta name="viewport" content="width=device-width,initial-scale=1">\n'+
    '<meta name="referrer" content="no-referrer">'+
    '<title>这话在说谁？ · OmniBlock 语境实验室</title>\n<style>'+css+
    '</style></head><body>\n'+canonical(read('studio_body.html'))+'\n<script>'+js+'</script></body></html>\n';
}
const build=()=>render(collection());

// A single originless page. No external navigation, browser profile or HTTP bridge.
// Bindings must be called from the original top frame with this window's capability.
async function attach(browser, list, flavor, execute, options={}) {
  quiet();
  assert(Object.hasOwn(flavors,flavor));
  const context=await browser.newContext({offline:true,serviceWorkers:'block',acceptDownloads:false,
    viewport:options.viewport||null,locale:'zh-CN'});
  let page, service, closing=false, finish;
  const done=new Promise(resolve=>{finish=resolve;});
  function close() {
    if (!closing) {
      closing=true;
      const child=service?.close();
      void Promise.allSettled([child,context.close()]).then(([a,b])=>
        finish(a.status==='fulfilled' && a.value!==false && b.status==='fulfilled'));
    }
    return done;
  }
  try {
    await context.route('**/*',r=>r.abort());
    page=await context.newPage();
    options.beforeLoad?.(page);
    const channel=crypto.randomBytes(16).toString('hex');
    const valid=(s,k)=> !closing && !page.isClosed() && k===channel && s.page===page &&
      s.frame===page.mainFrame() && page.url()==='about:blank';
    context.on('page',extra=>{if (extra!==page) void close();});
    context.once('close',close);
    page.once('close',close);
    page.once('crash',close);
    page.on('framenavigated',()=>{void close();});
    service=host(execute,(id,n,total)=>{
      if(closing || page.isClosed()) return;
      return page.evaluate(a=>window.studioStep(...a),[id,n,total]);
    });
    await page.exposeBinding('__obCompare',(s,k,id,payload)=>
      valid(s,k) ? service.run(id,payload) : {error:'closed'});
    await page.exposeBinding('__obCancel',(s,k,id)=>valid(s,k) && service.cancel(id));
    const draw=options.render||render;
    await page.setContent(draw(list,flavor,channel));
    await page.locator('#edit').waitFor({state:'visible',timeout:8000});
    return {page,context,done,close};
  } catch (error) {
    await close();
    throw error;
  }
}
// The CLI keeps the original studio. Other bundled tools share the exact window lifecycle.
async function open(flavor, dir=defaultDir, {prepare=collection,render:draw=render,execute=local}={}) {
  quiet();
  let launchChromium, list, browser;
  try {({launchChromium}=require('../../test/runtime.cjs'));}
  catch {throw Error('runtime');}
  try {list=prepare(flavor);}
  catch {throw Error('replay');}
  try {browser=await launchChromium({headless:false,args:[
    '--disable-background-networking','--disable-sync','--disable-extensions','--disable-breakpad',
    '--disable-component-update','--disable-domain-reliability','--no-first-run',
  ]});} catch {throw Error('browser');}
  let app;
  const stop=()=>{if(app) void app.close();};
  try {
    app=await attach(browser,list,flavor,(items,signal,notify)=>
      execute(items,signal,notify,{dir,flavor,prepared:list}),{render:draw});
    process.once('SIGINT',stop);
    process.once('SIGTERM',stop);
    if(!await app.done) throw Error('cleanup');
  } finally {
    process.off('SIGINT',stop);
    process.off('SIGTERM',stop);
    await app?.close();
    await browser.close();
  }
}
async function main(args) {
  const [verb,value,dir]=args;
  if(verb==='build' && args.length===2 && /\.html$/i.test(value)) {
    const html=build();
    fs.writeFileSync(value,html,{flag:'wx'});
    console.log('已生成离线回放', Buffer.byteLength(html), 'SHA-256', hash(html));
  } else if(verb==='open' && (args.length===2 || args.length===3 && path.isAbsolute(dir)) && Object.hasOwn(flavors,value)) {
    await open(value,dir);
  } else {
    console.error('node scripts/context-lab/studio.cjs build 新文件.html | open 2b|4b [本机资源目录绝对路径]');
    process.exitCode=2;
  }
}
module.exports={project,collection,render,build,attach,open};
if (require.main===module) {
  main(process.argv.slice(2)).catch(e=>{
    const help={
      debug:'请关闭调试记录后再试。',
      runtime:'未找到可用的 playwright-core 依赖。',
      browser:'无法启动本机隔离浏览器。',
      replay:'例句或录制校验失败。',
      cleanup:'未能确认试验窗口或模型进程已退出，请核对后再试。',
    };
    console.error('OmniBlock',Object.hasOwn(help,e?.message)?help[e.message]:
      '无法启动或生成。请核对输出路径和本机资源。','详见 STUDIO.md。');
    process.exitCode=1;
  });
}
