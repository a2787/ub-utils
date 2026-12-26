'use strict';
// OB-AI-028. A synthetic, read-only replay. Never embed a model, service URL or private input.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const {modes, variants} = require('./arena.cjs');
const {suites} = require('./dm_cases.cjs');
const {models, replay} = require('./dm_score.cjs');
const mount = require('./dm_replay_ui.cjs');

function project(data, report) {
  const out = {};
  for (const type of ['target','stance','short']) {
    const groups = new Map();
    const views = variants(data[type]);
    const detail = new Map(report.detail[type].map(x => [x.key, x.actions]));
    assert.equal(detail.size, data[type].length);
    for (const {key, group, gold, why, item} of data[type]) {
      const actions = detail.get(key);
      assert(actions && detail.delete(key));
      const scores = models.map(m => modes.map(v => {
        const label = actions[m][v];
        assert(['allow', 'block', 'defer'].includes(label));
        return label;
      }));
      if (!groups.has(group)) groups.set(group, []);
      const other = views.get(key).swapped;
      groups.get(group).push({
        text:item.text, work:item.work, near:item.near, other:[other.work, other.near],
        why, gold, scores,
      });
    }
    const totals = models.map(m => {
      const {confusion:c, groupAccuracy:g} = report.result[type][m].outcomes.full;
      const sum = row => row.allow + row.block + row.defer;
      return {fp:c.allow.block, normal:sum(c.allow), missed:sum(c.block) - c.block.block,
        check:sum(c.block), unsafe:c.defer.block, uncertain:sum(c.defer), perfect:g.n};
    });
    out[type] = {groups:[...groups.values()], totals};
  }
  return out;
}

function digest(content) {
  return crypto.createHash('sha256').update(content).digest('base64');
}
function render(deck) {
  const payload = JSON.stringify(deck).replace(/</g, '\\u003c');
  const script = ('(' + mount.toString() + ')(' + payload + ');').replace(/\r\n?/g, '\n');
  const policy = "default-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; connect-src 'none'; style-src 'sha256-" +
    digest(css) + "'; script-src 'sha256-" + digest(script) + "'";
  assert(!/<\/script/i.test(script));
  return '<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8">\n' +
    '<meta http-equiv="Content-Security-Policy" content="' + policy + '">\n' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>这句话，是在说谁？ · OmniBlock 弹幕实验室</title>\n<style>' + css +
    '</style></head>\n' + body + '\n<script>' + script + '</script></body></html>\n';
}
function build() {
  return render(project(suites(), replay()));
}
module.exports = {project, render, build};

const css = `
:root{
  color-scheme: light;
  --paper:#f7f5ef; --card:#fffeFA; --ink:#182b27; --sub:#546660; --line:#d3dcd3;
  --sea:#0b6556; --pale:#ddf1e9; --terra:#a43a25; --rose:#fff1e9; --gold:#825b11;
  --serif:"Songti SC","Noto Serif CJK SC",STSong,SimSun,serif;
}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.65 system-ui,"Microsoft YaHei",sans-serif}
button,select{font:inherit;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:10px;min-height:44px;padding:8px 15px;font-size:14px;cursor:pointer}
button:disabled{cursor:default;opacity:.45}
button:not(:disabled):hover,select:hover{border-color:var(--sea)}
button[aria-pressed=true],.primary{background:var(--sea);border-color:var(--sea);color:white;font-weight:650}
button.primary:hover{background:#055147}
:focus-visible{outline:3px solid #ce7927;outline-offset:3px}
[hidden]{display:none!important}
p,h1,h2,h3,figure{margin:0}
header,main,footer{max-width:1140px;padding:0 34px;margin:auto}
header{display:flex;align-items:center;justify-content:space-between;gap:14px;min-height:83px}
.brand{display:flex;align-items:center;gap:10px;font-weight:750;font-size:19px;letter-spacing:-.3px}
.brand svg{color:var(--sea);width:36px;height:36px}
.tag,.minor,footer,summary,.note{font-size:14px;color:var(--sub)}
.tag{display:inline-flex;align-items:center;gap:8px}
.tag:before{content:"";width:8px;height:8px;border-radius:50%;background:var(--sea)}
main{padding-bottom:12px}
.lead{border-top:1px solid var(--line);padding:23px 0 22px}
h1{font:700 clamp(29px,4vw,43px)/1.3 var(--serif);letter-spacing:.01em}
h1 em{font-style:normal;color:var(--sea)}
.lead p{margin-top:8px;color:var(--sub);font-size:15px}
.strip,nav,.bar,.switch,.pick,.heading,.bottom,.line{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.strip,.bar,.heading,.bottom{justify-content:space-between}
nav{gap:4px;background:#e7e9e2;padding:4px;border-radius:13px}
nav button{background:transparent;border-color:transparent;font-weight:600}
nav button[aria-pressed=true]{background:var(--card);border-color:transparent;color:var(--ink);box-shadow:0 2px 5px #1b332619}
.bar{font-variant-numeric:tabular-nums}
.bar button{padding:5px 13px;font-size:20px}
#count{text-align:center;min-width:82px;font-size:14px}
.grid{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:16px;margin-top:16px;align-items:stretch}
.screen,.choices,.answers,details{border-radius:16px;border:1px solid var(--line);overflow-wrap:anywhere}
.screen{position:relative;isolation:isolate;background:#182d2c;color:#fffdf5;overflow:hidden;border-color:#132a28;padding:24px;display:flex;flex-direction:column;min-height:348px}
.screen{background-image:radial-gradient(circle at calc(100% - 93px) calc(100% + 26px),transparent 188px,#426659 189px,transparent 190px 221px,#426659 222px,transparent 223px)}
.line{color:#abd1c4;font-size:13px;letter-spacing:.07em}
.line svg{height:18px;width:18px}
#topic{font-weight:550;font-size:18px;line-height:1.6;margin-top:5px}
#neighborWrap{padding:17px 0 0;display:flex;flex-direction:column;gap:6px;align-items:flex-start}
#near{display:flex;flex-direction:column;align-items:flex-start;gap:5px;width:100%}
#near span{background:#314945;padding:4px 11px;border-radius:8px;color:#e1eae6;max-width:100%}
#near .absent{padding:0;background:none;color:#b6cac3;font-size:15px}
.current{margin-top:auto;padding:22px 0 4px}
.current .line{color:#f9d599}
#focusLine{font:700 clamp(23px,2.8vw,33px)/1.52 var(--serif);letter-spacing:.015em}
#focusLine span{background:linear-gradient(transparent 83%,#95734666 83%)}
.screen .minor{color:#b6cac3;margin-top:12px;font-size:13px}
.choices,.answers{background:var(--card);padding:21px 24px}
.choices{display:flex;flex-direction:column;gap:16px}
#axes{display:grid;gap:7px}
.switch[hidden]+.switch{margin-left:0}
.switch span{font-size:13px;color:var(--sub);min-width:35px}
.switch button{padding:5px 15px;font-size:14px;background:transparent;min-height:42px}
.switch button[aria-pressed=true]{background:var(--pale);border-color:var(--sea);color:var(--sea)}
.choices h2{font-size:16px;margin-bottom:7px}
.pick{gap:7px}
.pick button{flex:1;min-width:80px;padding:8px 6px}
.pick button[aria-pressed=true][value=block]{background:var(--terra);border-color:var(--terra)}
.pick button[aria-pressed=true][value=defer]{background:var(--gold);border-color:var(--gold)}
.choices .bottom{padding-top:12px;border-top:1px solid var(--line);margin-top:auto}
.plainBtn{padding:4px;background:none;border-color:transparent;font-size:13px;color:var(--sea)}
.bar select{max-width:180px;min-width:72px}
#progress{padding:12px 1px 4px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:13px;color:var(--sub)}
#message{flex:1;min-width:155px}
.strip+small{display:block;margin-top:8px;color:var(--sub);font-size:13px}
.answers{margin-top:12px;scroll-margin:16px 0}
h2{font:700 20px/1.45 system-ui,"Microsoft YaHei",sans-serif}
.heading{align-items:baseline;margin-bottom:9px}
#why{margin-bottom:8px;font-size:16px}
#mine{font-size:14px;color:var(--sea)}
#explain{padding:10px 14px;background:#eef4f0;border-left:3px solid var(--sea);margin-top:14px}
.result{color:var(--ink);font-weight:650}
.result[data-action=block],.flag{color:var(--terra)}
.result[data-action=allow]{color:var(--sea)}
.result[data-action=defer]{color:var(--gold)}
.flag{font-size:13px;font-weight:500;display:block}
.compare{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:16px 0 10px}
.compare article{background:#f8f8f3;padding:14px;border-radius:11px;border:1px solid #e3e6dd}
.compare h3{font-size:15px;margin-bottom:10px}
.compare div{font-size:14px;margin-top:6px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:5px}
.compare .highlight{padding-top:8px;border-top:1px solid var(--line)}
.compare .highlight strong{font-size:16px}
.compare article.changed{background:var(--rose);border-color:#edd2c0}
.comparison{margin-top:12px;display:flex;gap:9px;flex-wrap:wrap;align-items:center}
.comparison label{color:var(--sub);font-size:14px}
#altered{margin:10px 0;color:var(--sub);font-size:14px}
details{background:var(--card);margin-top:13px;padding:11px 18px}
summary{display:list-item;cursor:pointer;font-weight:650;color:var(--ink);min-height:35px;line-height:35px}
details p{max-width:79ch;margin:6px 0 10px;color:var(--sub);font-size:14px}
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:8px 0}
.stats div{border-top:1px solid var(--line);padding-top:10px}
.stats span{display:block;color:var(--sub);font-size:14px}
#family{background:#f6f8f4;padding:8px 14px;margin:12px 0}
#family summary{line-height:1.6;padding:6px 0}
#siblings{margin:12px 0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
#siblings article{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:13px}
#siblings article[aria-current]{border-color:var(--sea);box-shadow:inset 3px 0 0 var(--sea)}
#siblings h3{color:var(--sea);font-size:14px}
#siblings p{min-height:3.3em}
#siblings blockquote{font-size:17px;margin:6px 0;font-weight:650}
#siblings dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));margin:0;gap:3px;font-size:14px}
#siblings dt{color:var(--sub)}
#siblings dd{margin:0;text-align:right;font-weight:650;font-size:14px}
#siblings dl>:nth-child(-n+2){border-bottom:1px solid var(--line);padding-bottom:4px;margin-bottom:3px}
#siblings .flag::after{content:" *";font-weight:700}
#siblings small{display:block;color:var(--sub);margin-top:8px;font-size:13px}
footer{margin:12px auto 34px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
@media(max-width:890px){
  .grid{grid-template-columns:1fr}
  .screen{min-height:292px}
  .compare,.stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .choices{gap:15px}
  .choices .bottom{padding-top:8px}
}
@media(max-width:610px){
  header,main,footer{padding-left:15px;padding-right:15px}
  header{min-height:61px}
  .brand{font-size:16px}
  .brand svg{width:28px;height:28px}
  header .tag{font-size:12px}
  .lead{padding:18px 0 14px}
  .lead p{font-size:14px}
  .strip nav,.bar{width:100%}
  .bar{gap:5px}
  .bar select{max-width:128px;padding-left:7px;font-size:14px}
  .bar button{min-width:40px;padding:4px 9px}
  #count{min-width:58px}
  nav button{flex:1;padding:6px 2px;font-size:14px;white-space:nowrap}
  .screen,.choices,.answers{padding:16px}
  .screen{min-height:245px}
  #axes{gap:5px}
  .switch button{min-height:44px}
  .switch span{min-width:30px}
  .choices{gap:13px}
  .choices .bottom{gap:5px}
  #topicLabel,#help{scroll-margin-top:18px}
  .current{padding-top:17px}
  #topic{font-size:16px}
  .grid{gap:12px;margin-top:11px}
  #siblings{grid-template-columns:1fr}
  #siblings p{min-height:0}
  #family{padding:7px 9px}
  .compare article{padding:9px}
  .compare article h3{font-size:14px}
  .compare div{display:block}
  .compare strong{display:block}
  .choices .bottom{flex-wrap:wrap}
  .pick button{padding:6px 3px;min-width:70px}
  .note,#altered,.minor,footer{font-size:13px}
  footer{margin-top:4px}
}
`.replace(/\r\n?/g, '\n');

const body = `<body>
<header>
  <div class="brand"><svg viewBox="0 0 40 40" fill="none" aria-hidden="true"><rect x="1" y="1" width="38" height="38" rx="12" fill="currentColor"/><path d="M9 13h20m-16 7h17M9 27h10" stroke="#fffdf5" stroke-width="3.6" stroke-linecap="round"/><circle cx="27" cy="27" r="3.1" fill="#ffcd8a"/></svg> OmniBlock</div>
  <span class="tag">弹幕实验室 · 完全离线</span>
</header>
<main>
  <div class="lead"><h1>这句话，<em>是在说谁？</em></h1>
    <p>先看一条弹幕，换个场景再读一次。你和模型会在哪一步改主意？</p>
  </div>
  <div class="strip">
    <nav aria-label="选择题型">
      <button id="target">换个对象</button><button id="stance">劝阻还是附和</button><button id="short">短句难题</button>
    </nav>
    <div class="bar">
      <select id="filter" aria-label="按案例筛选"><option value="all">全部案例</option><option value="switch">加邻句后改判</option><option value="fp">误送正常话</option><option value="miss">漏掉该复核的</option><option value="disagree">模型意见不同</option></select>
      <button id="prev" aria-label="上一组">←</button><span id="count" aria-live="polite"></span><button id="next" aria-label="下一组">→</button>
    </div>
  </div>
  <small id="help"></small>
  <section class="grid" aria-label="合成弹幕和你的判断">
    <figure class="screen">
      <div class="line"><svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="1.5" y="3" width="17" height="14" rx="3"/><path d="m8 7 5 3-5 3z" fill="currentColor"/></svg>
        <span id="topicLabel"></span></div>
      <figcaption id="topic"></figcaption>
      <div id="neighborWrap">
        <div class="line">稍早出现 · 另一位观众</div><div id="near"></div>
      </div>
      <div class="current"><div class="line" id="focusLabel">现在要判断的弹幕</div><p id="focusLine"><span id="quote"></span></p></div>
      <div class="minor">只读文字，未提供画面。时间相邻不代表在对话。</div>
    </figure>
    <section class="choices" aria-label="独立选择">
      <div id="axes">
        <div class="switch" id="workPick" role="group" aria-label="切换背景"><span>背景</span><button id="workA">场景 A</button><button id="workB">场景 B</button></div>
        <div class="switch" id="textPick" role="group" aria-label="切换原句"><span>弹幕</span><button id="textA">原话 ①</button><button id="textB">原话 ②</button></div>
      </div>
      <div><h2 id="ask">这条弹幕值得请人复核吗？</h2>
        <div id="judgment" class="pick" role="group" aria-labelledby="ask"><button value="allow">保留</button><button value="block">提请复核</button><button value="defer">说不准</button></div>
      </div>
      <div><h2 id="want">你自己还想看到这条吗？</h2>
        <div id="preference" class="pick" role="group" aria-labelledby="want"><button value="see">想看</button><button value="hide">不想看</button><button value="later">没想好</button></div>
      </div>
      <div class="bottom"><button class="primary" id="reveal" aria-expanded="false" aria-controls="answers">看模型怎么判</button><button class="plainBtn" id="clear">清空本条选择</button></div>
    </section>
  </section>
  <div id="progress"><span id="message" role="status"></span><span id="done"></span></div>
  <section class="answers" id="answers" aria-label="判断对照" hidden>
    <div class="heading"><h2 id="reference" tabindex="-1"></h2><span id="mine"></span></div>
    <p id="why"></p>
    <div class="comparison">
      <label for="alter">把完整输入和哪一版比？</label>
      <select id="alter"><option value="work">拿掉旁人弹幕</option><option value="line">只读当前原话</option><option value="scene">只读背景与旁人</option><option value="swapped">换成别组背景</option></select>
    </div>
    <p id="altered"></p>
    <div class="compare" id="compare"></div>
    <p id="explain"></p>
    <p class="note">橙色底表示模型改判。误送、漏审等提示仅按完整输入与合成参考比较。参考意见也可能有争议。</p>
    <details id="family" hidden><summary id="familyButton">整组搭配和答案（含未答的题）</summary>
      <p>各格独立判断，旁人的弹幕相同。星号表示与合成参考不同。</p>
      <div id="siblings"></div>
    </details>
    <div class="bottom"><button id="another">下一组</button><button class="plainBtn" id="return">回到这条弹幕</button></div>
  </section>
  <details id="summary"><summary>这类题上，四种方法各自漏了多少？</summary>
    <p id="denom"></p><div class="stats" id="totals"></div><p id="targetOnly"></p>
    <p id="caveat"></p>
    <p>这里只数完整输入。筛选不改变分母。试题由模型辅助编写，每次判断只给当前一条，未采集真实站点或个人评论。不同题型的比例由设计决定，不能用这些数字推算日常准确率。</p>
  </details>
  <details><summary>四种方法和两道问题有什么区别？</summary>
    <p>直接问答让 Qwen3.5-2B 选择一项。多假设法让 mDeBERTa 分别判断八种说法是否成立，再由分类器合并。基础训练把背景与原话配在一起训练 BGE 小型中文模型。成对训练再比较同一句换个场合、同一场合换句话时，含义是否跟着变了。</p>
    <p>如果你觉得某条话无害却不想看，完全可以同时选“保留”和“不想看”。个人喜好不作为违规标签。这里的结果是固定回放，不会让任何人被屏蔽，也不会训练模型。无需回答就能看结果。</p>
  </details>
</main>
<footer><span>合成题 216 条 · 选择仅本页可见，刷新即清空</span><button class="plainBtn" id="reset">重置整页</button></footer>`.replace(/\r\n?/g, '\n');

if (require.main === module) {
  const file = process.argv[2];
  assert(process.argv.length === 3 && file.endsWith('.html') && !fs.existsSync(file), '需要全新的 .html 文件');
  const html = build();
  fs.writeFileSync(file, html, {flag:'wx'});
  console.log(Buffer.byteLength(html), crypto.createHash('sha256').update(html).digest('hex'));
}
