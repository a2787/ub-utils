'use strict';
// OB-AI-032. 人工合成。在原文件或断网页上逐项比对两种模型与三套题。
const fs=require('node:fs'), path=require('node:path');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {launchChromium}=require('./runtime.cjs');
const {collection,render}=require('../scripts/context-lab/prag_replay.cjs');
async function suite(browser,file,records=collection()){
  const url=file?pathToFileURL(path.resolve(file)).href:null;
  const html=render(records);
  if(file) assert(fs.readFileSync(file,'utf8')===html,'文件与当前源码不符');
  const p=await browser.newPage({offline:true,acceptDownloads:false,serviceWorkers:'block'});
  p.setDefaultTimeout(8000);
  const failures=[];
  const flag=key=>()=>failures.push(key);
  for(const evt of ['pageerror','crash','websocket','download','filechooser','popup','worker'])p.on(evt,flag(evt));
  p.on('console',m=>{if(m.type()==='error')failures.push('console');});
  p.on('request',r=>{if(!url||r.url()!==url)failures.push('network');});
  await p.route('**/*',r=>url&&r.request().url()===url?r.continue():r.abort());
  await p.routeWebSocket('**/*',ws=>{failures.push('ws');return ws.close();});
  try {
    if(file)await p.goto(url);
    else await p.setContent(html);
    await p.locator('.card').first().waitFor();
    const result=await p.evaluate(({examples,models})=>{
      const $=id=>document.getElementById(id), all=(s,r=document)=>[...r.querySelectorAll(s)];
      const same=(a,b,why)=>{if(a!==b)throw Error(why+' '+a+' / '+b);};
      const on=b=>b.getAttribute('aria-pressed')==='true';
      const click=id=>$(id).click();
      const select=(id,x)=>{$(id).value=String(x);$(id).dispatchEvent(new Event('change',{bubbles:true}));};
      const pick=(i,v)=>all('.card')[i].querySelector('[data-option="'+v+'"]');
      const label={S:'真心称赞',C:'反话批评',H:'借机取笑',U:'依据不足',N:'正常交流',allow:'保留',block:'请人复核',defer:'暂缓'};
      const f=v=>v.length===1?label[v]+' · '+label[({S:'allow',C:'allow',N:'allow',H:'block',U:'defer'})[v]]:label[v];
      same(all('a,img,link,iframe,form,input,script[src],object,video,audio').length,0,'纯离线');
      same($('after').hidden,true,'先独立读题');
      same($('findings').childElementCount,0,'无预先填入判断');
      same($('reset').disabled,true,'没有读者输入');
      pick(0,'C').click(); pick(1,'H').click();
      click('scene');
      same(on(pick(0,'C')),true,'同一句保留');
      same(on(pick(1,'H')),false,'同一句换场景不继承另一条');
      click('pivot');
      same(on(pick(0,'H')),true,'同场景换一句保留');
      click('line'); click('next'); click('prev');
      same(on(pick(1,'H')),true,'跨题保存');
      click('reveal');
      same(all('#findings dl')[0].querySelector('dd').textContent,label.C,'我的读法');
      pick(0,'C').click();
      same(all('#findings dl')[0].querySelector('dd').textContent,'未选择','撤回');
      click('reset');
      same(on(pick(1,'H')),false,'清空');
      same($('after').hidden,true,'清空后收起');
      let answers=0,comparisons=0,cells=0;
      for(const [part,size,scenes] of [['turn',4,2],['pair',8,4],['single',1,1]]){
        document.querySelector('button[data-set="'+part+'"]').click();
        const data=examples[part], independent=part==='single';
        same($('question').options.length,data.length/size,'题组数量');
        same($('axes').hidden,independent,'独立题不呈现配对');
        click('prev');same($('question').value,String(data.length/size-1),'上题循环');
        click('next');
        for(let i=0;i<data.length;i+=size){
          select('question',i/size);
          for(let j=0;j<scenes;j++){
            if(j)click('pivot');
            same($('after').hidden,true,'切换时独立判断');
            const start=i+j*2, rows=data.slice(start,start+(independent?1:2));
            const facts=all('#shared .facts').map(x=>x.textContent);
            same(facts.join(''),rows[0].facts.join(''),'原上文');
            click('reveal');
            for(const model of ['2b','4b']){
              select('model',model);
              const {columns,answers:list,byMethod}=models[model][part];
              const cases=all('#findings .reading');
              same(cases.length,rows.length,'单题数');
              for(const [k,r] of rows.entries()){
                const item=list[start+k], result=item.values[columns.indexOf('four')][0];
                const verdict=all('dd',cases[k]).map(x=>x.textContent);
                same(verdict[1],f(r.mark),'参考读法与处理');
                same(verdict[2],f(result),'模型读法与处理');
                same(cases[k].querySelector('.why').textContent,r.why,'解释');
                same(all('.quote')[k].textContent,r.text,'原文');
                const order=all('.orders p')[1+2*k].textContent;
                same(order.endsWith([...item.four].map(v=>label[v]).join(' / ')),true,'四次换序');
                answers++;
                for(const [a,name] of columns.entries()){
                  const cell=all('.method')[a].children[k+1];
                  const [val,cost]=item.values[a];
                  same(cell.querySelector('span').textContent.endsWith(label[val]),true,'读法 '+name);
                  same(cell.querySelector('small').textContent,cost+' 毫秒','耗时');
                  comparisons++;
                }
              }
              same($('grid').hidden,independent,'独立题不显示网格');
              if(!independent) {
                const q=all('#map button');
                same(q.length,size,'全组');
                same(q.filter(on).length,2,'高亮两侧');
                for(const [ix,t] of q.entries()){
                  const v=list[i+ix].values[columns.indexOf('four')][0];
                  same(t.lastElementChild.textContent,label[data[i+ix].mark]+' → '+label[v],'网格');
                  cells++;
                }
              }
              const tr=all('#totals tbody tr');
              same(tr.length,columns.length,'统计行数');
              for(const [a,key] of columns.entries()){
                same(tr[a].cells[1].textContent,byMethod[key].correct+'/'+data.length,'分母');
                const exact=byMethod[key].exact;
                same(tr[a].cells[2].textContent,exact===null?'—':exact+'/'+data.length,'读法分母');
              }
            }
          }
        }
        if(!independent){
          all('#map button')[0].click();same($('after').hidden,false,'全组跳转');
          click('scene');
          if(part==='pair'){
            const initial=all('.facts').map(x=>x.textContent).join('|');
            click('other');same(all('.facts').map(x=>x.textContent).join('|')!==initial,true,'换场景对');
            click('other');same(all('.facts').map(x=>x.textContent).join('|'),initial,'原场景对');
          }
          click('reveal');
        }
        if(!$('mistake').disabled) {
          click('mistake');
          same(all('#findings .match:not(.yes)').length>0,true,'找误判必须跳到读法不合的位置');
        }
      }
      return {answers,comparisons,cells};
    },records);
    for(const width of [320,360,390,501,760,781,960,1280]){
      await p.setViewportSize({width,height:821});
      const fit=await p.evaluate(()=>{
        for(const mode of document.querySelectorAll('button[data-set]')){
          mode.click();
          for(const b of [null,document.getElementById('scene')]){
            if(b&&b.closest('[hidden]'))continue;
            if(b)b.click();
            document.getElementById('reveal').click();
            document.querySelectorAll('details').forEach(el=>{el.open=true;});
            const bad=[...document.querySelectorAll('button,select,.card,.work,.reading,header,main,footer,summary,.method')].find(el=>{
              if(!el.getClientRects().length)return false;
              const a=el.getBoundingClientRect();
              return a.left<0||a.right>innerWidth+1||el.scrollWidth>el.clientWidth+2;
            });
            if(bad)return bad.id||bad.className||bad.tagName;
            if(document.documentElement.scrollWidth>innerWidth)return 'page';
          }
        }
        return '';
      });
      assert.equal(fit,'','横向溢出 '+width+' '+fit);
    }
    await p.locator('button[data-set=turn]').focus();
    await p.keyboard.press('Enter');
    await p.locator('[data-index="0"][data-option=C]').focus();
    await p.keyboard.press('Space');
    assert.equal(await p.locator('[data-index="0"][data-option=C]').getAttribute('aria-pressed'),'true');
    await p.locator('#reveal').focus();await p.keyboard.press('Enter');
    assert(await p.locator('#after').isVisible());
    if(file)assert.deepEqual(await p.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
    assert.deepEqual(failures,[]);
    const e=records.examples;
    assert.equal(result.answers,(e.turn.length+e.pair.length+e.single.length)*2);
    assert.equal(result.comparisons,(e.turn.length+e.pair.length)*26+e.single.length*24);
    console.log('PASS OB-AI-032 录制判断、问法、组合、遮盖与 8 种宽度',JSON.stringify(result));
  } finally {await p.close();}
}
module.exports={suite};
if(require.main===module)(async()=>{
  const b=await launchChromium({headless:true});
  try {await suite(b,process.argv[2]);} finally {await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
