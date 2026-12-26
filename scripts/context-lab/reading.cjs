'use strict';
// The replay carries neither the reference labels nor code to run a model.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {read}=require('./dm_cases.cjs');
const {collection}=require('./reading_data.cjs');
const {parse,sealed}=require('./reading_score.cjs');
const mount=require('./reading_ui.cjs');
const ranking=require('./reading_math.cjs');
const canonical=s=>s.replace(/\r\n?/g,'\n');
const serialize=v=>JSON.stringify(v).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
const csp=s=>"'sha256-"+createHash('sha256').update(s).digest('base64')+"'";
function records() {
  const rows=collection(),scores=parse(rows,sealed());
  return rows.map(({topic},i)=>({topic,scores:scores[i].scores}));
}
function scriptFor(list,editor='null') {
  const {validate}=ranking();
  for(const {scores,topic} of list) {
    validate(scores,topic.items.length);
    assert(topic.items.every(t=>t.length===2));
  }
  const src=canonical('('+mount+')('+ranking+','+serialize(list)+','+editor+');');
  assert(!/<\/script/i.test(src));
  return src;
}
function ui(script,runtime=null) {
  const css=read('reading.css');
  let content=read('reading_body.html');
  if(!runtime) content=content.replace(/<section id="editor"[^]*?<\/section>\n/,'');
  const policy="default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'; object-src 'none'; "+
    'style-src '+csp(css)+'; script-src '+(runtime?"'wasm-unsafe-eval' blob: "+csp(runtime)+' ':'')+csp(script);
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">\n'+
    '<meta http-equiv="Content-Security-Policy" content="'+policy+'">\n'+
    '<meta name="viewport" content="width=device-width,initial-scale=1">\n'+
    '<title>先看哪几条 · OmniBlock</title><style>'+css+'</style></head>\n'+
    '<body><main spellcheck="false">'+content;
}
function render(list=records()) {
  const script=scriptFor(list);
  return ui(script)+'</main><script>'+script+'</script></body></html>\n';
}
function build(to) {
  assert(/\.html$/i.test(to));
  fs.writeFileSync(to,render(),{flag:'wx'});
}
function privatePage(root,to) {
  const {local,parseDraft}=require('./reading_local.cjs');
  const {packModel}=require('./portable.cjs');
  const list=records();
  packModel(root,to,(tokens,engine,stringify)=>{
    const editor='('+local+')('+engine+','+stringify(tokens)+','+parseDraft+')';
    return {script:scriptFor(list,editor),ui};
  });
}
module.exports={records,render,privatePage,build};
if(require.main===module) {
  const [mode,...args]=process.argv.slice(2);
  if(mode==='build'&&args.length===1) build(args[0]);
  else if(mode==='local'&&args.length===2) privatePage(args[0],args[1]);
  else throw Error('reading.cjs build <新的.html> 或 reading.cjs local <本机组件目录> <新的.html>');
  console.log(mode==='local'?'含模型和第三方组件，仅在本机使用。':'已生成离线试读，不含模型。');
}
