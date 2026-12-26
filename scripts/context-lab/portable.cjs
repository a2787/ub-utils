'use strict';
// OB-AI-023. Assemble a PRIVATE local file only, using pinned, user-supplied assets.
// The public replay never embeds a runtime, model or locally generated file.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {verify}=require('./vector.cjs');
const mount=require('./portable-ui.cjs');
const engine=require('./portable-model.cjs');
const digest=x=>createHash('sha256').update(x).digest('hex');
const pin={
  'bge-zh/model.onnx':'69a0b846f4f116b5e6aabf9546ea6754d02264f3211a13a1bd69b31b8040749a',
  'bge-zh/tokenizer.json':'48cea5d44424912a6fd1ea647bf4fe50b55ab8b1e5879c3275f80e339e8fae26',
  'ortweb/ort.wasm.min.js':'b8a78c408c40da65fdc8ba0846f7b2948e92a4c6d6b23cc8e4165e428ad95443',
  'ortweb/ort-wasm-simd-threaded.mjs':'30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3',
  'ortweb/ort-wasm-simd-threaded.wasm':'4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d',
  'ort_license.txt':'2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c',
  'ort_notices.txt':'143764b952fdb1a7c69ce653bfba74a7744d6a8a573bfb73e235fba356c83de3',
  'bge_license.txt':'587a673933425dbc36ec61268d3b954051b2d3ef3c9b322ede357976055ffdd5',
};
const csp=x=>"'sha256-"+createHash('sha256').update(x).digest('base64')+"'";
const stringify=x=>JSON.stringify(x).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
const escape=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

function examples() {
  const {groups}=verify();
  const specs=[['f02',0,3,'帮忙，还是添堵'],['f10',1,2,'一句双关'],['f27',1,2,'弹幕里的反话'],['f18',1,3,'模型也会看错']];
  return specs.map(([id,a,b,name])=>{
    const g=groups.find(v=>v.id===id);
    return {name,kind:g.kind,text:g.text,frames:[a,b].map(i=>{
      const {work,parent}=g.variants[i];
      return {work,parent};
    })};
  });
}

function checkHeads(heads) {
  const shapes={text:'t',nearest:'r',background:'wpc',joint:'j',fusion:'wpcrjuabdo'};
  assert.deepEqual(Object.keys(heads),Object.keys(shapes));
  const valid=v=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<1e4);
  for(const name of Object.keys(shapes)) {
    const [offset,beta]=heads[name];
    assert(heads[name].length===2 && valid(offset));
    assert.deepEqual(Object.keys(beta),[...shapes[name]]);
    for(const w of Object.values(beta)) assert(Array.isArray(w)&&w.length===512&&w.every(valid));
  }
  return heads;
}
const css=`*{box-sizing:border-box}
[hidden]{display:none!important}
:root{--bg:#fcfaf3;--green:#143e36;--red:#a33a23;--line:#cfd5c7;--muted:#55675e;--serif:Georgia,"Songti SC",STSong,SimSun,serif}
body{background:var(--bg);color:var(--green);margin:0;font:16px/1.6 system-ui,"Microsoft YaHei",sans-serif;overflow-wrap:anywhere}
main{max-width:1110px;margin:auto;padding:0 5% 2em}
header,.row,.actions{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
header{padding:17px 0;border-bottom:2px solid}
strong{font:700 24px Georgia,serif;letter-spacing:-1px}
strong:before{content:"";display:inline-block;width:13px;height:13px;border:4px double var(--red);border-radius:50%;margin-right:8px}
header small{letter-spacing:.08em}
h1,h2,p,fieldset{margin:0}
h1{font:700 clamp(30px,4.6vw,54px)/1.24 var(--serif);margin:26px 0 9px}
em,.block{color:var(--red);font-style:normal}
p,small,footer,details{color:var(--muted);font-size:14px}
button,select,input,textarea{font:inherit;color:inherit;border:1px solid var(--line);border-radius:8px;background:#fffef9;min-width:0}
button,select,summary{cursor:pointer}
button,select{min-height:42px;font-size:14px;padding:7px 14px}
button[aria-pressed="true"]{border-color:var(--green);background:#e1eddf}
button:hover,button:focus-visible{border-color:var(--green)}
:focus-visible{outline:3px solid #c38046;outline-offset:2px}
#samples{display:flex;flex-wrap:wrap;gap:7px;margin:21px 0 16px}
.actions{justify-content:flex-start}
#run{background:var(--green);border-color:var(--green);color:white;font-weight:bold;padding:11px 27px;font-size:16px}
#run:hover{background:#246c5d}
#run:disabled{opacity:.6;cursor:progress}
label{display:block;font-weight:600;font-size:14px}
textarea,input{display:block;width:100%;resize:vertical;padding:10px 13px;font-weight:400;margin-top:6px;line-height:1.5;font-size:16px}
.prompt{display:flex;gap:20px;align-items:flex-end;border-top:1px solid var(--line);padding:15px 0 21px}
.prompt label:first-child{flex:1}
#text{font:700 21px/1.3 var(--serif);border:0;border-left:4px solid var(--red);background:#f8ecdb;border-radius:0;padding:12px}
#kind{display:block;min-width:106px;padding:10px 12px;min-height:50px;margin-top:6px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-bottom:16px}
fieldset{min-width:0;padding:0 18px 18px;border:1px solid var(--line);border-radius:14px}
legend{font:700 23px var(--serif);padding:0 8px}
fieldset label{margin-top:11px}
small{font-weight:400}
#result{margin:16px 0;border-top:2px solid;padding:12px 0}
h2{font:700 24px/1.4 var(--serif)}
#note{margin:6px 0}
#status{flex:1;min-width:13em}
table{table-layout:fixed;border-collapse:collapse;width:100%;margin:12px 0}
td,th{border-bottom:1px solid var(--line);font-size:15px;text-align:center;padding:6px 3px}
tr th:first-child{text-align:left;padding-left:8px}
.main-result{background:#e1eddf;font-weight:bold}
.defer{color:#84560c}
summary{font-weight:bold;color:var(--green)}
details,footer{border-top:1px solid var(--line);padding:13px 0}
details p{margin-top:6px}
pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:320px;overflow:auto}
@media(max-width:720px){.grid{grid-template-columns:1fr}.actions{gap:6px}.prompt{display:block}.prompt label+label{margin-top:10px}.actions button,#samples button{font-size:14px;padding:7px 9px}#run{padding:9px 14px}#status{flex-basis:100%}fieldset{padding:0 13px 13px}#text{font-size:18px}td,th{font-size:14px}}
`;
function ui(script,runtime) {
  const policy="default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'; object-src 'none'; style-src "+csp(css)+"; script-src 'wasm-unsafe-eval' blob: "+csp(runtime)+' '+csp(script);
  const panel=k=>`<fieldset><legend>语境 ${k}</legend>
<label>作品或话题<textarea autocomplete="off" id="work${k}" maxlength="240" rows="2"></textarea></label>
<label id="box${k}">直接回复的上文<textarea autocomplete="off" id="parent${k}" maxlength="240" rows="3"></textarea></label></fieldset>`;
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>换句话试试 · OmniBlock</title><style>${css}</style></head>
<body><main spellcheck="false">
<header><strong>OmniBlock</strong><small>中文语境实验室　/　离线试句</small></header>
<h1>同一句话，<em>两种用意？</em></h1>
<p>换一段上文，试试看模型会不会改主意。可编辑下方所有文本，内容留在当前页面。</p>
<div id="samples" role="group" aria-label="试用合成样例"></div>
<div class="prompt">
<label>待判断的原句<input id="text" autocomplete="off" maxlength="240"></label>
<label>发言类型<select id="kind" autocomplete="off"><option value="comment">评论</option><option value="danmaku">弹幕</option><option value="post">帖子</option></select></label>
</div>
<div class="grid">${panel('A')}${panel('B')}</div>
<div class="actions"><button id="run">在本机判断</button><button id="swap">交换 A / B</button><button id="clear">清空</button>
<p id="status" role="status">正在打开本地模型文件…</p></div>
<section id="result" aria-live="polite" hidden>
<h2 id="summary"></h2><p id="note"></p>
<table><thead><tr><th scope="col">模型输入</th><th scope="col">语境 A</th><th scope="col">语境 B</th></tr></thead><tbody id="out"></tbody></table>
<p>“建议复核”只表示值得人看一眼。这里的模型可能误解反话、指代和引用，不能据此判定具体作者。</p></section>
<details><summary>怎样看懂四种判断？</summary>
<p>“只读原句”看不到背景，两边理应相同。“只读背景”遮住原句，用来检查模型能否光靠背景猜答案。“前后拼接”把背景与原句连起来读。“分路组合”同时看上文、主题和整句话的向量，比较加上背景前后的差别。各条分别计算，互不借用。</p>
<p>页面使用 BGE-small-zh-v1.5 和 464 条合成发言训练的线性分类器。示例来自独立题库，覆盖正例和误判。只分析填写的文字，看不到视频画面，不读其他弹幕。效果不能外推到真实平台。</p>
<p>运算由当前浏览器的 CPU 完成。页面不连接外部服务，不保存输入，不会影响 OmniBlock 设置或名单。请用虚构例子，避免在共享设备输入个人资料。</p></details>
<footer>OmniBlock · 本机研究版　/　不与用户脚本联动</footer>`;
}

function pack(root, headFile, destination) {
  return packModel(root,destination,tokens=>{
    const heads=checkHeads(JSON.parse(fs.readFileSync(headFile,'utf8')));
    const script='('+mount.toString()+')('+engine.toString()+','+stringify(examples())+','+stringify(heads)+','+stringify(tokens)+');';
    return {script,ui};
  });
}

// Shared byte, license and asset checks. Each application supplies its own script and shell.
function packModel(root,destination,compose) {
  assert(/\.html$/i.test(destination) && !fs.existsSync(destination),'需要未被使用的 HTML 路径');
  function asset(name) {
    const buf=fs.readFileSync(path.join(root,name));
    assert.equal(digest(buf),pin[name],name+' 摘要不符');
    return buf;
  }
  const runtime=asset('ortweb/ort.wasm.min.js').toString('utf8').replace(/\r\n?/g,'\n');
  const tokens=JSON.parse(asset('bge-zh/tokenizer.json').toString('utf8'));
  const {script:source,ui:render}=compose(tokens,engine,stringify,csp);
  const script=source.replace(/\r\n?/g,'\n');
  assert(!/<\/script/i.test(runtime) && !/<\/script/i.test(script));
  const legal=['bge_license.txt','ort_license.txt','ort_notices.txt'].map(name=>{
    return '<details><summary>'+name+'</summary><pre>'+escape(asset(name).toString('utf8'))+'</pre></details>';
  }).join('');
  const sections=[['glue','ortweb/ort-wasm-simd-threaded.mjs'],['wasm','ortweb/ort-wasm-simd-threaded.wasm'],['model','bge-zh/model.onnx']];
  for (const [,name] of sections) asset(name);
  const fd=fs.openSync(destination,'wx');
  try {
    const write=data=>fs.writeFileSync(fd,data,{encoding:'utf8'});
    write(render(script,runtime)+'<details><summary>本地组件与许可</summary><p>OmniBlock · GPL-3.0-only · github.com/a2787/ub-utils<br>BAAI/bge-small-zh-v1.5 · ONNX by Xenova · MIT<br>Microsoft ONNX Runtime Web 1.31.1 · MIT</p>'+legal+'</details></main>');
    for(const [id,name] of sections) {
      write('<script type="application/octet-stream" id="'+id+'">');
      write(asset(name).toString('base64'));
      write('</script>');
    }
    write('<script>'+runtime+'</script><script>'+script+'</script></body></html>\n');
  } finally {fs.closeSync(fd);}
}
module.exports={pack,packModel,checkHeads,examples};
if (require.main===module) {
  try {
    assert.equal(process.argv.length,5,'用法  portable.cjs <本地组件目录> <系数.json> <新的本地文件.html>');
    pack(...process.argv.slice(2));
    console.log('已在本机生成独立试句页。文件含外部组件和权重，仅作本机研究。');
  } catch(e) {
    console.error(e.code || e.message.split('\n')[0]);
    process.exitCode=1;
  }
}
