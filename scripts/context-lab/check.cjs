'use strict';
// 固定文件清单，无通配符与 shell，Windows 和 Linux 按相同顺序执行。
// 只验证合成夹具、封存记录及本地计算。不下载模型，也不连接现有浏览器。
const {spawnSync} = require('node:child_process');
const files=['lab','metrics','demo','vector','contrast','portable','representation','blind','blind-ui','blind-score','dm','target',
  'studio-host','studio-runner','studio','reading','reading-ui','prag','prag-ui','prag-live','timeline','scene','timeline-ui',
  'embed-browser','echo','echo-ui','kit-zip','kit','product','event'].map(name=>name+'-test.cjs');
files.push('echo_graph_test.cjs');
const run=spawnSync(process.execPath,['--test','--test-concurrency=1',...files],{
  cwd:__dirname,windowsHide:true,stdio:'inherit',
});
if(run.error)throw run.error;
process.exitCode=run.status??1;
