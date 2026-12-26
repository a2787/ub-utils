'use strict';
// OB-AI-032. Only approved fields from the frozen, artificial examples reach the page.
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const {read}=require('./dm_cases.cjs');
const {data}=require('./prag_data.cjs');
const {methods,replay}=require('./prag_score.cjs');
const {hash}=require('./method.cjs');
const mount=require('./prag_ui.cjs');
const flavors=['4b','2b'], parts=['turn','pair','single'];
function project(sets,reports) {
  const page={examples:{},models:{}};
  for (const section of parts) {
    const rows=sets[section];
    assert(rows.length>0);
    page.examples[section]=rows.map(({key,group,j,k,kind,text,facts,mark,why,ref})=>
      ({key,group,j,k,kind,text,facts,mark,why,ref}));
  }
  for(const id of flavors) {
    const r=reports[id];
    assert.equal(r.model,id);
    const model=page.models[id]={total:r.total,expand:r.gate.expand};
    for(const section of parts) {
      const rows=sets[section], group=r[section], {count,items,changed,located,measures}=group;
      assert.equal(count,rows.length);
      assert.equal(items.length,count);
      const columns=methods.filter(x=>x!=='wrong'||section!=='single');
      const byMethod=Object.fromEntries(columns.map(k=>{
        const m=measures[k], {S,C,H,U}=m.byReading;
        return [k,{correct:m.outcomes.accuracy.n,exact:m.exact,
          review:[S,C,H,U].map(x=>x.review),perMark:[S,C,H,U].map(x=>[x.count,x.exact]),
          entire:m.axes?.entire?.n??null,medianMs:Math.round(m.medianUs/1000),
          opposite:m.axes?.sameScene?.n??null}];
      }));
      const answers=items.map(({key,ref,guess,actions,orders,us},i)=>{
        assert.equal(rows[i].key,key);
        assert([0,1,-1].includes(ref) && ref<rows[i].facts.length);
        const values=columns.map(k=>{
          const v=guess[k]||({allow:'allow',block:'block',defer:'defer'})[actions[k]];
          assert(['allow','block','defer','S','C','H','U','N'].includes(v));
          return [v,Math.round(us[k]/1000)];
        });
        return {ref,values,tri:orders.tri.join(''),four:orders.four.join('')};
      });
      model[section]={changed,located,byMethod,columns,answers};
    }
  }
  return page;
}
function collection(){
  const sets=data(), reports=Object.fromEntries(flavors.map(k=>[k,replay(k)]));
  assert.deepEqual(parts.map(k=>sets[k].length),[72,144,48]);
  return project(sets,reports);
}
const lf=s=>s.replace(/\r\n?/g,'\n');
const sum=x=>crypto.createHash('sha256').update(x).digest('base64');
function render(content){
  const serialized=JSON.stringify(content).replace(/</g,'\\u003c');
  const js=lf('('+mount.toString()+')('+serialized+');');
  const css=lf(read('prag.css')), body=lf(read('prag_body.html'));
  assert(!/<\/script/i.test(js) && !/<\/style/i.test(css));
  const policy="default-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; connect-src 'none'; "+
    "style-src 'sha256-"+sum(css)+"'; script-src 'sha256-"+sum(js)+"'";
  return '<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8">\n'+
    '<meta http-equiv="Content-Security-Policy" content="'+policy+'">\n'+
    '<meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta name="referrer" content="no-referrer"><title>夸奖还是反话？ · OmniBlock 语境实验室</title>\n'+
    '<style>'+css+'</style></head><body>\n'+body+'\n<script>'+js+'</script></body></html>\n';
}
const build=()=>render(collection());
module.exports={project,collection,render,build};
if(require.main===module) {
  const [verb,file,...extra]=process.argv.slice(2);
  assert(verb==='build' && /\.html$/i.test(file||'')&&!extra.length,'build 新文件.html');
  const html=build();
  fs.writeFileSync(file,html,{flag:'wx'});
  console.log('固定反话对照',Buffer.byteLength(html),'SHA-256',hash(html));
}
