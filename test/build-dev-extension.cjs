/* 从当前 userscript 生成专用调试 Chrome 使用的临时 MV3 扩展。
 * 生成目录 test/_dev-extension/ 已加入 .gitignore，不进入发布物。
 * 运行：node test/build-dev-extension.cjs
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SOURCE_PATH = path.join(ROOT, 'omniblock.user.js');
const PRODUCT_MODE = process.argv.includes('--product') || process.env.OMNIBLOCK_EXTENSION_PRODUCT === '1';
const OUTPUT_DIR = PRODUCT_MODE ? path.join(ROOT, 'dist', 'extension') : path.join(ROOT, 'test', '_dev-extension');
const source = fs.readFileSync(SOURCE_PATH, 'utf8');
const version = (source.match(/\/\/\s*@version\s+([\d.]+)/) || [])[1];
const build = (source.match(/const RUNTIME_BUILD\s*=\s*['"]([^'"]+)['"]/) || [])[1];
const bridgeSecret = crypto.randomBytes(32).toString('hex');
if (!version || !build) throw new Error('无法从 userscript 读取 @version/RUNTIME_BUILD');

const matches = [
  // userscript 的通配匹配覆盖作者页、播放器子域和移动站；开发扩展必须
  // 逐平台镜像这些边界，否则“新页面自动加载”会只对首页偶然成立。
  'https://bilibili.com/*', 'https://*.bilibili.com/*',
  'https://douyin.com/*', 'https://*.douyin.com/*',
  'https://weibo.com/*', 'https://*.weibo.com/*',
  'https://m.weibo.cn/*',
  'https://zhihu.com/*', 'https://*.zhihu.com/*',
  'https://tieba.baidu.com/*',
  'https://x.com/*', 'https://*.x.com/*',
  'https://twitter.com/*', 'https://*.twitter.com/*',
];

// 隔离世界负责 chrome.storage/跨域只读请求；主世界负责与平台页面共享
// fetch/XHR 原型和 DOM 运行环境，等存储快照就绪后再执行 userscript。
const manifest = {
  manifest_version: 3,
  name: PRODUCT_MODE ? 'OmniBlock' : 'OmniBlock development runtime',
  version,
  description: PRODUCT_MODE
    ? 'Cross-device local content filtering with optional encrypted account sync.'
    : 'Local-only development runtime for OmniBlock browser validation.',
  permissions: ['storage'],
  background: { service_worker: 'bridge-service-worker.js' },
  host_permissions: [
    'https://raw.githubusercontent.com/*',
    'https://api.bilibili.com/*',
    'http://localhost/*',
    'http://127.0.0.1/*',
    'http://[::1]/*',
  ],
  ...(PRODUCT_MODE ? {
    action: { default_popup: 'popup.html', default_title: 'OmniBlock 设置' },
    options_page: 'options.html',
    optional_host_permissions: ['https://*/*'],
  } : {}),
  content_scripts: [
    { matches, js: ['bridge-isolated.js'], run_at: 'document_start' },
    { matches, js: ['runtime-main.js'], run_at: 'document_start', world: 'MAIN' },
  ],
};

// Shared by all three isolated template scopes. Positions are 1-based, not chronological.
function isAllowedAINear(item, input) {
  const near = item.near;
  if (near === undefined) return true;
  if (item.kind !== 'danmaku' || !Array.isArray(near) || near.length < 1 || near.length > 2
    || new Set(near).size !== near.length) return false;

  const defaults = input.contextCatalog?.defaults;
  function anchor(entry) {
    if (entry?.kind !== 'danmaku') return null;
    const context = entry.context;
    const workId = context?.workId ?? defaults?.workId;
    const partId = context?.partId ?? defaults?.partId;
    const time = Array.isArray(context) ? context : context?.time;
    const [ms, segment] = Array.isArray(time) ? time : [time?.progressMs, time?.segmentIndex];
    if (typeof workId !== 'string' || typeof partId !== 'string'
      || !Number.isFinite(ms) || !Number.isInteger(segment) || segment < 1) return null;
    return { workId, partId, ms, segment };
  }

  const target = anchor(item);
  if (!target) return false;
  let previous = -Infinity;
  for (const position of near) {
    if (!Number.isInteger(position) || position < 1 || position > input.items.length) return false;
    const source = input.items[position - 1];
    if (source === item) return false;
    const ref = anchor(source);
    if (!ref || ref.workId !== target.workId || ref.partId !== target.partId
      || ref.segment !== target.segment || ref.ms < previous
      || target.ms - ref.ms < 1 || target.ms - ref.ms > 6000) return false;
    previous = ref.ms;
  }
  return true;
}

const isolatedBridge = String.raw`(() => {
  'use strict';
  const CHANNEL = '__OMNIBLOCK_EXTENSION_GM_V1__';
  const BRIDGE_SECRET = '__OB_BRIDGE_SECRET__';
  const SOURCE = 'omniblock-isolated';
  const EXPECTED_SOURCE = 'omniblock-main';
  const MAX_VALUE_CHARS = 4 * 1024 * 1024;
  // OB-BRIDGE-001：ready 快照分块参数。单信封 ready-response 在白名单总量超过
  // 主世界 verifyEnvelope 的 8MiB 上限（MAX_VALUE_CHARS*2）时会被永久拒收
  // （2026-09-12 起六平台 degraded 的 H1 根因），这里把整个快照序列化后按
  // 2MiB 分块发送，主世界聚齐再就绪；每条信封仍受同一 8MiB 校验保护。
  const READY_CHUNK_CHARS = 2 * 1024 * 1024;
  const MAX_READY_CHUNKS = 64;
  const MAX_RESPONSE_CHARS = 2 * 1024 * 1024;
  const MAX_AI_REQUEST_CHARS = 256 * 1024;
  const MAX_AI_REQUEST_TIMEOUT_MS = 60000;
  const AI_CONTENT_TYPES = new Set(['comment', 'danmaku', 'video', 'answer', 'post', 'pin', 'column', 'tweet', 'thread', 'question', 'content']);
  const ownWrites = new Map();
  // OB-STORE-001 双层防御（隔离侧）：只有主世界确认收到存储快照（ready-ack）
  // 之后，'set'/'remove' 才可信。degraded（ready 从未完成）时主世界永远不发
  // ready-ack，这里对写入一律拒绝——即使上层误调用也不能把空态写进 chrome.storage。
  let mainReadySeen = false;
  let gatedWrites = 0;
  const encoder = new TextEncoder();
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  const importKey = subtle && subtle.importKey.bind(subtle);
  const signHmac = subtle && subtle.sign.bind(subtle);
  const verifyHmac = subtle && subtle.verify.bind(subtle);
  const postWindow = window.postMessage.bind(window);
  let outgoingSequence = 0;
  let incomingSequence = 0;
  let postChain = Promise.resolve();
  let receiveChain = Promise.resolve();

  const keyBytes = Uint8Array.from(BRIDGE_SECRET.match(/../g) || [], (value) => parseInt(value, 16));
  const keyPromise = importKey
    ? importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
    : Promise.reject(new Error('WebCrypto unavailable'));

  function decodeMac(value) {
    try {
      const binary = atob(String(value || ''));
      return Uint8Array.from(binary, (character) => character.charCodeAt(0));
    } catch (error) { return new Uint8Array(); }
  }
  function encodeMac(value) {
    return btoa(Array.from(new Uint8Array(value), (byte) => String.fromCharCode(byte)).join(''));
  }
  async function signedEnvelope(message) {
    const sequence = ++outgoingSequence;
    const payload = JSON.stringify(message);
    const input = SOURCE + '|' + sequence + '|' + payload;
    const key = await keyPromise;
    const mac = await signHmac('HMAC', key, encoder.encode(input));
    return { channel: CHANNEL, source: SOURCE, sequence, payload, mac: encodeMac(mac) };
  }
  async function verifyEnvelope(envelope) {
    if (!envelope || envelope.channel !== CHANNEL || envelope.source !== EXPECTED_SOURCE
      || !Number.isSafeInteger(envelope.sequence) || envelope.sequence <= incomingSequence
      || typeof envelope.payload !== 'string' || envelope.payload.length > MAX_VALUE_CHARS * 2) return null;
    const input = EXPECTED_SOURCE + '|' + envelope.sequence + '|' + envelope.payload;
    const key = await keyPromise;
    const valid = await verifyHmac('HMAC', key, decodeMac(envelope.mac), encoder.encode(input));
    if (!valid) return null;
    incomingSequence = envelope.sequence;
    try { return JSON.parse(envelope.payload); } catch (error) { return null; }
  }

  function post(message) {
    postChain = postChain.catch(() => {}).then(async () => {
      const envelope = await signedEnvelope(message);
      postWindow(envelope, location.origin);
      return true;
    }).catch(() => false);
    return postChain;
  }
  function isAllowedStorageKey(key) {
    const value = String(key || '');
    return value === 'omniblock:data:v1' || value === 'omniblock:backup:v1'
      || value === 'omniblock:ai-prompt-profile:v1' || value === 'omniblock:ai-feedback:v1'
      || value === 'omniblock:events:index:v1'
      || /^omniblock:events:v1:\d{4}-\d{2}-\d{2}$/.test(value);
  }
  function allowedStorageValues(values) {
    const out = {};
    for (const key of Object.keys(values || {})) if (isAllowedStorageKey(key)) out[key] = values[key];
    return out;
  }
  function normalizeAllowedUrl(value) {
    try {
      const url = new URL(String(value || ''));
      if (url.protocol !== 'https:' || url.username || url.password || url.hash) return '';
      if (url.hostname === 'raw.githubusercontent.com'
        && url.pathname === '/a2787/ub-utils/master/omniblock.user.js' && !url.search) return url.href;
      if (url.hostname === 'api.bilibili.com' && url.pathname === '/x/web-interface/card') {
        if (Array.from(url.searchParams.keys()).some((key) => key !== 'type' && key !== 'mid')) return '';
        if (url.searchParams.get('type') !== 'json' || !/^\d{1,20}$/.test(url.searchParams.get('mid') || '')) return '';
        return url.href;
      }
    } catch (error) {}
    return '';
  }
  function normalizeLoopbackAIUrl(value) {
    try {
      const url = new URL(String(value || ''));
      if (url.protocol !== 'http:' || url.username || url.password || url.hash
        || !['localhost', '127.0.0.1', '[::1]'].includes(String(url.hostname || '').toLowerCase())) return '';
      url.search = '';
      url.hash = '';
      return url.href;
    } catch (error) { return ''; }
  }
  function normalizeDirectAIUrl(value) {
    try {
      const url = new URL(String(value || ''));
      const host = String(url.hostname || '').toLowerCase();
      const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(host);
      if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))
        || url.username || url.password || url.hash) return '';
      url.search = '';
      url.hash = '';
      return url.href;
    } catch (error) { return ''; }
  }
  function normalizeAIHeaders(headers) {
    if (!headers || typeof headers !== 'object') return null;
    const out = {};
    for (const key of Object.keys(headers)) {
      const lower = key.toLowerCase();
      if (!['accept', 'content-type'].includes(lower)) return null;
      out[lower] = String(headers[key] || '');
    }
    if (!out['content-type'] || !out.accept
      || out['content-type'].toLowerCase() !== 'application/json'
      || out.accept.toLowerCase() !== 'application/json') return null;
    return out;
  }
  function isAllowedFactText(value) {
    const text = String(value || '');
    return text.length > 0 && text.length <= 320
      && !/(?:https?:\/\/|www\.|space\.bilibili|cookie|token|api[\s_-]?key|sec_uid|mid_hash|bili:(?:uid|dmhash))/i.test(text)
      && !/(?:^|[^\d])\d{8,}(?:$|[^\d])/.test(text);
  }
  function isAllowedFactRequestData(data) {
    if (typeof data !== 'string' || data.length > 32 * 1024) return false;
    let body;
    try { body = JSON.parse(data); } catch (error) { return false; }
    if (!body || typeof body !== 'object' || Array.isArray(body)
      || Object.keys(body).some((key) => !['schemaVersion', 'policyVersion', 'claims'].includes(key))
      || body.schemaVersion !== 1 || body.policyVersion !== 'fact-local-allowlist-v1'
      || !Array.isArray(body.claims) || body.claims.length > 8) return false;
    return body.claims.every((claim) => claim && typeof claim === 'object' && !Array.isArray(claim)
      && Object.keys(claim).every((key) => ['id', 'text', 'language'].includes(key))
      && /^c\d{1,2}$/.test(String(claim.id || ''))
      && claim.language === 'zh-CN' && isAllowedFactText(claim.text));
  }
  function isAllowedVerificationSources(value) {
    if (typeof value === 'undefined') return true;
    if (!Array.isArray(value) || value.length > 8) return false;
    const statuses = new Set(['supported', 'contradicted', 'unknown', 'not_checked', 'insufficient_context']);
    const methods = new Set(['none', 'local_allowlist', 'external_source']);
    const safe = (item, max) => typeof item === 'string' && item.length <= max
      && !/(?:https?:\/\/|www\.|cookie|set-cookie|authorization|bearer|api[\s_-]?key|token|space\.bilibili|mid_hash|bili:(?:uid|dmhash))/i.test(item)
      && !/(?:^|[^\d])\d{8,}(?:$|[^\d])/.test(item);
    return value.every((item) => item && typeof item === 'object' && !Array.isArray(item)
      && Object.keys(item).every((key) => ['id', 'status', 'method', 'sources'].includes(key))
      && safe(item.id, 80) && statuses.has(item.status) && methods.has(item.method)
      && Array.isArray(item.sources) && item.sources.length <= 3
      && item.sources.every((source) => source && typeof source === 'object' && !Array.isArray(source)
        && Object.keys(source).every((key) => ['sourceId', 'sourceTier', 'title', 'snippet', 'publishedAt', 'verdict'].includes(key))
        && safe(source.sourceId, 64) && safe(source.sourceTier, 24) && safe(source.title, 240)
        && safe(source.snippet, 600) && safe(source.publishedAt, 40) && safe(source.verdict, 32)));
  }
  function isAllowedAIContext(value) {
    if (typeof value === 'undefined') return true;
    const validTime = (time) => {
      if (Array.isArray(time)) return time.length === 2
        && time.some((part) => part !== null)
        && (time[0] === null || (Number.isFinite(time[0]) && time[0] >= 0))
        && (time[1] === null || (Number.isInteger(time[1]) && time[1] >= 1));
      return !!(time && typeof time === 'object' && !Array.isArray(time)
        && Object.keys(time).every((key) => ['progressMs', 'segmentIndex'].includes(key))
        && (time.progressMs === null || (Number.isFinite(time.progressMs) && time.progressMs >= 0))
        && (time.segmentIndex === null || (Number.isInteger(time.segmentIndex) && time.segmentIndex >= 1))
        && (time.progressMs !== null || time.segmentIndex !== null));
    };
    if (Array.isArray(value)) return validTime(value);
    if (!value || typeof value !== 'object'
      || Object.keys(value).some((key) => !['workId', 'itemId', 'partId', 'sufficiency', 'parentId', 'parent', 'time'].includes(key))) return false;
    const hasLegacyAnchor = value.workId !== undefined || value.itemId !== undefined
      || value.partId !== undefined || value.sufficiency !== undefined;
    const hasCompactDelta = value.parentId !== undefined || value.parent !== undefined || value.time !== undefined;
    if (!hasLegacyAnchor && !hasCompactDelta) return false;
    if (value.workId !== undefined && !/^w\d{1,3}$/.test(String(value.workId || ''))) return false;
    if (value.itemId !== undefined && !/^i\d{1,3}$/.test(String(value.itemId || ''))) return false;
    if (value.partId !== undefined && !/^p\d{1,3}$/.test(String(value.partId || ''))) return false;
    if (value.sufficiency !== undefined && !['sufficient', 'partial', 'insufficient', 'not_applicable'].includes(value.sufficiency)) return false;
    if (value.parentId !== undefined && !/^r\d{1,3}$/.test(String(value.parentId || ''))) return false;
    if (value.parent !== undefined) {
      const parent = value.parent;
      const parentOk = Array.isArray(parent)
        ? parent.length === 2 && ['reply', 'quote', 'root'].includes(parent[0])
          && typeof parent[1] === 'string' && parent[1].length <= 800
        : !!(parent && typeof parent === 'object' && !Array.isArray(parent)
          && Object.keys(parent).every((key) => ['relation', 'text'].includes(key))
          && ['reply', 'quote', 'root'].includes(parent.relation)
          && typeof parent.text === 'string' && parent.text.length <= 800);
      if (!parentOk) return false;
    }
    return value.time === undefined || validTime(value.time);
  }
  function isAllowedAIContextCatalog(value) {
    if (typeof value === 'undefined') return true;
    if (!value || typeof value !== 'object' || Array.isArray(value)
      || Object.keys(value).some((key) => !['works', 'defaults'].includes(key))
      || !Array.isArray(value.works) || value.works.length > 80) return false;
    const worksOk = value.works.every((work) => work && typeof work === 'object' && !Array.isArray(work)
      && Object.keys(work).every((key) => ['id', 'title', 'description', 'sources', 'confidence', 'revision'].includes(key))
      && /^w\d{1,3}$/.test(String(work.id || ''))
      && typeof work.title === 'string' && work.title.length <= 240
      && typeof work.description === 'string' && work.description.length <= 800
      && Array.isArray(work.sources) && work.sources.length <= 4
      && work.sources.every((source) => ['title', 'description', 'page_state', 'dom'].includes(source))
      && ['reliable', 'partial', 'missing'].includes(work.confidence)
      && typeof work.revision === 'string' && /^[a-z0-9_-]{1,64}$/i.test(work.revision));
    if (!worksOk || value.defaults === undefined) return worksOk;
    const defaults = value.defaults;
    return defaults && typeof defaults === 'object' && !Array.isArray(defaults)
      && Object.keys(defaults).every((key) => ['workId', 'partId', 'sufficiency'].includes(key))
      && /^w\d{1,3}$/.test(String(defaults.workId || ''))
      && (defaults.partId === undefined || /^p\d{1,3}$/.test(String(defaults.partId || '')))
      && ['sufficient', 'partial', 'insufficient', 'not_applicable'].includes(defaults.sufficiency)
      && value.works.some((work) => work.id === defaults.workId);
  }
  ${isAllowedAINear}
  function isAllowedAIRequestData(data) {
    if (typeof data !== 'string' || data.length > MAX_AI_REQUEST_CHARS) return false;
    let body;
    try { body = JSON.parse(data); } catch (error) { return false; }
    if (!body || typeof body !== 'object' || Array.isArray(body)
      || Object.keys(body).some((key) => !['model', 'temperature', 'messages'].includes(key))
      || typeof body.model !== 'string' || body.model.length > 120
      || typeof body.temperature !== 'number' || !Array.isArray(body.messages) || body.messages.length !== 2) return false;
    if (body.messages.some((message) => !message || typeof message !== 'object'
      || !['system', 'user'].includes(message.role) || typeof message.content !== 'string'
      || message.content.length > MAX_AI_REQUEST_CHARS)) return false;
    let input;
    try { input = JSON.parse(body.messages[1].content); } catch (error) { return false; }
    if (!input || typeof input !== 'object' || Array.isArray(input)
      || Object.keys(input).some((key) => !['promptSchemaVersion', 'contextSchemaVersion', 'rules', 'ruleCatalog', 'contextCatalog', 'profile', 'examples', 'verificationSources', 'items'].includes(key))
      || input.promptSchemaVersion !== 1
      || (input.contextSchemaVersion !== undefined && input.contextSchemaVersion !== 1 && input.contextSchemaVersion !== 2)
      || !Array.isArray(input.rules) || input.rules.length > 32
      || (input.ruleCatalog !== undefined && (!Array.isArray(input.ruleCatalog) || input.ruleCatalog.length > 32
        || input.ruleCatalog.some((rule) => !rule || typeof rule !== 'object' || Array.isArray(rule)
          || Object.keys(rule).some((key) => !['id', 'text'].includes(key))
          || !/^ai_[a-z0-9_-]{1,80}$/i.test(String(rule.id || ''))
          || typeof rule.text !== 'string' || rule.text.length > 500)))
      || !isAllowedAIContextCatalog(input.contextCatalog)
      || !input.profile || typeof input.profile !== 'object' || Array.isArray(input.profile)
      || Object.keys(input.profile).some((key) => !['schemaVersion', 'language', 'objective', 'blockCriteria', 'allowCriteria', 'priority', 'reviewRequired', 'acceptedPreferences'].includes(key))
      || input.profile.schemaVersion !== 1
      || typeof input.profile.language !== 'string' || input.profile.language.length > 24
      || typeof input.profile.objective !== 'string' || input.profile.objective.length > 500
      || !Array.isArray(input.profile.blockCriteria) || input.profile.blockCriteria.length > 24
      || !Array.isArray(input.profile.allowCriteria) || input.profile.allowCriteria.length > 24
      || !Array.isArray(input.profile.priority) || input.profile.priority.length > 3
      || !Array.isArray(input.profile.acceptedPreferences) || input.profile.acceptedPreferences.length > 16
      || !Array.isArray(input.examples) || input.examples.length > 8
      || !Array.isArray(input.items) || input.items.length > 80) return false;
    const profileTextListsOk = input.profile.blockCriteria.concat(input.profile.allowCriteria, input.profile.acceptedPreferences)
      .every((value) => typeof value === 'string' && value.length <= 300);
    const examplesOk = input.examples.every((example) => example && typeof example === 'object' && !Array.isArray(example)
      && Object.keys(example).every((key) => ['role', 'label', 'kind', 'contentType', 'text', 'reasonCode', 'note'].includes(key))
      && example.role === 'readonly_feedback'
      && (example.label === 'positive' || example.label === 'negative')
      && (example.kind === 'comment' || example.kind === 'danmaku' || example.kind === 'content')
      && typeof example.contentType === 'string' && AI_CONTENT_TYPES.has(example.contentType)
      && typeof example.text === 'string' && example.text.length <= 800
      && typeof example.reasonCode === 'string' && example.reasonCode.length <= 32
      && typeof example.note === 'string' && example.note.length <= 240);
    return profileTextListsOk && examplesOk
      && input.profile.priority.every((value) => typeof value === 'string' && ['keyword', 'manual', 'ai'].includes(value))
      && input.rules.every((rule) => typeof rule === 'string' && rule.length <= 500)
      && isAllowedVerificationSources(input.verificationSources)
      && input.items.every((item) => item && typeof item === 'object' && !Array.isArray(item)
        && Object.keys(item).every((key) => ['id', 'kind', 'contentType', 'title', 'text', 'context', 'near'].includes(key))
        && typeof item.id === 'string' && item.id.length <= 80
        && (item.kind === 'comment' || item.kind === 'danmaku' || item.kind === 'content')
        && typeof item.contentType === 'string' && AI_CONTENT_TYPES.has(item.contentType)
        && (item.title === undefined || (typeof item.title === 'string' && item.title.length <= 240))
        && typeof item.text === 'string' && item.text.length <= 800
        && isAllowedAIContext(item.context) && isAllowedAINear(item, input));
  }
  function normalizeAllowedRequest(message) {
    const method = String(message && message.method || 'GET').toUpperCase();
    const url = normalizeAllowedUrl(message && message.url);
    if (method === 'GET' && url && message && message.data == null
      && (!message.headers || Object.keys(message.headers).length === 0)) {
      return { url, method, headers: {}, body: undefined, timeout: 15000 };
    }
    const aiUrl = normalizeLoopbackAIUrl(message && message.url);
    const headers = normalizeAIHeaders(message && message.headers);
    if (method === 'POST' && aiUrl && headers && isAllowedAIRequestData(message && message.data)) {
      return { url: aiUrl, method, headers, body: message.data, timeout: MAX_AI_REQUEST_TIMEOUT_MS };
    }
    if (method === 'POST' && aiUrl && headers && isAllowedFactRequestData(message && message.data)) {
      return { url: aiUrl, method, headers, body: message.data, timeout: 10000 };
    }
    const directUrl = message && message.type === 'direct-ai' ? normalizeDirectAIUrl(message.url) : '';
    if (method === 'POST' && directUrl && headers && isAllowedAIRequestData(message && message.data)) {
      return { url: directUrl, method, headers, body: message.data, timeout: MAX_AI_REQUEST_TIMEOUT_MS, transport: 'direct' };
    }
    return null;
  }
  function rememberOwn(key, entry) {
    const list = ownWrites.get(key) || [];
    list.push(entry);
    ownWrites.set(key, list);
  }
  function forgetOwn(key, entry) {
    const list = ownWrites.get(key) || [];
    const index = list.indexOf(entry);
    if (index >= 0) list.splice(index, 1);
    if (list.length) ownWrites.set(key, list); else ownWrites.delete(key);
  }
  function consumeOwn(key, change) {
    const list = ownWrites.get(key) || [];
    const removed = typeof change.newValue === 'undefined';
    const index = list.findIndex((entry) => entry.removed === removed
      && (removed || entry.value === change.newValue));
    if (index < 0) return false;
    list.splice(index, 1);
    if (list.length) ownWrites.set(key, list); else ownWrites.delete(key);
    return true;
  }

  async function handleMessage(message) {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'ready-ack') {
      // OB-STORE-001：主世界已收到存储快照并放行用户脚本；post 链与 receiveChain
      // 都是 FIFO，ready-ack 必然先于任何 'set'/'remove' 到达这里。
      mainReadySeen = true;
      return;
    }
    if (message.type === 'ready-request') {
      chrome.storage.local.get(null).then((values) => {
        const requestId = String(message.requestId || '');
        // OB-BRIDGE-001：ready 快照分块（见上方 READY_CHUNK_CHARS 注释）。
        let text = null;
        try { text = JSON.stringify(allowedStorageValues(values)); } catch (error) {}
        if (text == null) {
          post({ type: 'ready-response', requestId, values: {}, error: 'snapshot-serialize-failed' }).catch(() => {});
          return;
        }
        const rawTotal = Math.max(1, Math.ceil(text.length / READY_CHUNK_CHARS));
        const total = Math.min(MAX_READY_CHUNKS, rawTotal);
        for (let index = 0; index < total; index++) {
          const piece = text.slice(index * READY_CHUNK_CHARS, (index + 1) * READY_CHUNK_CHARS);
          if (!piece && index) break;
          post({ type: 'ready-values-chunk', requestId, index, total, piece }).catch(() => {});
        }
        if (rawTotal > MAX_READY_CHUNKS) {
          // 截断后的快照在主世界必然无法聚齐，显式声明失败而不是假装就绪。
          post({ type: 'ready-response', requestId, values: {}, error: 'snapshot-too-large' }).catch(() => {});
        }
      }).catch((error) => {
        post({ type: 'ready-response', requestId: String(message.requestId || ''), values: {}, error: 'storage-unavailable' });
      });
      return;
    }
    if (message.type === 'set') {
      if (!mainReadySeen) { gatedWrites++; return; }
      const key = String(message.key || '');
      let serialized = '';
      try { serialized = JSON.stringify(message.value); } catch (error) { return; }
      if (!isAllowedStorageKey(key) || serialized.length > MAX_VALUE_CHARS) return;
      const own = { removed: false, value: message.value };
      rememberOwn(key, own);
      chrome.storage.local.set({ [key]: message.value }).catch(() => forgetOwn(key, own));
      return;
    }
    if (message.type === 'remove') {
      if (!mainReadySeen) { gatedWrites++; return; }
      const key = String(message.key || '');
      if (!isAllowedStorageKey(key)) return;
      const own = { removed: true };
      rememberOwn(key, own);
      chrome.storage.local.remove(key).catch(() => forgetOwn(key, own));
      return;
    }
    if (message.type === 'xhr' || message.type === 'direct-ai') {
      const id = String(message.id || '');
      const request = normalizeAllowedRequest(message);
      if (!id || !request) {
        post({ type: 'xhr-response', id, ok: false, error: 'request-not-allowed' });
        return;
      }
      const runtimeType = message.type === 'direct-ai' ? 'omniblock-direct-ai' : 'omniblock-xhr';
      chrome.runtime.sendMessage({ type: runtimeType, id, url: request.url,
        method: request.method, headers: request.headers, body: request.body,
        timeout: message.timeout }, (response) => {
        if (chrome.runtime.lastError) {
          post({ type: 'xhr-response', id, ok: false, error: 'extension-request-failed' });
          return;
        }
        post(response && response.type === 'xhr-response'
          ? response : { type: 'xhr-response', id, ok: false, error: 'extension-empty-response' });
      });
      return;
    }
    if (message.type === 'xhr-abort') {
      chrome.runtime.sendMessage({ type: 'omniblock-xhr-abort', id: String(message.id || '') });
    }
    if (message.type === 'direct-ai-abort') {
      chrome.runtime.sendMessage({ type: 'omniblock-direct-ai-abort', id: String(message.id || '') });
    }
    if (message.type === 'open-options') chrome.runtime.sendMessage({ type: 'omniblock-open-options' });
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== location.origin || !event.data
      || event.data.channel !== CHANNEL || event.data.source !== EXPECTED_SOURCE) return;
    receiveChain = receiveChain.catch(() => {}).then(async () => {
      const message = await verifyEnvelope(event.data);
      if (message) await handleMessage(message);
    });
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    const external = {};
    for (const key of Object.keys(changes || {})) {
      if (!isAllowedStorageKey(key)) continue;
      const change = changes[key];
      if (!consumeOwn(key, change)) {
        external[key] = {
          oldValue: change && change.oldValue,
          newValue: change && change.newValue,
          removed: typeof (change && change.newValue) === 'undefined',
        };
      }
    }
    if (Object.keys(external).length) post({ type: 'storage-changed', changes: external });
  });
})();
`;

const serviceWorker = String.raw`(() => {
  'use strict';
  const MAX_RESPONSE_CHARS = 2 * 1024 * 1024;
  const MAX_AI_REQUEST_CHARS = 256 * 1024;
  const MAX_AI_REQUEST_TIMEOUT_MS = 60000;
  const AI_CONTENT_TYPES = new Set(['comment', 'danmaku', 'video', 'answer', 'post', 'pin', 'column', 'tweet', 'thread', 'question', 'content']);
  const controllers = new Map();

  function requestKey(sender, id) {
    const tabId = sender && sender.tab && Number.isInteger(sender.tab.id) ? sender.tab.id : 'extension';
    return String(tabId) + ':' + String(id || '');
  }

  function normalizeLoopbackUrl(value) {
    try {
      const url = new URL(String(value || ''));
      if (url.protocol !== 'http:' || url.username || url.password || url.hash
        || !['localhost', '127.0.0.1', '[::1]'].includes(String(url.hostname || '').toLowerCase())) return '';
      url.search = '';
      url.hash = '';
      return url.href;
    } catch (error) { return ''; }
  }

  function normalizeBiliCardUrl(value) {
    try {
      const url = new URL(String(value || ''));
      if (url.protocol !== 'https:' || url.username || url.password || url.hash
        || url.hostname !== 'api.bilibili.com' || url.pathname !== '/x/web-interface/card') return '';
      if (Array.from(url.searchParams.keys()).some((key) => key !== 'type' && key !== 'mid')) return '';
      if (url.searchParams.get('type') !== 'json' || !/^\d{1,20}$/.test(url.searchParams.get('mid') || '')) return '';
      return url.href;
    } catch (error) { return ''; }
  }

  function normalizeHeaders(headers) {
    if (!headers || typeof headers !== 'object') return null;
    const out = {};
    for (const key of Object.keys(headers)) {
      const lower = key.toLowerCase();
      if (!['accept', 'content-type'].includes(lower)) return null;
      out[lower] = String(headers[key] || '');
    }
    if (!out.accept || !out['content-type']
      || out.accept.toLowerCase() !== 'application/json'
      || out['content-type'].toLowerCase() !== 'application/json') return null;
    return out;
  }

  function isAllowedFactText(value) {
    const text = String(value || '');
    return text.length > 0 && text.length <= 320
      && !/(?:https?:\/\/|www\.|space\.bilibili|cookie|token|api[\s_-]?key|sec_uid|mid_hash|bili:(?:uid|dmhash))/i.test(text)
      && !/(?:^|[^\d])\d{8,}(?:$|[^\d])/.test(text);
  }
  function isAllowedFactRequestData(data) {
    if (typeof data !== 'string' || data.length > 32 * 1024) return false;
    let body;
    try { body = JSON.parse(data); } catch (error) { return false; }
    if (!body || typeof body !== 'object' || Array.isArray(body)
      || Object.keys(body).some((key) => !['schemaVersion', 'policyVersion', 'claims'].includes(key))
      || body.schemaVersion !== 1 || body.policyVersion !== 'fact-local-allowlist-v1'
      || !Array.isArray(body.claims) || body.claims.length > 8) return false;
    return body.claims.every((claim) => claim && typeof claim === 'object' && !Array.isArray(claim)
      && Object.keys(claim).every((key) => ['id', 'text', 'language'].includes(key))
      && /^c\d{1,2}$/.test(String(claim.id || ''))
      && claim.language === 'zh-CN' && isAllowedFactText(claim.text));
  }
  function isAllowedVerificationSources(value) {
    if (typeof value === 'undefined') return true;
    if (!Array.isArray(value) || value.length > 8) return false;
    const statuses = new Set(['supported', 'contradicted', 'unknown', 'not_checked', 'insufficient_context']);
    const methods = new Set(['none', 'local_allowlist', 'external_source']);
    const safe = (item, max) => typeof item === 'string' && item.length <= max
      && !/(?:https?:\/\/|www\.|cookie|set-cookie|authorization|bearer|api[\s_-]?key|token|space\.bilibili|mid_hash|bili:(?:uid|dmhash))/i.test(item)
      && !/(?:^|[^\d])\d{8,}(?:$|[^\d])/.test(item);
    return value.every((item) => item && typeof item === 'object' && !Array.isArray(item)
      && Object.keys(item).every((key) => ['id', 'status', 'method', 'sources'].includes(key))
      && safe(item.id, 80) && statuses.has(item.status) && methods.has(item.method)
      && Array.isArray(item.sources) && item.sources.length <= 3
      && item.sources.every((source) => source && typeof source === 'object' && !Array.isArray(source)
        && Object.keys(source).every((key) => ['sourceId', 'sourceTier', 'title', 'snippet', 'publishedAt', 'verdict'].includes(key))
        && safe(source.sourceId, 64) && safe(source.sourceTier, 24) && safe(source.title, 240)
        && safe(source.snippet, 600) && safe(source.publishedAt, 40) && safe(source.verdict, 32)));
  }
  function isAllowedAIContext(value) {
    if (typeof value === 'undefined') return true;
    const validTime = (time) => {
      if (Array.isArray(time)) return time.length === 2
        && time.some((part) => part !== null)
        && (time[0] === null || (Number.isFinite(time[0]) && time[0] >= 0))
        && (time[1] === null || (Number.isInteger(time[1]) && time[1] >= 1));
      return !!(time && typeof time === 'object' && !Array.isArray(time)
        && Object.keys(time).every((key) => ['progressMs', 'segmentIndex'].includes(key))
        && (time.progressMs === null || (Number.isFinite(time.progressMs) && time.progressMs >= 0))
        && (time.segmentIndex === null || (Number.isInteger(time.segmentIndex) && time.segmentIndex >= 1))
        && (time.progressMs !== null || time.segmentIndex !== null));
    };
    if (Array.isArray(value)) return validTime(value);
    if (!value || typeof value !== 'object'
      || Object.keys(value).some((key) => !['workId', 'itemId', 'partId', 'sufficiency', 'parentId', 'parent', 'time'].includes(key))) return false;
    const hasLegacyAnchor = value.workId !== undefined || value.itemId !== undefined
      || value.partId !== undefined || value.sufficiency !== undefined;
    const hasCompactDelta = value.parentId !== undefined || value.parent !== undefined || value.time !== undefined;
    if (!hasLegacyAnchor && !hasCompactDelta) return false;
    if (value.workId !== undefined && !/^w\d{1,3}$/.test(String(value.workId || ''))) return false;
    if (value.itemId !== undefined && !/^i\d{1,3}$/.test(String(value.itemId || ''))) return false;
    if (value.partId !== undefined && !/^p\d{1,3}$/.test(String(value.partId || ''))) return false;
    if (value.sufficiency !== undefined && !['sufficient', 'partial', 'insufficient', 'not_applicable'].includes(value.sufficiency)) return false;
    if (value.parentId !== undefined && !/^r\d{1,3}$/.test(String(value.parentId || ''))) return false;
    if (value.parent !== undefined) {
      const parent = value.parent;
      const parentOk = Array.isArray(parent)
        ? parent.length === 2 && ['reply', 'quote', 'root'].includes(parent[0])
          && typeof parent[1] === 'string' && parent[1].length <= 800
        : !!(parent && typeof parent === 'object' && !Array.isArray(parent)
          && Object.keys(parent).every((key) => ['relation', 'text'].includes(key))
          && ['reply', 'quote', 'root'].includes(parent.relation)
          && typeof parent.text === 'string' && parent.text.length <= 800);
      if (!parentOk) return false;
    }
    return value.time === undefined || validTime(value.time);
  }
  function isAllowedAIContextCatalog(value) {
    if (typeof value === 'undefined') return true;
    if (!value || typeof value !== 'object' || Array.isArray(value)
      || Object.keys(value).some((key) => !['works', 'defaults'].includes(key))
      || !Array.isArray(value.works) || value.works.length > 80) return false;
    const worksOk = value.works.every((work) => work && typeof work === 'object' && !Array.isArray(work)
      && Object.keys(work).every((key) => ['id', 'title', 'description', 'sources', 'confidence', 'revision'].includes(key))
      && /^w\d{1,3}$/.test(String(work.id || ''))
      && typeof work.title === 'string' && work.title.length <= 240
      && typeof work.description === 'string' && work.description.length <= 800
      && Array.isArray(work.sources) && work.sources.length <= 4
      && work.sources.every((source) => ['title', 'description', 'page_state', 'dom'].includes(source))
      && ['reliable', 'partial', 'missing'].includes(work.confidence)
      && typeof work.revision === 'string' && /^[a-z0-9_-]{1,64}$/i.test(work.revision));
    if (!worksOk || value.defaults === undefined) return worksOk;
    const defaults = value.defaults;
    return defaults && typeof defaults === 'object' && !Array.isArray(defaults)
      && Object.keys(defaults).every((key) => ['workId', 'partId', 'sufficiency'].includes(key))
      && /^w\d{1,3}$/.test(String(defaults.workId || ''))
      && (defaults.partId === undefined || /^p\d{1,3}$/.test(String(defaults.partId || '')))
      && ['sufficient', 'partial', 'insufficient', 'not_applicable'].includes(defaults.sufficiency)
      && value.works.some((work) => work.id === defaults.workId);
  }
  ${isAllowedAINear}
  function allowedBody(data) {
    if (typeof data !== 'string' || data.length > MAX_AI_REQUEST_CHARS) return false;
    let body;
    try { body = JSON.parse(data); } catch (error) { return false; }
    if (!body || typeof body !== 'object' || Array.isArray(body)
      || Object.keys(body).some((key) => !['model', 'temperature', 'messages'].includes(key))
      || typeof body.model !== 'string' || body.model.length > 120
      || typeof body.temperature !== 'number' || !Array.isArray(body.messages) || body.messages.length !== 2) return false;
    if (body.messages.some((message) => !message || typeof message !== 'object'
      || !['system', 'user'].includes(message.role) || typeof message.content !== 'string'
      || message.content.length > MAX_AI_REQUEST_CHARS)) return false;
    let input;
    try { input = JSON.parse(body.messages[1].content); } catch (error) { return false; }
    if (!input || typeof input !== 'object' || Array.isArray(input)
      || Object.keys(input).some((key) => !['promptSchemaVersion', 'contextSchemaVersion', 'rules', 'ruleCatalog', 'contextCatalog', 'profile', 'examples', 'verificationSources', 'items'].includes(key))
      || input.promptSchemaVersion !== 1
      || (input.contextSchemaVersion !== undefined && input.contextSchemaVersion !== 1 && input.contextSchemaVersion !== 2)
      || !Array.isArray(input.rules) || input.rules.length > 32
      || (input.ruleCatalog !== undefined && (!Array.isArray(input.ruleCatalog) || input.ruleCatalog.length > 32
        || input.ruleCatalog.some((rule) => !rule || typeof rule !== 'object' || Array.isArray(rule)
          || Object.keys(rule).some((key) => !['id', 'text'].includes(key))
          || !/^ai_[a-z0-9_-]{1,80}$/i.test(String(rule.id || ''))
          || typeof rule.text !== 'string' || rule.text.length > 500)))
      || !isAllowedAIContextCatalog(input.contextCatalog)
      || !input.profile || typeof input.profile !== 'object' || Array.isArray(input.profile)
      || Object.keys(input.profile).some((key) => !['schemaVersion', 'language', 'objective', 'blockCriteria', 'allowCriteria', 'priority', 'reviewRequired', 'acceptedPreferences'].includes(key))
      || input.profile.schemaVersion !== 1
      || typeof input.profile.language !== 'string' || input.profile.language.length > 24
      || typeof input.profile.objective !== 'string' || input.profile.objective.length > 500
      || !Array.isArray(input.profile.blockCriteria) || input.profile.blockCriteria.length > 24
      || !Array.isArray(input.profile.allowCriteria) || input.profile.allowCriteria.length > 24
      || !Array.isArray(input.profile.priority) || input.profile.priority.length > 3
      || !Array.isArray(input.profile.acceptedPreferences) || input.profile.acceptedPreferences.length > 16
      || !Array.isArray(input.examples) || input.examples.length > 8
      || !Array.isArray(input.items) || input.items.length > 80) return false;
    const profileTextListsOk = input.profile.blockCriteria.concat(input.profile.allowCriteria, input.profile.acceptedPreferences)
      .every((value) => typeof value === 'string' && value.length <= 300);
    const examplesOk = input.examples.every((example) => example && typeof example === 'object' && !Array.isArray(example)
      && Object.keys(example).every((key) => ['role', 'label', 'kind', 'contentType', 'text', 'reasonCode', 'note'].includes(key))
      && example.role === 'readonly_feedback'
      && (example.label === 'positive' || example.label === 'negative')
      && (example.kind === 'comment' || example.kind === 'danmaku' || example.kind === 'content')
      && typeof example.contentType === 'string' && AI_CONTENT_TYPES.has(example.contentType)
      && typeof example.text === 'string' && example.text.length <= 800
      && typeof example.reasonCode === 'string' && example.reasonCode.length <= 32
      && typeof example.note === 'string' && example.note.length <= 240);
    return profileTextListsOk && examplesOk
      && input.profile.priority.every((value) => typeof value === 'string' && ['keyword', 'manual', 'ai'].includes(value))
      && input.rules.every((rule) => typeof rule === 'string' && rule.length <= 500)
      && isAllowedVerificationSources(input.verificationSources)
      && input.items.every((item) => item && typeof item === 'object' && !Array.isArray(item)
        && Object.keys(item).every((key) => ['id', 'kind', 'contentType', 'title', 'text', 'context', 'near'].includes(key))
        && typeof item.id === 'string' && item.id.length <= 80
        && (item.kind === 'comment' || item.kind === 'danmaku' || item.kind === 'content')
        && typeof item.contentType === 'string' && AI_CONTENT_TYPES.has(item.contentType)
        && (item.title === undefined || (typeof item.title === 'string' && item.title.length <= 240))
        && typeof item.text === 'string' && item.text.length <= 800
        && isAllowedAIContext(item.context) && isAllowedAINear(item, input));
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const id = String(message && message.id || '');
    if (!id) return false;
    const key = requestKey(sender, id);
    if (message.type === 'omniblock-xhr-abort') {
      const state = controllers.get(key);
      if (state) state.controller.abort('aborted');
      return false;
    }
    if (message.type !== 'omniblock-xhr') return false;
    const method = String(message.method || '').toUpperCase();
    const biliUrl = method === 'GET' ? normalizeBiliCardUrl(message.url) : '';
    const biliHeaders = !message.headers || Object.keys(message.headers).length === 0 ? {} : null;
    const loopbackUrl = method === 'POST' ? normalizeLoopbackUrl(message.url) : '';
    const loopbackHeaders = method === 'POST' ? normalizeHeaders(message.headers) : null;
    const loopbackBodyOk = method === 'POST' && loopbackUrl && loopbackHeaders && allowedBody(message.body);
    const factBodyOk = method === 'POST' && loopbackUrl && loopbackHeaders && isAllowedFactRequestData(message.body);
    const request = biliUrl && biliHeaders
      ? { url: biliUrl, method: 'GET', headers: {}, body: undefined, timeout: 15000 }
      : loopbackBodyOk
        ? { url: loopbackUrl, method: 'POST', headers: loopbackHeaders, body: message.body, timeout: MAX_AI_REQUEST_TIMEOUT_MS }
        : factBodyOk
          ? { url: loopbackUrl, method: 'POST', headers: loopbackHeaders, body: message.body, timeout: 10000 }
        : null;
    if (!request) {
      sendResponse({ type: 'xhr-response', id, ok: false, error: 'request-not-allowed' });
      return false;
    }
    const controller = new AbortController();
    const state = { controller, timedOut: false };
    controllers.set(key, state);
    const timeout = Math.max(1000, Math.min(Number(message.timeout) || request.timeout, request.timeout));
    const timeoutId = setTimeout(() => { state.timedOut = true; controller.abort('timeout'); }, timeout);
    const fetchOptions = { method: request.method, credentials: 'omit', headers: request.headers, signal: controller.signal };
    if (request.body !== undefined) fetchOptions.body = request.body;
    fetch(request.url, fetchOptions)
      .then(async (response) => {
        const responseText = await response.text();
        if (responseText.length > MAX_RESPONSE_CHARS) throw new Error('response-too-large');
        sendResponse({ type: 'xhr-response', id, ok: true, status: response.status,
          statusText: response.statusText, responseText, responseHeaders: '' });
      })
      .catch((error) => sendResponse({ type: 'xhr-response', id, ok: false, timeout: state.timedOut,
        error: state.timedOut ? 'request-timeout' : String(error && error.message || error).slice(0, 120) }))
      .finally(() => { clearTimeout(timeoutId); controllers.delete(key); });
    return true;
  });
})();
`;

const mainBridge = String.raw`(() => {
  'use strict';
  const CHANNEL = '__OMNIBLOCK_EXTENSION_GM_V1__';
  const BRIDGE_SECRET = '__OB_BRIDGE_SECRET__';
  const SOURCE = 'omniblock-main';
  const EXPECTED_SOURCE = 'omniblock-isolated';
  const MAX_READY_ATTEMPTS = 8;
  const MAX_VALUE_CHARS = 4 * 1024 * 1024;
  // OB-BRIDGE-001：ready 快照分块的接收上限，与隔离世界 MAX_READY_CHUNKS 一致
  // （64 × 2MiB ≫ chrome.storage.local 配额，仅作滥用界）。
  const MAX_READY_CHUNKS = 64;
  const AI_CONTENT_TYPES = new Set(['comment', 'danmaku', 'video', 'answer', 'post', 'pin', 'column', 'tweet', 'thread', 'question', 'content']);
  const values = Object.create(null);
  const listeners = new Map();
  const xhrCallbacks = new Map();
  const readyRequests = new Set();
  const readyChunks = new Map();
  const encoder = new TextEncoder();
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  const importKey = subtle && subtle.importKey.bind(subtle);
  const signHmac = subtle && subtle.sign.bind(subtle);
  const verifyHmac = subtle && subtle.verify.bind(subtle);
  const postWindow = window.postMessage.bind(window);
  const setTimer = window.setTimeout.bind(window);
  const clearTimer = window.clearTimeout.bind(window);
  let ready = false;
  let readyResolve;
  let readyReject;
  let readySettled = false;
  let readyTimer = 0;
  let requestSequence = 0;
  let readyAttempts = 0;
  let outgoingSequence = 0;
  let incomingSequence = 0;
  let postChain = Promise.resolve();
  let receiveChain = Promise.resolve();
  const bridgeStatus = { state: 'starting', attempts: 0, rejectedMessages: 0, blockedWrites: 0, reason: '' };
  const readyPromise = new Promise((resolve, reject) => { readyResolve = resolve; readyReject = reject; });
  const keyBytes = Uint8Array.from(BRIDGE_SECRET.match(/../g) || [], (value) => parseInt(value, 16));
  const keyPromise = importKey
    ? importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
    : Promise.reject(new Error('WebCrypto unavailable'));

  function decodeMac(value) {
    try {
      const binary = atob(String(value || ''));
      return Uint8Array.from(binary, (character) => character.charCodeAt(0));
    } catch (error) { return new Uint8Array(); }
  }
  function encodeMac(value) {
    return btoa(Array.from(new Uint8Array(value), (byte) => String.fromCharCode(byte)).join(''));
  }
  async function signedEnvelope(message) {
    const sequence = ++outgoingSequence;
    const payload = JSON.stringify(message);
    const input = SOURCE + '|' + sequence + '|' + payload;
    const key = await keyPromise;
    const mac = await signHmac('HMAC', key, encoder.encode(input));
    return { channel: CHANNEL, source: SOURCE, sequence, payload, mac: encodeMac(mac) };
  }
  async function verifyEnvelope(envelope) {
    if (!envelope || envelope.channel !== CHANNEL || envelope.source !== EXPECTED_SOURCE
      || !Number.isSafeInteger(envelope.sequence) || envelope.sequence <= incomingSequence
      || typeof envelope.payload !== 'string' || envelope.payload.length > MAX_VALUE_CHARS * 2) return null;
    const input = EXPECTED_SOURCE + '|' + envelope.sequence + '|' + envelope.payload;
    const key = await keyPromise;
    const valid = await verifyHmac('HMAC', key, decodeMac(envelope.mac), encoder.encode(input));
    if (!valid) return null;
    incomingSequence = envelope.sequence;
    try { return JSON.parse(envelope.payload); } catch (error) { return null; }
  }

  function post(message) {
    postChain = postChain.catch(() => {}).then(async () => {
      const envelope = await signedEnvelope(message);
      postWindow(envelope, location.origin);
      return true;
    }).catch(() => false);
    return postChain;
  }
  function isAllowedStorageKey(key) {
    const value = String(key || '');
    return value === 'omniblock:data:v1' || value === 'omniblock:backup:v1'
      || value === 'omniblock:ai-prompt-profile:v1' || value === 'omniblock:ai-feedback:v1'
      || value === 'omniblock:events:index:v1'
      || /^omniblock:events:v1:\d{4}-\d{2}-\d{2}$/.test(value);
  }
  function normalizeAllowedUrl(value) {
    try {
      const url = new URL(String(value || ''));
      if (url.protocol !== 'https:' || url.username || url.password || url.hash) return '';
      if (url.hostname === 'raw.githubusercontent.com'
        && url.pathname === '/a2787/ub-utils/master/omniblock.user.js' && !url.search) return url.href;
      if (url.hostname === 'api.bilibili.com' && url.pathname === '/x/web-interface/card') {
        if (Array.from(url.searchParams.keys()).some((key) => key !== 'type' && key !== 'mid')) return '';
        if (url.searchParams.get('type') !== 'json' || !/^\d{1,20}$/.test(url.searchParams.get('mid') || '')) return '';
        return url.href;
      }
    } catch (error) {}
    return '';
  }
  function normalizeLoopbackAIUrl(value) {
    try {
      const url = new URL(String(value || ''));
      if (url.protocol !== 'http:' || url.username || url.password || url.hash
        || !['localhost', '127.0.0.1', '[::1]'].includes(String(url.hostname || '').toLowerCase())) return '';
      url.search = '';
      url.hash = '';
      return url.href;
    } catch (error) { return ''; }
  }
  function normalizeDirectAIUrl(value) {
    try {
      const url = new URL(String(value || ''));
      const host = String(url.hostname || '').toLowerCase();
      const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(host);
      if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))
        || url.username || url.password || url.hash) return '';
      url.search = '';
      url.hash = '';
      return url.href;
    } catch (error) { return ''; }
  }
  function normalizeAIHeaders(headers) {
    if (!headers || typeof headers !== 'object') return null;
    const out = {};
    for (const key of Object.keys(headers)) {
      const lower = key.toLowerCase();
      if (!['accept', 'content-type'].includes(lower)) return null;
      out[lower] = String(headers[key] || '');
    }
    if (!out['content-type'] || !out.accept
      || out['content-type'].toLowerCase() !== 'application/json'
      || out.accept.toLowerCase() !== 'application/json') return null;
    return out;
  }
  function isAllowedFactText(value) {
    const text = String(value || '');
    return text.length > 0 && text.length <= 320
      && !/(?:https?:\/\/|www\.|space\.bilibili|cookie|token|api[\s_-]?key|sec_uid|mid_hash|bili:(?:uid|dmhash))/i.test(text)
      && !/(?:^|[^\d])\d{8,}(?:$|[^\d])/.test(text);
  }
  function isAllowedFactRequestData(data) {
    if (typeof data !== 'string' || data.length > 32 * 1024) return false;
    let body;
    try { body = JSON.parse(data); } catch (error) { return false; }
    if (!body || typeof body !== 'object' || Array.isArray(body)
      || Object.keys(body).some((key) => !['schemaVersion', 'policyVersion', 'claims'].includes(key))
      || body.schemaVersion !== 1 || body.policyVersion !== 'fact-local-allowlist-v1'
      || !Array.isArray(body.claims) || body.claims.length > 8) return false;
    return body.claims.every((claim) => claim && typeof claim === 'object' && !Array.isArray(claim)
      && Object.keys(claim).every((key) => ['id', 'text', 'language'].includes(key))
      && /^c\d{1,2}$/.test(String(claim.id || ''))
      && claim.language === 'zh-CN' && isAllowedFactText(claim.text));
  }
  function isAllowedVerificationSources(value) {
    if (typeof value === 'undefined') return true;
    if (!Array.isArray(value) || value.length > 8) return false;
    const statuses = new Set(['supported', 'contradicted', 'unknown', 'not_checked', 'insufficient_context']);
    const methods = new Set(['none', 'local_allowlist', 'external_source']);
    const safe = (item, max) => typeof item === 'string' && item.length <= max
      && !/(?:https?:\/\/|www\.|cookie|set-cookie|authorization|bearer|api[\s_-]?key|token|space\.bilibili|mid_hash|bili:(?:uid|dmhash))/i.test(item)
      && !/(?:^|[^\d])\d{8,}(?:$|[^\d])/.test(item);
    return value.every((item) => item && typeof item === 'object' && !Array.isArray(item)
      && Object.keys(item).every((key) => ['id', 'status', 'method', 'sources'].includes(key))
      && safe(item.id, 80) && statuses.has(item.status) && methods.has(item.method)
      && Array.isArray(item.sources) && item.sources.length <= 3
      && item.sources.every((source) => source && typeof source === 'object' && !Array.isArray(source)
        && Object.keys(source).every((key) => ['sourceId', 'sourceTier', 'title', 'snippet', 'publishedAt', 'verdict'].includes(key))
        && safe(source.sourceId, 64) && safe(source.sourceTier, 24) && safe(source.title, 240)
        && safe(source.snippet, 600) && safe(source.publishedAt, 40) && safe(source.verdict, 32)));
  }
  function isAllowedAIContext(value) {
    if (typeof value === 'undefined') return true;
    const validTime = (time) => {
      if (Array.isArray(time)) return time.length === 2
        && time.some((part) => part !== null)
        && (time[0] === null || (Number.isFinite(time[0]) && time[0] >= 0))
        && (time[1] === null || (Number.isInteger(time[1]) && time[1] >= 1));
      return !!(time && typeof time === 'object' && !Array.isArray(time)
        && Object.keys(time).every((key) => ['progressMs', 'segmentIndex'].includes(key))
        && (time.progressMs === null || (Number.isFinite(time.progressMs) && time.progressMs >= 0))
        && (time.segmentIndex === null || (Number.isInteger(time.segmentIndex) && time.segmentIndex >= 1))
        && (time.progressMs !== null || time.segmentIndex !== null));
    };
    if (Array.isArray(value)) return validTime(value);
    if (!value || typeof value !== 'object'
      || Object.keys(value).some((key) => !['workId', 'itemId', 'partId', 'sufficiency', 'parentId', 'parent', 'time'].includes(key))) return false;
    const hasLegacyAnchor = value.workId !== undefined || value.itemId !== undefined
      || value.partId !== undefined || value.sufficiency !== undefined;
    const hasCompactDelta = value.parentId !== undefined || value.parent !== undefined || value.time !== undefined;
    if (!hasLegacyAnchor && !hasCompactDelta) return false;
    if (value.workId !== undefined && !/^w\d{1,3}$/.test(String(value.workId || ''))) return false;
    if (value.itemId !== undefined && !/^i\d{1,3}$/.test(String(value.itemId || ''))) return false;
    if (value.partId !== undefined && !/^p\d{1,3}$/.test(String(value.partId || ''))) return false;
    if (value.sufficiency !== undefined && !['sufficient', 'partial', 'insufficient', 'not_applicable'].includes(value.sufficiency)) return false;
    if (value.parentId !== undefined && !/^r\d{1,3}$/.test(String(value.parentId || ''))) return false;
    if (value.parent !== undefined) {
      const parent = value.parent;
      const parentOk = Array.isArray(parent)
        ? parent.length === 2 && ['reply', 'quote', 'root'].includes(parent[0])
          && typeof parent[1] === 'string' && parent[1].length <= 800
        : !!(parent && typeof parent === 'object' && !Array.isArray(parent)
          && Object.keys(parent).every((key) => ['relation', 'text'].includes(key))
          && ['reply', 'quote', 'root'].includes(parent.relation)
          && typeof parent.text === 'string' && parent.text.length <= 800);
      if (!parentOk) return false;
    }
    return value.time === undefined || validTime(value.time);
  }
  function isAllowedAIContextCatalog(value) {
    if (typeof value === 'undefined') return true;
    if (!value || typeof value !== 'object' || Array.isArray(value)
      || Object.keys(value).some((key) => !['works', 'defaults'].includes(key))
      || !Array.isArray(value.works) || value.works.length > 80) return false;
    const worksOk = value.works.every((work) => work && typeof work === 'object' && !Array.isArray(work)
      && Object.keys(work).every((key) => ['id', 'title', 'description', 'sources', 'confidence', 'revision'].includes(key))
      && /^w\d{1,3}$/.test(String(work.id || ''))
      && typeof work.title === 'string' && work.title.length <= 240
      && typeof work.description === 'string' && work.description.length <= 800
      && Array.isArray(work.sources) && work.sources.length <= 4
      && work.sources.every((source) => ['title', 'description', 'page_state', 'dom'].includes(source))
      && ['reliable', 'partial', 'missing'].includes(work.confidence)
      && typeof work.revision === 'string' && /^[a-z0-9_-]{1,64}$/i.test(work.revision));
    if (!worksOk || value.defaults === undefined) return worksOk;
    const defaults = value.defaults;
    return defaults && typeof defaults === 'object' && !Array.isArray(defaults)
      && Object.keys(defaults).every((key) => ['workId', 'partId', 'sufficiency'].includes(key))
      && /^w\d{1,3}$/.test(String(defaults.workId || ''))
      && (defaults.partId === undefined || /^p\d{1,3}$/.test(String(defaults.partId || '')))
      && ['sufficient', 'partial', 'insufficient', 'not_applicable'].includes(defaults.sufficiency)
      && value.works.some((work) => work.id === defaults.workId);
  }
  ${isAllowedAINear}
  function isAllowedAIRequestData(data) {
    if (typeof data !== 'string' || data.length > 256 * 1024) return false;
    let body;
    try { body = JSON.parse(data); } catch (error) { return false; }
    if (!body || typeof body !== 'object' || Array.isArray(body)
      || Object.keys(body).some((key) => !['model', 'temperature', 'messages'].includes(key))
      || typeof body.model !== 'string' || body.model.length > 120
      || typeof body.temperature !== 'number' || !Array.isArray(body.messages) || body.messages.length !== 2) return false;
    if (body.messages.some((message) => !message || typeof message !== 'object'
      || !['system', 'user'].includes(message.role) || typeof message.content !== 'string'
      || message.content.length > 256 * 1024)) return false;
    let input;
    try { input = JSON.parse(body.messages[1].content); } catch (error) { return false; }
    if (!input || typeof input !== 'object' || Array.isArray(input)
      || Object.keys(input).some((key) => !['promptSchemaVersion', 'contextSchemaVersion', 'rules', 'ruleCatalog', 'contextCatalog', 'profile', 'examples', 'verificationSources', 'items'].includes(key))
      || input.promptSchemaVersion !== 1
      || (input.contextSchemaVersion !== undefined && input.contextSchemaVersion !== 1 && input.contextSchemaVersion !== 2)
      || !Array.isArray(input.rules) || input.rules.length > 32
      || (input.ruleCatalog !== undefined && (!Array.isArray(input.ruleCatalog) || input.ruleCatalog.length > 32
        || input.ruleCatalog.some((rule) => !rule || typeof rule !== 'object' || Array.isArray(rule)
          || Object.keys(rule).some((key) => !['id', 'text'].includes(key))
          || !/^ai_[a-z0-9_-]{1,80}$/i.test(String(rule.id || ''))
          || typeof rule.text !== 'string' || rule.text.length > 500)))
      || !isAllowedAIContextCatalog(input.contextCatalog)
      || !input.profile || typeof input.profile !== 'object' || Array.isArray(input.profile)
      || Object.keys(input.profile).some((key) => !['schemaVersion', 'language', 'objective', 'blockCriteria', 'allowCriteria', 'priority', 'reviewRequired', 'acceptedPreferences'].includes(key))
      || input.profile.schemaVersion !== 1
      || typeof input.profile.language !== 'string' || input.profile.language.length > 24
      || typeof input.profile.objective !== 'string' || input.profile.objective.length > 500
      || !Array.isArray(input.profile.blockCriteria) || input.profile.blockCriteria.length > 24
      || !Array.isArray(input.profile.allowCriteria) || input.profile.allowCriteria.length > 24
      || !Array.isArray(input.profile.priority) || input.profile.priority.length > 3
      || !Array.isArray(input.profile.acceptedPreferences) || input.profile.acceptedPreferences.length > 16
      || !Array.isArray(input.examples) || input.examples.length > 8
      || !Array.isArray(input.items) || input.items.length > 80) return false;
    const profileTextListsOk = input.profile.blockCriteria.concat(input.profile.allowCriteria, input.profile.acceptedPreferences)
      .every((value) => typeof value === 'string' && value.length <= 300);
    const examplesOk = input.examples.every((example) => example && typeof example === 'object' && !Array.isArray(example)
      && Object.keys(example).every((key) => ['role', 'label', 'kind', 'contentType', 'text', 'reasonCode', 'note'].includes(key))
      && example.role === 'readonly_feedback'
      && (example.label === 'positive' || example.label === 'negative')
      && (example.kind === 'comment' || example.kind === 'danmaku' || example.kind === 'content')
      && typeof example.contentType === 'string' && AI_CONTENT_TYPES.has(example.contentType)
      && typeof example.text === 'string' && example.text.length <= 800
      && typeof example.reasonCode === 'string' && example.reasonCode.length <= 32
      && typeof example.note === 'string' && example.note.length <= 240);
    return profileTextListsOk && examplesOk
      && input.profile.priority.every((value) => typeof value === 'string' && ['keyword', 'manual', 'ai'].includes(value))
      && input.rules.every((rule) => typeof rule === 'string' && rule.length <= 500)
      && isAllowedVerificationSources(input.verificationSources)
      && input.items.every((item) => item && typeof item === 'object' && !Array.isArray(item)
        && Object.keys(item).every((key) => ['id', 'kind', 'contentType', 'title', 'text', 'context', 'near'].includes(key))
        && typeof item.id === 'string' && item.id.length <= 80
        && (item.kind === 'comment' || item.kind === 'danmaku' || item.kind === 'content')
        && typeof item.contentType === 'string' && AI_CONTENT_TYPES.has(item.contentType)
        && (item.title === undefined || (typeof item.title === 'string' && item.title.length <= 240))
        && typeof item.text === 'string' && item.text.length <= 800
        && isAllowedAIContext(item.context) && isAllowedAINear(item, input));
  }
  function normalizeAllowedRequest(details) {
    const method = String(details && details.method || 'GET').toUpperCase();
    const url = normalizeAllowedUrl(details && details.url);
    if (method === 'GET' && url && details && details.data == null
      && (!details.headers || Object.keys(details.headers).length === 0)) {
      return { url, method, headers: {}, data: undefined };
    }
    const aiUrl = normalizeLoopbackAIUrl(details && details.url);
    const headers = normalizeAIHeaders(details && details.headers);
    if (method === 'POST' && aiUrl && headers && isAllowedAIRequestData(details && details.data)) {
      return { url: aiUrl, method, headers, data: details.data };
    }
    if (method === 'POST' && aiUrl && headers && isAllowedFactRequestData(details && details.data)) {
      return { url: aiUrl, method, headers, data: details.data };
    }
    const directUrl = details && details.__obTransport === 'direct' ? normalizeDirectAIUrl(details.url) : '';
    if (method === 'POST' && directUrl && headers && isAllowedAIRequestData(details && details.data)) {
      return { url: directUrl, method, headers, data: details.data, transport: 'direct' };
    }
    return null;
  }
  function failReady(reason) {
    if (readySettled) return;
    readySettled = true;
    bridgeStatus.state = 'degraded';
    bridgeStatus.reason = String(reason || 'ready-timeout');
    if (readyTimer) { clearTimer(readyTimer); readyTimer = 0; }
    readyChunks.clear();
    readyReject(new Error('OmniBlock extension bridge unavailable: ' + bridgeStatus.reason));
  }
  function requestReady() {
    if (ready || readySettled) return;
    if (readyAttempts >= MAX_READY_ATTEMPTS) { failReady('ready-timeout'); return; }
    readyAttempts++;
    bridgeStatus.attempts = readyAttempts;
    const requestId = 'ready_' + (++requestSequence);
    readyRequests.add(requestId);
    post({ type: 'ready-request', requestId }).catch(() => {});
    const delay = Math.min(800, 50 * (2 ** (readyAttempts - 1)));
    readyTimer = setTimer(requestReady, delay);
  }
  function notifyValueChange(key, change) {
    const previous = Object.prototype.hasOwnProperty.call(values, key) ? values[key] : undefined;
    if (change && change.removed) delete values[key];
    else if (change) values[key] = change.newValue;
    const callbacks = listeners.get(key) || [];
    callbacks.slice().forEach((callback) => {
      try { callback(key, previous, change && change.removed ? undefined : change.newValue, true); } catch (error) {}
    });
  }

  async function handleMessage(message) {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'ready-values-chunk') {
      // OB-BRIDGE-001：聚齐隔离世界的分块快照后再进入就绪。任何一块缺失都
      // 不 settle——ready-request 的既有 8 次重试会带来全新的完整分块集。
      if (readySettled) return;
      const chunkRequestId = String(message.requestId || '');
      if (!readyRequests.has(chunkRequestId)) return;
      const total = Number(message.total);
      const chunkIndex = Number(message.index);
      const piece = typeof message.piece === 'string' ? message.piece : '';
      if (!Number.isInteger(total) || total < 1 || total > MAX_READY_CHUNKS
        || !Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= total) return;
      let state = readyChunks.get(chunkRequestId);
      if (!state || state.total !== total) { state = { total, pieces: new Map() }; readyChunks.set(chunkRequestId, state); }
      if (state.pieces.has(chunkIndex)) return;
      state.pieces.set(chunkIndex, piece);
      if (state.pieces.size < state.total) return;
      readyChunks.delete(chunkRequestId);
      readyRequests.clear();
      let snapshot = null;
      try { snapshot = JSON.parse(Array.from({ length: state.total }, (_, i) => state.pieces.get(i) || '').join('')); }
      catch (error) { return; }
      if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return;
      Object.keys(values).forEach((key) => delete values[key]);
      for (const key of Object.keys(snapshot)) if (isAllowedStorageKey(key)) values[key] = snapshot[key];
      ready = true;
      readySettled = true;
      readyChunks.clear();
      bridgeStatus.state = 'ready';
      bridgeStatus.reason = '';
      if (readyTimer) { clearTimer(readyTimer); readyTimer = 0; }
      // OB-STORE-001：先让隔离世界锁存 ready-ack，再放行用户脚本（FIFO 保证
      // 隔离世界的 set/remove 门控在存储快照投递完成后才解锁）。
      post({ type: 'ready-ack' }).catch(() => {});
      readyResolve();
      return;
    }
    if (message.type === 'ready-response') {
      if (!readyRequests.has(String(message.requestId || '')) || readySettled) return;
      readyRequests.clear();
      Object.keys(values).forEach((key) => delete values[key]);
      for (const key of Object.keys(message.values || {})) if (isAllowedStorageKey(key)) values[key] = message.values[key];
      if (message.error) { failReady(String(message.error || 'storage-unavailable')); return; }
      ready = true;
      readySettled = true;
      bridgeStatus.state = 'ready';
      bridgeStatus.reason = '';
      if (readyTimer) { clearTimer(readyTimer); readyTimer = 0; }
      // OB-STORE-001：先让隔离世界锁存 ready-ack，再放行用户脚本。post 链是
      // FIFO：ready-ack 先入队，用户脚本最早也只能在 extensionReady 落定后才发
      // 'set'/'remove'，因此隔离世界一定先看到 ready-ack 再放行写入。
      post({ type: 'ready-ack' }).catch(() => {});
      readyResolve();
      return;
    }
    if (message.type === 'storage-changed') {
      for (const key of Object.keys(message.changes || {})) notifyValueChange(key, message.changes[key]);
      return;
    }
    if (message.type === 'xhr-response') {
      const callback = xhrCallbacks.get(String(message.id || ''));
      if (!callback) return;
      xhrCallbacks.delete(String(message.id || ''));
      if (message.ok) {
        try { if (callback.onload) callback.onload(message); } catch (error) {}
      } else {
        try {
          if (message.timeout && callback.ontimeout) callback.ontimeout();
          else if (callback.onerror) callback.onerror(new Error(message.error || 'GM_xmlhttpRequest failed'));
        } catch (error) {}
      }
    }
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== location.origin || !event.data
      || event.data.channel !== CHANNEL || event.data.source !== EXPECTED_SOURCE) return;
    receiveChain = receiveChain.catch(() => {}).then(async () => {
      const message = await verifyEnvelope(event.data);
      if (!message) { bridgeStatus.rejectedMessages++; return; }
      await handleMessage(message);
    });
  });

  window.__OB_EXTENSION_READY__ = () => readyPromise;
  const GM_getValue = (key, fallback) => isAllowedStorageKey(key)
    && Object.prototype.hasOwnProperty.call(values, key) ? values[key] : fallback;
  const GM_setValue = (key, value) => {
    const normalized = String(key || '');
    // OB-STORE-001：桥接未就绪（degraded）时拒绝一切写入并计数——此时页面只有
    // 默认空存储，写入会用空态覆盖真实名单；即使上层误调用也不得 post 'set'。
    if (!ready) { bridgeStatus.blockedWrites++; return; }
    let serialized = '';
    try { serialized = JSON.stringify(value); } catch (error) { return; }
    if (!isAllowedStorageKey(normalized) || serialized.length > MAX_VALUE_CHARS) return;
    values[normalized] = value;
    post({ type: 'set', key: normalized, value });
  };
  const GM_deleteValue = (key) => {
    const normalized = String(key || '');
    if (!ready) { bridgeStatus.blockedWrites++; return; }
    if (!isAllowedStorageKey(normalized)) return;
    delete values[normalized];
    post({ type: 'remove', key: normalized });
  };
  const GM_addValueChangeListener = (key, callback) => {
    if (typeof callback !== 'function' || !isAllowedStorageKey(key)) return 0;
    const normalized = String(key || '');
    const list = listeners.get(normalized) || [];
    list.push(callback); listeners.set(normalized, list);
    return list.length;
  };
  const GM_addStyle = (css) => {
    const style = document.createElement('style');
    style.textContent = String(css || '');
    (document.head || document.documentElement || document.body).appendChild(style);
  };
  const GM_registerMenuCommand = () => {};
  const GM_xmlhttpRequest = (details) => {
    const request = normalizeAllowedRequest(details);
    if (!request) {
      setTimer(() => { try { if (details && details.onerror) details.onerror(new Error('request-not-allowed')); } catch (error) {} }, 0);
      return { abort() {} };
    }
    const id = 'xhr_' + (++requestSequence);
    xhrCallbacks.set(id, details || {});
    const transportType = request.transport === 'direct' ? 'direct-ai' : 'xhr';
    post({ type: transportType, id, url: request.url, method: request.method,
      headers: request.headers, data: request.data, timeout: details && details.timeout });
    return { abort: () => { xhrCallbacks.delete(id); post({ type: request.transport === 'direct' ? 'direct-ai-abort' : 'xhr-abort', id }); } };
  };
  const GM_openInTab = (url) => {
    const normalizedUrl = normalizeAllowedUrl(url);
    if (normalizedUrl === 'https://raw.githubusercontent.com/a2787/ub-utils/master/omniblock.user.js') {
      return window.open(normalizedUrl, '_blank', 'noopener');
    }
    return null;
  };
  const GM_info = { script: {
    name: '本地内容过滤增强', version: '__OB_VERSION__', namespace: 'https://github.com/a2787/ub-utils',
  } };
  window.__OB_EXTENSION_RUNTIME__ = {
    mode: '__OB_RUNTIME_MODE__', version: '__OB_VERSION__', build: '__OB_BUILD__', bridge: bridgeStatus,
  };
  window.__OB_EXTENSION_OPEN_OPTIONS__ = () => {
    post({ type: 'open-options' });
    return true;
  };
  requestReady();
`;

fs.mkdirSync(OUTPUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUTPUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
fs.writeFileSync(path.join(OUTPUT_DIR, 'bridge-isolated.js'), isolatedBridge
  .replaceAll('__OB_BRIDGE_SECRET__', bridgeSecret), 'utf8');
const productServiceWorkerExtraPath = path.join(ROOT, 'extension', 'service-worker-extra.js');
const serviceWorkerOutput = PRODUCT_MODE && fs.existsSync(productServiceWorkerExtraPath)
  ? serviceWorker + '\n' + fs.readFileSync(productServiceWorkerExtraPath, 'utf8')
  : serviceWorker;
fs.writeFileSync(path.join(OUTPUT_DIR, 'bridge-service-worker.js'), serviceWorkerOutput, 'utf8');
const runtimeMain = mainBridge
  .replaceAll('__OB_BRIDGE_SECRET__', bridgeSecret)
  .replaceAll('__OB_VERSION__', version)
  .replaceAll('__OB_BUILD__', build)
  .replaceAll('__OB_RUNTIME_MODE__', PRODUCT_MODE ? 'persistent-extension' : 'persistent-dev-extension')
  + '\nwindow.__OB_TEST_HOOKS__ = "omniblock-test-only";\n' + source + '\n})();\n';
fs.writeFileSync(path.join(OUTPUT_DIR, 'runtime-main.js'), runtimeMain, 'utf8');

if (PRODUCT_MODE) {
  for (const file of ['options.html', 'options.js', 'popup.html', 'popup.js', 'extension.css']) {
    const sourceFile = path.join(ROOT, 'extension', file);
    if (!fs.existsSync(sourceFile)) throw new Error('正式扩展缺少资源：' + file);
    fs.copyFileSync(sourceFile, path.join(OUTPUT_DIR, file));
  }
  const syncSource = path.join(ROOT, 'sync', 'sync-core.js');
  if (!fs.existsSync(syncSource)) throw new Error('正式扩展缺少同步核心：sync/sync-core.js');
  fs.copyFileSync(syncSource, path.join(OUTPUT_DIR, 'sync-core.js'));
}

const sourceHash = crypto.createHash('sha256').update(source).digest('hex');
const buildReport = {
  status: 'built',
  directory: path.relative(ROOT, OUTPUT_DIR).replaceAll(path.sep, '/'),
  version,
  build,
  sourceHash,
  pages: 'new matching documents load automatically; no per-page source injection',
};
if (require.main === module) console.log(JSON.stringify(buildReport, null, 2));

module.exports = { ROOT, OUTPUT_DIR, version, build, sourceHash, buildReport };
