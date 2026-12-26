'use strict';
// Use the full, pre-existing 029 grid and remove the indicated sentence once.
// This module does not have access to the 036 corpus or results.
const assert=require('node:assert/strict');
const {hash}=require('./method.cjs');
const {read}=require('./dm_cases.cjs');
const link=require('./target_links.cjs');
const rank=require('./reading_math.cjs');
const {characters}=rank();
const {value,first,choose,pins}=require('./timeline_math.cjs')(rank);

function sweep(rows,axis='both') {
  let best;
  for(let floor=0;floor<=(axis==='gap'?0:100000);floor+=1000)
    for(let margin=0;margin<=(axis==='level'?0:100000);margin+=1000){
      let ok=0,wrong=0;
      for(const {order,ref} of rows){
        const pick=choose(order,[floor,margin]);
        if(pick===-1) continue;
        if(pick===ref) ++ok; else ++wrong;
      }
      const points=ok-4*wrong;
      if(!best||points>best.points||(points===best.points&&wrong<best.wrong))
        best={points,floor,margin,ok,wrong};
    }
  return best;
}
function calibration(){
  const data=require('./target_data.cjs').data();
  const source=read('runs/target-links.jsonl');
  assert.equal(hash(source),require('./target_seal.cjs').recordings.links);
  link.links(data,source);
  const map=new Map(source.trimEnd().split('\n').slice(1).map(s=>JSON.parse(s)).map(r=>[r.id,r.whole]));
  const rows={meaning:[],letters:[]};
  for(const r of data.grid){
    const {id,text,parts}=link.key(r);
    const marks={meaning:map.get(id).map(value),letters:parts.map(s=>value(characters(text,s)))};
    for(const [name,m] of Object.entries(marks)){
      rows[name].push({order:first(m),ref:r.ref});
      rows[name].push({order:first(m.filter((_,i)=>i!==r.ref)),ref:-1});
    }
  }
  const table={meaning:sweep(rows.meaning),letters:sweep(rows.letters),
    level:sweep(rows.meaning,'level'),lead:sweep(rows.meaning,'gap')};
  for(const [key,row] of Object.entries(table)) assert.deepEqual([row.floor,row.margin],pins[key]);
  return table;
}
module.exports={sweep,calibration};
if(require.main===module) console.log(calibration());
