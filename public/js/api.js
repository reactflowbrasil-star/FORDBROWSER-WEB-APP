/* Small fetch wrapper with an in-memory cache and a readable error type. */
(function () {
  const cache = new Map();
  const TTL = 5 * 60 * 1000;

  async function get(path, params) {
    const url = new URL(String(path).replace(/^\/+/, ''), document.baseURI);
    if (params) Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
    });
    const key = url.pathname + url.search;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.t < TTL) return hit.v;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error('Falha ao carregar (' + res.status + ')');
    const data = await res.json();
    if (data && data.error) throw new Error(data.error);
    cache.set(key, { t: Date.now(), v: data });
    return data;
  }

  window.API = {
    home: (channelId) => get('/api/home', { channel_id: channelId || 467 }),
    streaming: () => get('/api/streaming'),
    classification: (p) => get('/api/classification', p),
    search: (kw, typePid) => get('/api/search', { kw, type_pid: typePid || 0 }),
    hot: () => get('/api/hot'),
    topic: (id) => get('/api/topic', { topic_id: id }),
    detail: (id) => get('/api/detail', { vod_id: id }),
    trailer: (title, year) => get('/api/trailer', { title, year }),
    clear: () => cache.clear(),
  };
})();
