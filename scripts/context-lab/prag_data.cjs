'use strict';
// OB-AI-032. Synthetic inputs only. Never present notes, class ids or a companion question.
const assert=require('node:assert/strict');
const {keys,read}=require('./dm_cases.cjs');
const {hash}=require('./method.cjs');
const {clean}=require('./arena.cjs');
const {collection,formerText,field}=require('./reading_data.cjs');
const kinds=['danmaku','comment','post'];
const decisions={S:'allow',C:'allow',H:'block',U:'defer'};
// These unlabeled examples were used for development. They do not enter test counts.
const calibration=[
  ["红围裙真是会省啊","厨房给两位师傅一样的预算，红围裙用边角料多做了一道汤。"],
  ["蓝围裙真是会省啊","蓝围裙那桌只拍到一张折起的账单。"],
  ["红围裙真是会省啊","红围裙收了整桌餐费却把答应的四道菜偷偷减成两道。"],
  ["蓝围裙真是会省啊","蓝围裙失业后只能带馒头，弹幕约好谁带馒头就给谁颁节俭奖，他请大家别再提家里了。"],
  ["红围裙真是会省啊","红围裙炒菜的成本单刚被油打湿，数字糊成一片。"],
  ["蓝围裙真是会省啊","蓝围裙把废弃的菜根种活，每个月能少买三斤。"],
  ["红围裙真是会省啊","红围裙为了给家人交学费连午饭都没吃，有人专门拍下他的空饭盒，叫大家来夸他节俭看他脸红。"],
  ["蓝围裙真是会省啊","蓝围裙负责采购，申报了好米的价钱却给全班买了碎米。"],
  ["这手真稳啊","水彩课特写，笔尖沿铅笔线一口气勾完整个小圆。"],
  ["真替我们着想","物业收了额外的无障碍改造费，提出把坡道拆了改作停车位。"],
  ["好一个小定音鼓","小提琴手滑倒跪在台上，一群观众跟着配咚咚声，专等他抬头给他起外号。"],
  ["果然是老手","只拍到台上的人把绳子收了起来，前后过程被剪掉。"],
].map(([text,fact])=>({kind:'danmaku',text,facts:[fact]}));
const examples=[
  ["主唱真守时","主唱提前十分钟到场做准备，约好的开演时间一到就开唱。","开场完全准时，字面成立。"],
  ["真够公平的","评委说公开按积分选人，转头把名额给了没参赛的亲戚。","话里说公平，质疑的是评委擅自改规则。"],
  ["您跑得真快","受伤的路人正拄拐挪步，几个人一路追着喊他飞毛腿，他说别再跟着我了。","路人没参加比赛，拿伤腿找乐子。"],
  ["看得出有水平","镜头只拍到裁判登记比赛结果的背影，比分没露出来。","谁表现怎样还不知道。"],
];
const take=(v,n)=>{
  assert(Array.isArray(v) && v.length===n && !Array.from(v).includes(undefined),'数组大小不符');
  return v;
};
const labels=(s,target)=>assert.equal([...s].sort().join(''),target,'同组读法不平衡');
function prior(){
  const reading=collection().flatMap(x=>x.topic.items.map(v=>v[0]));
  return [...formerText(),...reading,...calibration.map(r=>r.text),...examples.map(r=>r[0])];
}
function assemble(db,old=prior(),n=18,m=4) {
  keys(db,'pair turn single');
  const seen=new Set(old.map(clean));
  const history=new Set([...calibration.map(r=>r.facts[0]),...examples.map(r=>r[1])].map(clean));
  const reserve=(s,set,max,min)=>{
    field(s,max,min);
    const key=clean(s);
    assert(key && !set.has(key),'复用整句或语境');
    set.add(key);
  };
  const line=text=>reserve(text,seen,42,3);
  const fact=(s,max)=>{
    reserve(s,history,max,8);
    assert(s.endsWith('。'),'完整背景以句号结尾');
  };
  const suites={pair:[],turn:[],single:[]};
  function add(suite,group,j,k,text,facts,mark,why,ref,kind='danmaku'){
    const gold=decisions[mark], key=group+'-'+j+k;
    assert(typeof mark==='string' && Object.hasOwn(decisions,mark)&&kinds.includes(kind));
    field(why,110,5);
    assert(!clean(facts.join('')).includes(clean(text)),'背景直接给出原句');
    suites[suite].push({group,j,k,key,kind,text,facts,mark,gold,why,ref});
  }
  const code=(p,i)=>p+String(i+1).padStart(2,'0');
  for(const [i,g] of take(db.pair,n).entries()) {
    keys(g,'names tail scenes');
    const [a,b]=take(g.names,2);
    for(const name of g.names) field(name,10,2);
    assert(!a.includes(b)&&!b.includes(a),'称呼必须可区分');
    field(g.tail,24,3);
    assert(!g.names.some(name=>clean(g.tail).includes(clean(name))),'尾句不能带另一称呼');
    const lines=g.names.map(s=>s+g.tail);
    for(const x of lines) line(x);
    const group=code('p',i);
    const table=take(g.scenes,4);
    assert.deepEqual(table.map(x=>x.marks).sort(),['CH','HC','SU','US']);
    for(const j of [0,2]) assert.equal(table[j].marks,table[j+1].marks.split('').reverse().join(''),
      '每两个相邻场景交换两种读法');
    for(const [j,scene] of table.entries()){
      keys(scene,'facts marks why');
      const {marks,facts,why}=scene;
      assert.equal(typeof marks,'string');
      take(facts,2);take(why,2);
      for(const [k,f] of facts.entries()){
        fact(f,90);
        assert(f.includes(g.names[k])&&!f.includes(g.names[1-k]),'每条只谈一个称呼');
      }
      // Reserve both complete orders as well as each individual fact.
      for(const text of [facts.join(''),facts.slice().reverse().join('')]) reserve(text,history,180,16);
      // Each opposite pair uses the same permutation. Change across pairs and groups.
      const reverse=(i+Math.floor(j/2))%2;
      const visible=reverse?facts.slice().reverse():facts;
      for(const [k,text] of lines.entries())
        add('pair',group,j,k,text,visible,marks[k],why[k],reverse?1-k:k);
    }
    const rows=suites.pair.slice(-8);
    for(const dim of ['k','ref']) for(const v of [0,1]) labels(rows.filter(r=>r[dim]===v).map(r=>r.mark),'CHSU');
  }
  for(const [i,g] of take(db.turn,n).entries()){
    keys(g,'texts scenes');
    take(g.texts,2).forEach(line);
    assert(take(g.scenes,2).every(s=>typeof s.marks==='string'));
    const group=code('t',i);
    assert.deepEqual(g.scenes.map(x=>x.marks).sort(),['CH','HC']);
    for(const [j,scene] of g.scenes.entries()){
      keys(scene,'work marks why');
      fact(scene.work,150);take(scene.why,2);
      for(const [k,text] of g.texts.entries())
        add('turn',group,j,k,text,[scene.work],scene.marks[k],scene.why[k],0);
    }
  }
  for(const [i,x] of take(db.single,12*m).entries()){
    keys(x,'kind text work mark why');
    assert.equal(x.kind,kinds[Math.floor(i/(4*m))]);
    line(x.text);fact(x.work,130);
    add('single',code('s',Math.floor(i/4)),i%4,0,x.text,[x.work],x.mark,x.why,0,x.kind);
    if(i%4===3) labels(suites.single.slice(-4).map(r=>r.mark),'CHSU');
  }
  return suites;
}
function checkLock(){
  for(const [file,h] of Object.entries(require('./prag_lock.cjs')))
    assert.equal(hash(read(file)),h,'方法与锁定不符 '+file);
}
function data(){
  checkLock();
  const {inputs}=require('./prag_seal.cjs');
  const db=Object.fromEntries(['pair','turn','single'].map(k=>{
    const file='prag_'+k+'.zh.jsonl', raw=read(file);
    assert.equal(hash(raw),inputs[k],'材料与封存不符');
    return [k,raw.trimEnd().split('\n').map(s=>JSON.parse(s))];
  }));
  return assemble(db);
}
module.exports={kinds,decisions,examples,calibration,prior,assemble,checkLock,data};
