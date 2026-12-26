'use strict';
// OB-AI-039. Replay only. No user data, model, raw logits or reading profile.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {hash}=require('./method.cjs');
const {read}=require('./dm_cases.cjs');
const {replay}=require('./echo_score.cjs');
const mount=require('./echo_ui.cjs');
const csp=s=>"'sha256-"+createHash('sha256').update(s).digest('base64')+"'";
const serialize=v=>JSON.stringify(v).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
// Authored notes use the original semantic order. Keep the sealed texts untouched
// and name the exact, stable on-screen numbers, including in the missing views.
function note(why,roles){
  const ids=roles.flatMap((role,i)=>role==='echo'||role==='core'?[i+1]:[]);
  assert(ids.length===3&&roles.includes('other'));
  return why.replace(/前面?三(?:句话|句|条)/g,ids.join('、')+' 号')
    .replace(/末句/g,(roles.indexOf('other')+1)+' 号');
}
function project({list,stats}){
  const pair=({a,b,char,cos,ab,ba,veto,links,grouped,ref})=>({a,b,char,cos,ab,ba,veto,links,grouped,ref});
  const view=({ids,pairs})=>({ids,pairs:pairs.map(pair)});
  const clips=list.map(({title,scene,lines,roles,why,views:{full,reverse,missing}})=>({
    title,scene,lines,roles,why:note(why,roles),views:{full:view(full),reverse:view(reverse),missing:missing.map(view)}
  }));
  const summary=stats.summary.map(({joint,hit,wrong,empty})=>({joint,hit,wrong,empty}));
  return {clips,summary};
}
function render(state=project(replay())){
  const body=read('echo_body.html'),css=read('echo.css');
  const {clips,summary}=state;
  assert(clips.length===36&&summary.length===6);
  const script=('('+mount+')('+serialize(clips)+','+serialize(summary)+');').replace(/\r\n?/g,'\n');
  assert(!/<\/script/i.test(script)&&!/<\/style/i.test(css)&&!/<(?:style|script|form|img|iframe|a)\b/i.test(body));
  const policy="default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'; object-src 'none'; "+
    'style-src '+csp(css)+'; script-src '+csp(script);
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">\n'+
    '<meta http-equiv="Content-Security-Policy" content="'+policy+'">\n'+
    '<meta name="viewport" content="width=device-width,initial-scale=1">\n'+
    '<title>复读与异议 · OmniBlock</title><style>'+css+'</style></head>\n'+
    '<body>'+body+'<script>'+script+'</script></body></html>\n';
}
module.exports={render,project};
if(require.main===module){
  const [file,...extra]=process.argv.slice(2);
  assert(!extra.length&&/\.html$/i.test(file),'echo_replay.cjs 新文件.html');
  const html=render();
  fs.writeFileSync(file,html,{flag:'wx'});
  console.log('复读与异议回放',Buffer.byteLength(html),'SHA-256',hash(html));
}
