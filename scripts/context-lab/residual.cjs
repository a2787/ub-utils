'use strict';
// OB-AI-024. 同一条发言的三个视图。独立判断不能使用同组另一条信息。
const {query,interpret,hash} = require('./method.cjs');
const fs=require('node:fs');

function views(item) {
  return {
    full:query(item,'context'),
    text:query(item,'text'),
    background:query({...item,text:'……'},'context'),
  };
}

function decide(item,lookup) {
  const inputs=views(item);
  const [full,text,background]=Object.values(inputs).map(s=>interpret(lookup(hash(s))));
  const evidence=full.contrast - .25*text.contrast - .75*background.contrast;
  // 低于阈值没有新增审核依据。保留原先的不确定，不能据此宣称内容无害。
  const action = threshold=>evidence>threshold ? 'block' : full.decision==='defer'?'defer':'allow';
  return {
    pred:{text:text.decision,background:background.decision,full:full.decision,
      residual:action(.75),conservative:action(1.25)},
    evidence,
  };
}
const methodHash=hash(fs.readFileSync(__filename,'utf8').replace(/\r\n/g,'\n'));
module.exports={views,decide,methodHash};
