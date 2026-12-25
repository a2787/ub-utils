'use strict';
// 与 maintenance.yml 的 headless 循环同序。发布专属检查由 release.cjs 追加。
module.exports = Object.freeze([
  // 基础 22 项
  'run', 'state', 'quickblock', 'comment-manager', 'danmaku-auto', 'work-block', 'performance',
  'weibo-replay', 'userscript-product', 'adapters', 'douyin', 'sync', 'sync-server',
  'ai-screening', 'ai-prompt-system', 'ai-prompt-eval', 'ai-platforms', 'content-ai',
  'content-coverage', 'ai-autoload', 'ai-watchdog', 'probe-hygiene',
  // 差集 headless 项（Task 4.2）与 Phase 2/4 门禁
  'ui-settings', 'dark-mode', 'rule-manager', 'rule-samples', 'ai-auto-gate', 'ai-batch',
  'ai-bridge', 'ai-context', 'ai-eval', 'ai-fact-integration', 'ai-retrieval', 'code-health',
  // gateway-smoke 需要 Docker Linux 引擎，按计划记 blocked，不阻塞当前 userscript 发布；
  // test/runtime.cjs 是共享夹具库，不是独立测试；Health 覆盖在 quickblock HEALTH-1/2。
]);
