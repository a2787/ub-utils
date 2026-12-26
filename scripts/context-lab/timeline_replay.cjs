'use strict';
// Viewer for the fixed 036/038 recordings. Custom sentences never reach this module.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {read}=require('./dm_cases.cjs');
const {hash}=require('./method.cjs');
const {data}=require('./scene_data.cjs');
const {deck}=require('./scene_method.cjs');
const {parse,digest}=require('./target_score.cjs');
const {sample,report,source}=require('./scene_score.cjs');
const base=require('./timeline_score.cjs');
const ranking=require('./reading_math.cjs');
const alignment=require('./timeline_math.cjs');
const mount=require('./timeline_ui.cjs');
const models=['4b','2b'];
function project(sets,results,semantic){
  const list=[],summaries=[];
  for(const [batch,rows] of Object.entries(sets)){
    const {values}=base.parse(rows,semantic[batch]);
    const {table:reference}=base.evaluate(rows,semantic[batch]);
    const work=Object.fromEntries(models.map(model=>{
      const map=results[model];
      return [model,rows.map(c=>sample(c,values,id=>map.get(id)))];
    }));
    const stats={reference};
    for(const model of models){
      const {table,cost,shifts,pass,vsOriginal,vsMeaning}=report(work[model]);
      assert.deepEqual(table.meaning,reference.meaning);
      stats[model]={table,cost,shifts,pass,vsOriginal,vsMeaning};
    }
    summaries.push(stats);
    for(const [i,clip] of rows.entries()){
      const {title,lines,scenes,why}=clip;
      const views=base.cases(clip,values).map(({j,kind,scores},k)=>{
        const readings={};
        for(const key of models){
          const row=work[key][i][k];
          assert.equal(row.j,j);
          assert.equal(row.kind,kind);
          const {original,detail}=row.o;
          readings[key]=[original,detail].map(v=>v.orders);
          for(const a of readings[key])
            assert(a.length===3&&a.every(x=>Number.isInteger(x)&&x>=-1&&x<=2));
        }
        return {scores,readings};
      });
      list.push({title,lines,scenes,why,views});
    }
  }
  return {list,summaries};
}
function collection(){
  const sets=data(),jobs=deck(sets);
  assert.deepEqual(Object.keys(sets),['prior','fresh']);
  assert.equal(digest(jobs),require('./scene_seal.cjs').recipe);
  const results=Object.fromEntries(models.map(m=>[m,parse(source(m),jobs,m).saved]));
  return project(sets,results,{prior:base.recording(),fresh:source('links')});
}
const normalized=s=>s.replace(/\r\n?/g,'\n');
const escape=x=>JSON.stringify(x).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
const csp=s=>"'sha256-"+createHash('sha256').update(s).digest('base64')+"'";
function scriptFor(state,tools='null'){
  const code=normalized('('+mount+')('+escape(state)+','+ranking+','+alignment+','+tools+');');
  assert(!/<\/script/i.test(code));
  return code;
}
function shell(code,runtime=null){
  const css=read('timeline.css');
  let body=read('timeline_body.html');
  if(!runtime) body=body.replace(/<section id="editor"[^]*?<\/section>\n/,'');
  assert(!/<\/style/i.test(css));
  const policy="default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'; object-src 'none'; "+
    'style-src '+csp(css)+'; script-src '+(runtime?"'wasm-unsafe-eval' blob: "+csp(runtime)+' ':'')+csp(code);
  return '<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8">\n'+
    '<meta http-equiv="Content-Security-Policy" content="'+policy+'">\n'+
    '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">\n'+
    '<title>弹幕在说哪一幕？ · OmniBlock</title><style>'+css+'</style></head>\n<body><main spellcheck="false">'+body;
}
function render(state=collection()){
  const js=scriptFor(state);
  return shell(js)+'</main><script>'+js+'</script></body></html>\n';
}
function privatePage(root,to){
  const {local,parseDraft}=require('./timeline_local.cjs');
  const embed=require('./embed_browser.cjs');
  const {packModel}=require('./portable.cjs');
  const state=collection();
  packModel(root,to,(tokens,engine,stringify)=>{
    const editor='('+local+')(('+embed+')('+engine+','+stringify(tokens)+'),'+parseDraft+')';
    return {script:scriptFor(state,editor),ui:shell};
  });
}
module.exports={project,collection,scriptFor,render,privatePage};
if(require.main===module){
  const [verb,...args]=process.argv.slice(2);
  if(verb==='build'&&args.length===1&&/\.html$/i.test(args[0])){
    const html=render();
    fs.writeFileSync(args[0],html,{flag:'wx'});
    console.log('时间线合成回放',Buffer.byteLength(html),'SHA-256',hash(html));
  } else if(verb==='local'&&args.length===2){
    privatePage(...args);
    console.log('已生成单机页面。含本机模型与组件，仅供本机使用。');
  } else throw Error('timeline_replay.cjs build <新的.html> 或 local <本机组件目录> <新的.html>');
}
