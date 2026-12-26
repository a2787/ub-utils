/*
 * OmniBlock 文档治理门禁。
 * 检查活动文档的大小预算、内部 Markdown 链接、版本/构建同步和关键入口，
 * 防止维护流程随着迭代重新退化为一份无人能安全加载的大台账。
 * 历史归档文件不在活动文档预算内；它们只能通过索引按需读取。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(ROOT, relative), 'utf8');
const exists = (relative) => fs.existsSync(path.join(ROOT, relative));
const errors = [];

const source = read('omniblock.user.js');
const versionMatch = source.match(/@version\s+([0-9]+\.[0-9]+\.[0-9]+)/);
const buildMatch = source.match(/const\s+RUNTIME_BUILD\s*=\s*['"]([^'"]+)['"]/);
if (!versionMatch) errors.push('源码缺少 @version');
if (!buildMatch) errors.push('源码缺少 RUNTIME_BUILD');
const version = versionMatch ? versionMatch[1] : 'unknown';
const build = buildMatch ? buildMatch[1] : 'unknown';

const activeDocs = [
  ['AGENTS.md', 16],
  ['README.md', 20],
  ['docs/usage/PLATFORMS.md', 17],
  ['docs/usage/AI-AND-SYNC.md', 16],
  ['CHANGELOG.md', 24],
  ['MAINTENANCE.md', 16],
  ['docs/KNOWLEDGE_TREE.md', 12],
  ['docs/MAINTENANCE_WORKFLOW.md', 24],
  ['docs/maintenance/CURRENT.md', 24],
  ['docs/maintenance/PLAN.md', 24],
  ['docs/architecture/ARCHITECTURE.md', 24],
  ['scripts/context-lab/README.md', 16],
  ['scripts/context-lab/PROTOCOL.md', 8],
  ['scripts/context-lab/REPRESENTATION.md', 12],
  ['scripts/context-lab/BLIND.md', 8],
  ['scripts/context-lab/DANMAKU.md', 12],
  ['scripts/context-lab/TARGET.md', 12],
  ['scripts/context-lab/STUDIO.md', 8],
  ['scripts/context-lab/READING.md', 12],
  ['scripts/context-lab/PRAGMATICS.md', 12],
  ['scripts/context-lab/TIMELINE.md', 12],
  ['scripts/context-lab/ECHO.md', 12],
  ['scripts/context-lab/KIT.md', 8],
  ['scripts/context-lab/CONTRACT.md', 12],
  ['scripts/context-lab/EVENTS.md', 12],
  ['docs/maintenance/HISTORY_INDEX.md', 12],
  ['docs/changelog/INDEX.md', 12],
  [`docs/changelog/v${version}.md`, 24],
];

const decisionsDir = path.join(ROOT, 'docs', 'decisions');
if (!fs.existsSync(decisionsDir)) errors.push('缺少架构决策目录：docs/decisions');
else {
  const decisions = fs.readdirSync(decisionsDir).filter((name) => /^\d{4}-[a-z0-9-]+\.md$/i.test(name));
  if (!decisions.length) errors.push('docs/decisions 缺少 ADR');
  for (const name of decisions) activeDocs.push([`docs/decisions/${name}`, 12]);
}

for (const [relative, budgetKiB] of activeDocs) {
  if (!exists(relative)) {
    errors.push(`缺少活动文档：${relative}`);
    continue;
  }
  const bytes = Buffer.byteLength(read(relative), 'utf8');
  if (bytes > budgetKiB * 1024) {
    errors.push(`${relative} 超出 ${budgetKiB} KiB 预算（${bytes} bytes）`);
  }
  console.log(`SIZE ${relative}: ${(bytes / 1024).toFixed(1)} KiB / ${budgetKiB} KiB`);
}

const rootChangelog = exists('CHANGELOG.md') ? read('CHANGELOG.md') : '';
const current = exists('docs/maintenance/CURRENT.md') ? read('docs/maintenance/CURRENT.md') : '';
const plan = exists('docs/maintenance/PLAN.md') ? read('docs/maintenance/PLAN.md') : '';
const architecture = exists('docs/architecture/ARCHITECTURE.md') ? read('docs/architecture/ARCHITECTURE.md') : '';
const tree = exists('docs/KNOWLEDGE_TREE.md') ? read('docs/KNOWLEDGE_TREE.md') : '';
const workflow = exists('docs/MAINTENANCE_WORKFLOW.md') ? read('docs/MAINTENANCE_WORKFLOW.md') : '';
const currentVersionDoc = exists(`docs/changelog/v${version}.md`)
  ? read(`docs/changelog/v${version}.md`) : '';

const requiredTexts = [
  ['docs/KNOWLEDGE_TREE.md', tree, 'docs/MAINTENANCE_WORKFLOW.md'],
  ['docs/KNOWLEDGE_TREE.md', tree, 'docs/maintenance/PLAN.md'],
  ['docs/KNOWLEDGE_TREE.md', tree, 'docs/architecture/ARCHITECTURE.md'],
  ['docs/KNOWLEDGE_TREE.md', tree, '注意更新'],
  ['docs/KNOWLEDGE_TREE.md', tree, '文档大小'],
  ['docs/MAINTENANCE_WORKFLOW.md', workflow, '注意更新'],
  ['docs/MAINTENANCE_WORKFLOW.md', workflow, 'docs-check'],
  ['docs/MAINTENANCE_WORKFLOW.md', workflow, '历史归档'],
  ['docs/MAINTENANCE_WORKFLOW.md', workflow, 'OB-*'],
  ['MAINTENANCE.md', exists('MAINTENANCE.md') ? read('MAINTENANCE.md') : '', 'docs/maintenance/CURRENT.md'],
  ['CHANGELOG.md', rootChangelog, 'docs/changelog/INDEX.md'],
  ['CHANGELOG.md', rootChangelog, `## v${version}`],
  ['docs/maintenance/CURRENT.md', current, version],
  ['docs/maintenance/CURRENT.md', current, build],
  ['docs/maintenance/CURRENT.md', current, '当前候选源码 SHA-256'],
  ['docs/maintenance/PLAN.md', plan, '唯一的活动计划'],
  ['docs/architecture/ARCHITECTURE.md', architecture, '生命周期契约'],
  [`docs/changelog/v${version}.md`, currentVersionDoc, `# OmniBlock v${version}`],
];
for (const [file, content, expected] of requiredTexts) {
  if (!content.includes(expected)) errors.push(`${file} 缺少关键内容：${expected}`);
}

function parsePlanItems(content) {
  const headings = Array.from(content.matchAll(/^###\s+(OB-[A-Z0-9-]+)\s+—\s+[^\r\n]+$/gm));
  return headings.map((heading, index) => {
    const block = content.slice(heading.index, headings[index + 1] ? headings[index + 1].index : content.length);
    const fields = Object.create(null);
    for (const match of block.matchAll(/^-\s+([a-z][a-z-]*):\s*(.+)$/gm)) fields[match[1]] = match[2].trim();
    const checks = Array.from(block.matchAll(/^\s{2}-\s+\[([ xX])\]\s+(.+)$/gm));
    return { id: heading[1], block, fields, checks };
  });
}

function validatePlan(content) {
  const items = parsePlanItems(content);
  if (!items.length) {
    errors.push('docs/maintenance/PLAN.md 没有 OB-* 活动项');
    return;
  }
  const allowedStatuses = new Set(['proposed', 'approved', 'in_progress', 'verified', 'deferred', 'blocked', 'superseded']);
  const requiredFields = ['status', 'priority', 'scope', 'non-goals', 'dependencies', 'acceptance', 'evidence', 'next', 'updated', 'supersedes'];
  const byId = new Map();
  for (const item of items) {
    if (byId.has(item.id)) errors.push(`PLAN ID 重复：${item.id}`);
    byId.set(item.id, item);
    for (const field of requiredFields) if (!item.fields[field]) errors.push(`${item.id} 缺少字段：${field}`);
    if (item.fields.status && !allowedStatuses.has(item.fields.status)) errors.push(`${item.id} 状态非法：${item.fields.status}`);
    if (item.fields.priority && !/^P[0-3]$/.test(item.fields.priority)) errors.push(`${item.id} 优先级非法：${item.fields.priority}`);
    if (!item.checks.length) errors.push(`${item.id} 缺少可执行验收项`);
    if (item.fields.status === 'verified') {
      if (!item.fields.evidence || item.fields.evidence === 'pending') errors.push(`${item.id} 已 verified 但缺少证据`);
      if (item.checks.some((check) => check[1] === ' ')) errors.push(`${item.id} 已 verified 但仍有未勾选验收项`);
    }
    if (item.fields.status === 'blocked' && (!item.fields.evidence || item.fields.evidence === 'pending')) {
      errors.push(`${item.id} 已 blocked 但没有阻断证据`);
    }
  }

  const dependencies = new Map();
  for (const item of items) {
    const raw = item.fields.dependencies || 'none';
    const refs = raw === 'none' ? [] : raw.split(',').map((value) => value.trim()).filter(Boolean);
    dependencies.set(item.id, refs);
    for (const ref of refs) if (!byId.has(ref)) errors.push(`${item.id} 引用了不存在的依赖：${ref}`);
  }
  const visiting = new Set();
  const visited = new Set();
  function visit(id, pathIds) {
    if (visiting.has(id)) {
      errors.push(`PLAN 依赖成环：${pathIds.concat(id).join(' -> ')}`);
      return;
    }
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dependency of dependencies.get(id) || []) visit(dependency, pathIds.concat(id));
    visiting.delete(id);
    visited.add(id);
  }
  for (const id of byId.keys()) visit(id, []);
}

validatePlan(plan);

// A. README 声明的公开版本不得超前于源码 @version：公开版本是用户已能拿到的发布版，
// @version 是工作版本，两者允许不同（落后会被发布流程发现）；只拦"声明不存在的版本"。
const readme = exists('README.md') ? read('README.md') : '';
const readmeVersionMatch = readme.match(/当前公开版本为[ \t]*v?(\d+\.\d+\.\d+)/);
if (!readmeVersionMatch) {
  // 2026-11-18 由独立验证发现：此处若只 SKIP，措辞漂移（如"公开版本为"/"当前公开的版本为"）
  // 会让检查失效且门禁照样全绿，属于无信号的假绿。因此改为明确失败。
  errors.push('README.md 未找到"当前公开版本为 vX.Y.Z"声明（正则要求该措辞）：无法校验公开版本是否超前；请恢复该措辞或同步更新 test/docs-check.cjs 的正则');
} else {
  const declaredParts = readmeVersionMatch[1].split('.').map(Number);
  const sourceParts = version.split('.').map(Number);
  let ahead = false;
  for (let index = 0; index < 3; index++) {
    if (declaredParts[index] !== sourceParts[index]) {
      ahead = declaredParts[index] > sourceParts[index];
      break;
    }
  }
  if (ahead) errors.push(`README 声明的公开版本 v${readmeVersionMatch[1]} 超前于源码 @version ${version}：只描述已公开发布的用户可获取版本`);
}

// B. PLAN.md 活动区不得残留 verified：只查 ## 活动项 到下一个 ## 之间的区段，
// 已关闭项区段的 verified 是合法历史记录，不在检查范围。
const activeHeading = plan.match(/^##[ \t]+活动项[ \t]*$/m);
if (!activeHeading) {
  console.log('SKIP: PLAN.md 无 ## 活动项 区段');
} else {
  const afterHeading = plan.slice(activeHeading.index + activeHeading[0].length);
  const nextHeading = afterHeading.search(/^##[ \t]/m);
  const activeSection = nextHeading === -1 ? afterHeading : afterHeading.slice(0, nextHeading);
  const verifiedInActive = (activeSection.match(/^-[ \t]+status:[ \t]+verified[ \t]*$/gm) || []).length;
  if (verifiedInActive) {
    errors.push(`PLAN.md 活动区仍残留 ${verifiedInActive} 个 status: verified 项（AGENTS.md:94 要求已验证项移出活动正文）`);
  }
}

const snapshotMatch = current.match(/最近验证的源码快照：`([0-9a-f]{40})`/i);
if (!snapshotMatch) {
  errors.push('CURRENT 缺少 40 位最近验证源码快照');
} else {
  const ancestor = spawnSync('git', ['merge-base', '--is-ancestor', snapshotMatch[1], 'HEAD'], { cwd: ROOT });
  if (ancestor.status !== 0) errors.push(`CURRENT 源码快照不是当前 HEAD 的祖先：${snapshotMatch[1]}`);
}

// 只统一 Git 检出的 CRLF。单独的 CR、尾行及其他字符仍参与验证。
const sourceHash = crypto.createHash('sha256').update(source.replace(/\r\n/g, '\n'), 'utf8').digest('hex');
const documentedHashMatch = current.match(/当前候选源码 SHA-256：`([0-9a-f]{64})`/i);
if (!documentedHashMatch) errors.push('CURRENT 缺少当前候选源码 SHA-256');
else if (documentedHashMatch[1].toLowerCase() !== sourceHash) {
  errors.push(`CURRENT 候选源码 SHA-256 过期：文档 ${documentedHashMatch[1]}，实际 ${sourceHash}`);
}

// 原工作区一致性检查因匹配串从未出现在 CURRENT 中而恒假，2026-11-18 移除；工作区状态由维护者交接时人工核对。

function checkMarkdownLinks(relative, content) {
  const linkPattern = /\[[^\]]+\]\((<[^>]+>|[^)\s]+)(?:\s+["'][^"']*["'])?\)/g;
  let match;
  while ((match = linkPattern.exec(content))) {
    let target = match[1];
    if (target.startsWith('<') && target.endsWith('>')) target = target.slice(1, -1);
    if (/^(?:https?:|mailto:|chrome:|javascript:)/i.test(target)) continue;
    target = target.split('#', 1)[0].split('?', 1)[0];
    if (!target) continue;
    let decoded;
    try {
      decoded = decodeURIComponent(target);
    } catch (error) {
      errors.push(`${relative} 链接编码无效：${target}`);
      continue;
    }
    const resolved = path.resolve(path.dirname(path.join(ROOT, relative)), decoded);
    if (!fs.existsSync(resolved)) errors.push(`${relative} 存在断链：${target}`);
  }
}

// 历史归档区（plans/ 与 changelog/）是知识树/历史索引把 AI 路由过去追溯历史的入口：
// 归档内的断链会让历史追溯断在这里。它们不占活动文档的体积预算，但链接可用性必须
// 与活动文档同等受门禁保护。这里只按目录列 .md 文件，不做递归全仓扫描（避免误扫
// node_modules 等噪声，也保持"只检查维护文档"的定位）；目录不存在或不可读则静默跳过。
function listMarkdownInDir(relativeDir) {
  const absDir = path.join(ROOT, relativeDir);
  if (!fs.existsSync(absDir)) return [];
  let entries;
  try {
    entries = fs.readdirSync(absDir, { withFileTypes: true });
  } catch (error) {
    return [];
  }
  return entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.md'))
    .map((entry) => `${relativeDir}/${entry.name}`);
}

const archiveDocs = [
  ...listMarkdownInDir('docs/maintenance/plans'),
  ...listMarkdownInDir('docs/changelog'),
];

const linkCheckedDocs = [...activeDocs.map(([relative]) => relative), ...archiveDocs];
for (const relative of linkCheckedDocs) {
  if (exists(relative) && relative.toLowerCase().endsWith('.md')) checkMarkdownLinks(relative, read(relative));
}

if (errors.length) {
  console.error('\nDOCUMENTATION GOVERNANCE FAILED');
  for (const error of errors) console.error('- ' + error);
  process.exit(1);
}

console.log(`DOCS VERSION: ${version}`);
console.log(`DOCS BUILD: ${build}`);
console.log('RESULT: DOCUMENTATION GOVERNANCE PASSED');
