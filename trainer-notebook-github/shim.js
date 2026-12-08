// Подменяет возможности Claude (хранилище, картинки, скачивание, уведомления) локальными — для версии .exe
(() => {
  const N = window.native; if (!N) return;
  window.__ttStandalone = true;
  window.__ttHttp = (url) => N.http(url);
  window.__ttLibs = { pdf: 'lib/html2pdf.bundle.min.js', zip: 'lib/jszip.min.js' };
  const docs = new Map();
  const meta = { fromCache: false, hasPendingWrites: false };
  const mk = (id, d) => ({ id, exists: true, data: () => d, metadata: meta });
  const ready = N.load().then(all => { for (const [k, v] of Object.entries(all || {})) docs.set(k, v); });
  const err = (code, e) => ({ code, message: String(e && e.message || e) });
  const db = {
    collection: () => ({
      onSnapshot(next, onErr) {
        ready.then(() => {
          const list = [...docs].map(([id, d]) => mk(id, d));
          next({ docs: list, size: list.length, empty: !list.length, metadata: meta,
                 docChanges: () => list.map((doc, i) => ({ type: 'added', doc, oldIndex: -1, newIndex: i })) });
        }).catch(e => onErr && onErr(err('unavailable', e)));
        return () => {};
      }
    }),
    doc: (p) => { const id = p.split('/').pop(); return {
      id, path: p,
      async set(d) { const c = JSON.parse(JSON.stringify(d)); docs.set(id, c); try { await N.set(id, c); } catch (e) { throw err('unavailable', e); } },
      async delete() { docs.delete(id); try { await N.del(id); } catch (e) { throw err('unavailable', e); } },
      async get() { return { id, exists: docs.has(id), data: () => docs.get(id), metadata: meta }; }
    }; }
  };
  const assets = {
    async upload(blob, o) {
      const type = (o && o.type) || blob.type || 'application/octet-stream';
      const bytes = new Uint8Array(await blob.arrayBuffer());
      try { const id = await N.media(bytes, type); return { id, url: '/_blob/' + id, sizeBytes: bytes.length, contentType: type }; }
      catch (e) { throw err('upstream_error', e); }
    }
  };
  const downloads = {
    async save({ filename, data }) {
      let payload = data;
      if (data instanceof Blob) payload = new Uint8Array(await data.arrayBuffer());
      else if (data instanceof ArrayBuffer) payload = new Uint8Array(data);
      else if (ArrayBuffer.isView(data)) payload = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      const r = await N.save(filename, payload);
      if (r !== 'saved') throw err('declined', 'declined');
      return { status: 'saved' };
    }
  };
  const desktop = {
    install: { state: async () => 'unavailable', request: async () => 'unavailable' },
    app: { dock: { setIcon: async () => ({ written: false }), setBadge: async () => false } },
    permissions: { state: async () => 'granted', request: async () => ({ notifications: 'granted' }), manage: async () => {} },
    notification: { show: async (o) => { await N.notify(String(o && o.body || '')); } }
  };
  const caps = { db, assets, downloads, desktop };
  window.claude = { use: async (n) => caps[n] || null };

  // Плашка обновления
  const bar = () => {
    let b = document.getElementById('updBar');
    if (!b) {
      b = document.createElement('div'); b.id = 'updBar';
      b.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:80;display:flex;gap:12px;align-items:center;padding:10px 14px;border-radius:12px;background:#1b1c1f;color:#fff;font:14px "Golos Text",system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.3);max-width:calc(100% - 32px)';
      document.body.appendChild(b);
    }
    return b;
  };
  N.onUpdate((s) => {
    if (!document.body) return;
    if (s.state === 'downloading') { const b = bar(); b.textContent = 'Скачиваю обновление ' + s.version + (s.percent ? ' — ' + s.percent + '%' : '…'); }
    else if (s.state === 'ready') {
      const b = bar(); b.textContent = 'Готова версия ' + s.version + '. ';
      const btn = document.createElement('button'); btn.textContent = 'Перезапустить и обновить';
      btn.style.cssText = 'border:0;border-radius:8px;background:#ff7a2a;color:#fff;font:600 14px inherit;padding:8px 12px;cursor:pointer';
      btn.onclick = () => N.installUpdate(); b.appendChild(btn);
    } else if (s.state === 'none' && s.manual) { const b = bar(); b.textContent = 'У вас последняя версия (' + s.version + ')'; setTimeout(() => b.remove(), 4000); }
    else if (s.state === 'error' && s.manual) { const b = bar(); b.textContent = 'Не удалось проверить обновления: ' + (s.message || ''); setTimeout(() => b.remove(), 7000); }
  });
})();
