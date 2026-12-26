'use strict';

// 由 packModel 调用方用 String(embedBrowser) 内联。每页共用一个实例。
module.exports = function embedBrowser(engine, tokenizer) {
  const model = engine(tokenizer, {});
  let session, wake, generation = 0, tail = Promise.resolve();

  function invalidate() {
    ++generation;
    wake?.(); // pagehide 后定时器可能被冻结，释放不能等下一帧。
    return generation;
  }

  function yieldToPage() {
    return new Promise(resolve => {
      wake = () => {
        clearTimeout(timer);
        wake = undefined;
        resolve();
      };
      const timer = setTimeout(wake, 0);
    });
  }

  // 只串行访问会话。立即作废旧请求，但等 run 和张量清理结束后才释放。
  function enqueue(task) {
    const result = tail.then(task);
    tail = result.then(() => {}, () => {});
    return result;
  }

  function bytes(id) {
    const src = document.getElementById(id).textContent.trim();
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(src);
    return Uint8Array.from(atob(src), c => c.charCodeAt(0));
  }

  async function open() {
    const url = URL.createObjectURL(new Blob([bytes('glue')], {type:'text/javascript'}));
    try {
      ort.env.logLevel = 'fatal';
      Object.assign(ort.env.wasm, {
        numThreads:1, proxy:false, wasmPaths:{mjs:url}, wasmBinary:bytes('wasm')
      });
      session = await ort.InferenceSession.create(bytes('model'), {executionProviders:['wasm']});
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function close() {
    const old = session;
    session = undefined;
    if (old) await old.release();
  }

  async function one(ids, current) {
    const tensors = new Set();
    function make(values) {
      const t = new ort.Tensor('int64', BigInt64Array.from(values, BigInt), [1, ids.length]);
      tensors.add(t);
      return t;
    }
    try {
      const layers = await session.run({
        input_ids:make(ids), token_type_ids:make(ids.map(() => 0)),
        attention_mask:make(ids.map(() => 1))
      });
      for (const t of Object.values(layers)) tensors.add(t);
      if (!current()) return null;
      const cls = model.embedding(layers.last_hidden_state, ids.length);
      const norm = Math.hypot(...cls);
      return Array.from(cls, x => x / norm);
    } finally {
      let failure;
      for (const t of tensors) {
        try { t.dispose(); } catch (err) { failure = err; }
      }
      if (failure) throw failure;
    }
  }

  async function encode(texts, isCurrent = () => true, progress = () => {}) {
    if (!Array.isArray(texts) || texts.length < 1 || texts.length > 50)
      throw RangeError('每批需 1 至 50 句。');
    const rows = [...texts];
    if (rows.some(x => typeof x !== 'string')) throw TypeError('只接受字符串。');
    const ticket = invalidate();
    const current = () => ticket === generation && isCurrent() && ticket === generation;
    return enqueue(async () => {
      const vectors = [];
      try {
        for (const text of rows) {
          if (!current()) return null;
          const ids = model.tokens(text);
          if (!session) await open();
          if (!current()) return null;
          const vector = await one(ids, current);
          if (!vector || !current()) return null;
          vectors.push(vector);
          progress(vectors.length, rows.length);
          // 单线程 WASM 的 Promise 可能只让出微任务，留给输入和 pagehide 一次机会。
          if (vectors.length < rows.length && current()) await yieldToPage();
        }
        return current() ? vectors : null;
      } catch (err) {
        await close();
        if (!current()) return null;
        throw err;
      }
    });
  }

  function release() {
    invalidate();
    return enqueue(close);
  }

  return {encode, release};
};
