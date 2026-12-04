/* FordBrowser / Freecine web app — vanilla SPA */
(function () {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const icon = (name, cls) => `<svg class="icon ${cls || ''}"><use href="#i-${name}"></use></svg>`;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n, d) => { const v = Number(n); return Number.isFinite(v) ? v : (d || 0); };
  const fmt = (n) => new Intl.NumberFormat('pt-BR').format(n || 0);
  const IMG_FALLBACK = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450"><rect width="100%" height="100%" fill="#0d1a29"/><g fill="none" stroke="#25364a" stroke-width="2"><circle cx="150" cy="205" r="38"/><path d="M150 180v50M125 205h50"/></g><text x="150" y="285" fill="#3d4c60" font-family="Arial" font-size="13" text-anchor="middle">FordBrowser</text></svg>');
  const DEMO_STREAMS = [
    'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    'https://test-streams.mux.dev/tos_ismc/main.m3u8',
    'https://test-streams.mux.dev/pts_shift/master.m3u8',
    'https://test-streams.mux.dev/dai-discontinuity-deltatre/manifest.m3u8'
  ];
  const TAG_MAP = {
    '冒险':'Aventura','奇幻':'Fantasia','家庭':'Família','科幻':'Ficção científica','动作':'Ação','動作':'Ação',
    '喜剧':'Comédia','犯罪':'Crime','恐怖':'Terror','惊悚':'Suspense','剧情':'Drama','动画':'Animação',
    '爱情':'Romance','纪录片':'Documentário','战争':'Guerra','音乐':'Música','悬疑':'Mistério','武侠':'Artes marciais',
    '古装':'Época','真人秀':'Reality show','戏曲':'Ópera','肥皂剧':'Novela','运动':'Esporte','历史':'História',
    '传记':'Biografia','西部':'Faroeste','歌舞':'Musical','黑色电影':'Film noir','灾难':'Catástrofe','鬼怪':'Sobrenatural',
    '冒险片':'Aventura','科幻片':'Ficção científica','动作片':'Ação','喜剧片':'Comédia','恐怖片':'Terror'
  };
  const MAIN_TABS = ['home', 'rank', 'category', 'promotion', 'mine'];
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  };

  const state = {
    route: '',
    screen: 'home',
    params: {},
    home: null,
    channelId: Number(LS.get('ford_channel', 467)) || 467,
    rankData: null,
    rankTopic: 0,
    classData: null,
    classType: 1,
    classFilters: { type: 'Tudo', year: 'Tudo', sort: 'Popularidade' },
    searchKw: '',
    searchType: 0,
    searchData: null,
    searchTimer: null,
    hotData: null,
    detail: null,
    detailId: 0,
    pendingVod: null,
    user: LS.get('ford_user', null),
    favorites: LS.get('ford_favorites', []),
    history: LS.get('ford_history', []),
    downloads: LS.get('ford_downloads', []),
    comments: LS.get('ford_comments', {}),
    adult: !!LS.get('ford_adult', false),
    language: LS.get('ford_language', 'pt-BR'),
    seed: LS.get('ford_seed', null),
  };
  if (!state.seed) { state.seed = Math.random().toString(36).slice(2, 10).toUpperCase(); LS.set('ford_seed', state.seed); }

  const VIEW = $('#view');
  const TOPBAR = $('#topbar');
  const TABBAR = $('#tabbar');

  /* ---------- data helpers ---------- */
  function normVod(v) {
    v = v || {};
    const total = Math.max(1, (v.vod_collection && v.vod_collection.length) || Math.max(num(v.vod_total), num(v.vod_serial)) || 1);
    return {
      raw: v,
      id: num(v.id || v.vod_id),
      name: v.vod_name || v.name || 'Sem título',
      pic: v.vod_pic || v.pic || '',
      year: v.vod_year || '',
      area: v.vod_area || '',
      tags: String(v.vod_tag || '').split(/[,/]/).map((s) => s.trim()).filter(Boolean).map((t) => TAG_MAP[t] || t),
      actors: v.vod_actor || '',
      director: v.vod_director || '',
      score: num(v.vod_douban_score),
      total,
      serial: num(v.vod_serial),
      isEnd: num(v.vod_isend) === 1,
      typePid: num(v.type_pid),
      blurb: v.vod_blurb || v.vod_en || '',
      country: v.production_country || '',
      clicks: num(v.click_count),
      episodes: total,
      rawCollection: v.vod_collection || null,
      series: v.series_info || null
    };
  }

  function vodFromAny(v) {
    if (!v) return null;
    if (v.vod_info) return normVod(v.vod_info);
    return normVod(v);
  }

  function posterCard(v, opts) {
    opts = opts || {};
    const n = v.vod_name ? normVod(v) : v;
    const badge = n.total > 1 ? `<span class="ep">${n.total} eps</span>` : '';
    const hot = opts.hot ? `<span class="hot">TOP</span>` : '';
    return `<article class="poster-card" data-vod="${n.id}" role="button" tabindex="0">
      <div class="poster">
        <img loading="lazy" src="${esc(n.pic)}" alt="${esc(n.name)}" onerror="this.onerror=null;this.src='${IMG_FALLBACK}'">
        ${n.score ? `<span class="rating">${icon('star')}${n.score.toFixed(1)}</span>` : ''}
        ${hot}${badge}
      </div>
      <div class="p-title">${esc(n.name)}</div>
      <div class="p-meta">${n.year ? `<span>${esc(n.year)}</span>` : ''}${n.area ? '<i class="dot"></i><span>' + esc(n.area) + '</span>' : ''}</div>
    </article>`;
  }

  function emptyState(iconName, title, text, action) {
    return `<div class="empty"><div class="e-icon">${icon(iconName)}</div><b>${esc(title)}</b><p>${esc(text || '')}</p>${action || ''}</div>`;
  }

  function skeletonRow() {
    return `<div class="sk-row">${Array.from({ length: 4 }).map(() => `<div class="sk-card"><div class="skeleton sk-poster"></div><div class="skeleton sk-line"></div><div class="skeleton sk-line short"></div></div>`).join('')}</div>`;
  }

  function pageHead(title, subtitle) {
    return `<div class="sub-head"><button class="icon-btn small" data-back aria-label="Voltar">${icon('back')}</button><div class="sub-head-txt"><h1 class="page-title">${esc(title)}</h1>${subtitle ? `<p class="page-sub">${esc(subtitle)}</p>` : ''}</div></div>`;
  }

  /* ---------- ui helpers ---------- */
  function toast(msg, type) {
    const root = $('#toast-root');
    const el = document.createElement('div');
    el.className = 'toast' + (type === 'error' ? ' error' : '');
    el.innerHTML = `${icon(type === 'error' ? 'info' : 'check')}<span>${esc(msg)}</span>`;
    root.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateY(6px)'; el.style.transition = '.2s'; }, 2400);
    setTimeout(() => el.remove(), 2700);
  }

  function openSheet(html, onOpen) {
    closeSheet();
    const mask = document.createElement('div');
    mask.className = 'sheet-mask';
    mask.innerHTML = `<div class="sheet"><div class="sheet-grip"></div>${html}</div>`;
    $('#sheet-root').appendChild(mask);
    requestAnimationFrame(() => mask.classList.add('open'));
    mask.addEventListener('click', (e) => { if (e.target === mask) closeSheet(); });
    if (onOpen) onOpen(mask);
    return mask;
  }
  function closeSheet() {
    const m = $('#sheet-root .sheet-mask');
    if (!m) return;
    m.classList.remove('open');
    setTimeout(() => m.remove(), 280);
  }

  function modal(title, text, actions) {
    const mask = document.createElement('div');
    mask.className = 'modal-mask';
    mask.innerHTML = `<div class="modal"><h3>${esc(title)}</h3><p>${text}</p><div class="modal-actions">${actions || `<button class="btn primary" data-modal-close>Entendi</button>`}</div></div>`;
    $('#overlay-root').appendChild(mask);
    requestAnimationFrame(() => mask.classList.add('open'));
    mask.addEventListener('click', (e) => {
      if (e.target === mask || e.target.closest('[data-modal-close]')) {
        mask.classList.remove('open');
        setTimeout(() => mask.remove(), 220);
      }
    });
    return mask;
  }

  function closeModal() {
    const m = $('#overlay-root .modal-mask');
    if (m) { m.classList.remove('open'); setTimeout(() => m.remove(), 220); }
  }

  function setTopbar() {
    const main = MAIN_TABS.includes(state.screen);
    if (state.screen === 'home') {
      TOPBAR.style.display = '';
      TOPBAR.innerHTML = `<div class="brand-row">
        <div class="brand-left">
          <img class="brand-logo" src="assets/logo.webp" alt="">
          <div><div class="brand-name">Ford<em>Browser</em></div><div class="brand-tag">STREAMING</div></div>
        </div>
        <button class="search-pill" data-nav="search" style="max-width:none">
          ${icon('search')}<span class="marquee"><span>Título / Ator / Diretor&nbsp;&nbsp;•&nbsp;&nbsp;Busque seu filme favorito&nbsp;&nbsp;•&nbsp;&nbsp;</span></span>
        </button>
        <button class="icon-btn" data-nav="history" aria-label="Histórico">${icon('clock')}</button>
      </div>`;
    } else {
      TOPBAR.style.display = 'none';
      TOPBAR.innerHTML = '';
    }
    TABBAR.style.display = main ? '' : 'none';
    $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === state.screen));
  }

  function setScreen(screen, params) {
    state.screen = screen;
    state.params = params || {};
    setTopbar();
  }

  function scrollTop() { window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' }); }

  function nav(hash) {
    if (location.hash === hash) { router(); return; }
    location.hash = hash;
  }

  /* ---------- persistence ---------- */
  function saveUser() { LS.set('ford_user', state.user); }
  function saveFavorites() { LS.set('ford_favorites', state.favorites); }
  function saveHistory() { LS.set('ford_history', state.history); }
  function saveDownloads() { LS.set('ford_downloads', state.downloads); }
  function saveComments() { LS.set('ford_comments', state.comments); }

  function isFavorite(id) { return state.favorites.some((f) => Number(f.id) === Number(id)); }
  function toggleFavorite(v) {
    const n = normVod(v);
    const i = state.favorites.findIndex((f) => Number(f.id) === n.id);
    if (i >= 0) { state.favorites.splice(i, 1); toast('Removido da Minha lista'); }
    else { state.favorites.unshift(n); toast('Adicionado à Minha lista'); }
    saveFavorites();
    return i < 0;
  }

  function pushHistory(v, episode, time, duration) {
    const n = normVod(v);
    const item = { id: n.id, name: n.name, pic: n.pic, year: n.year, area: n.area, total: n.total, episode: episode || 1, time: time || 0, duration: duration || 0, updated: Date.now() };
    state.history = state.history.filter((h) => !(Number(h.id) === n.id && Number(h.episode) === Number(item.episode)));
    state.history.unshift(item);
    state.history = state.history.slice(0, 60);
    saveHistory();
  }
  function getProgress(id, ep) {
    const p = LS.get('ford_progress', {});
    return p[`${id}:${ep}`] || null;
  }
  function setProgress(id, ep, time, duration) {
    const p = LS.get('ford_progress', {});
    p[`${id}:${ep}`] = { time, duration, updated: Date.now() };
    LS.set('ford_progress', p);
  }

  function seedFromVod(v) { state.pendingVod = v; }

  /* expose for player */
  window.Ford = {
    state, normVod, toast, openSheet, closeSheet, modal, closeModal, icon, esc, fmt, num,
    posterCard, saveHistory, pushHistory, getProgress, setProgress, seedFromVod, DEMO_STREAMS,
    IMG_FALLBACK, toggleFavorite, isFavorite, saveFavorites, saveDownloads, saveComments, saveUser,
    nav, scrollTop, render: null
  };

  /* ---------- HOME ---------- */
  function heroMarkup(banners) {
    const slides = banners.map((b, i) => {
      const n = normVod(b.vod_info || b);
      const tag = n.tags[0] || (n.total > 1 ? 'Série' : 'Filme');
      return `<div class="hero-slide" data-vod="${n.id}">
        <img src="${esc(b.banner_pic || n.pic)}" alt="${esc(n.name)}" onerror="this.onerror=null;this.src='${IMG_FALLBACK}'">
        <div class="hero-info">
          <div class="hero-kicker">${icon('fire')} Destaque FordBrowser</div>
          <div class="hero-title">${esc(n.name)}</div>
          <div class="hero-meta">
            ${n.score ? `<span class="score">${icon('star')}${n.score.toFixed(1)}</span>` : ''}
            ${n.year ? `<span>${esc(n.year)}</span>` : ''}
            <span class="tag">${esc(tag)}</span>
            ${n.total > 1 ? `<span>${n.total} episódios</span>` : ''}
          </div>
          <div class="hero-actions">
            <button class="hero-play" data-play="${n.id}">${icon('play')} Assistir</button>
            <button class="hero-more" data-vod="${n.id}">${icon('info')} Detalhes</button>
          </div>
        </div>
      </div>`;
    }).join('');
    const dots = banners.map((_, i) => `<span class="hero-dot${i === 0 ? ' active' : ''}" data-hero-dot="${i}"></span>`).join('');
    return `<div class="hero-carousel" id="hero">
      <div class="hero-track" id="hero-track">${slides}</div>
      <div class="hero-dots">${dots}</div>
    </div>`;
  }

  function homeRowMarkup(m) {
    const blocks = m.block_list || [];
    if (!blocks.length) return '';
    const first = blocks[0];
    if (first.vod_list) {
      const list = first.vod_list.slice(0, 12);
      return `<div class="section-head"><div><h2>${esc(m.module_name || first.block_name || '')}</h2><div class="sub">${esc(first.block_name || 'Selecionados para você')}</div></div>${first.topic_id ? `<button class="more" data-topic="${first.topic_id}">Mais ${icon('chevron-right')}</button>` : ''}</div>
        <div class="poster-row">${list.map((v) => posterCard(v)).join('')}</div>`;
    }
    if (first.topic_id && first.block_name) {
      return `<div class="section-head"><div><h2>${esc(m.module_name || 'Streaming')}</h2><div class="sub">Escolha uma plataforma</div></div>${first.topic_id ? `<button class="more" data-topic="${first.topic_id}">Ver tudo ${icon('chevron-right')}</button>` : ''}</div>
        <div class="platform-row">${blocks.map((b) => `<button class="platform-card" data-topic="${b.topic_id}"><img src="${esc(b.banner_pic)}" alt="" onerror="this.onerror=null;this.src='${IMG_FALLBACK}'"><span>${esc(b.block_name)}</span><span class="badge">TOP</span></button>`).join('')}</div>`;
    }
    return '';
  }

  function continueMarkup() {
    const items = state.history.slice(0, 8);
    if (!items.length) return '';
    return `<div class="section-head"><div><h2>Continuar assistindo</h2><div class="sub">Retome de onde parou</div></div><button class="more" data-nav="history">Ver tudo ${icon('chevron-right')}</button></div>
      <div class="poster-row">${items.map((h) => {
        const p = getProgress(h.id, h.episode) || { time: h.time, duration: h.duration };
        const pct = p.duration ? Math.min(100, (p.time / p.duration) * 100) : 0;
        return `<article class="poster-card" data-vod="${h.id}" data-resume="${h.episode}">
          <div class="poster"><img src="${esc(h.pic)}" alt="" onerror="this.onerror=null;this.src='${IMG_FALLBACK}'"><span class="ep">EP ${h.episode}</span>
            <div style="position:absolute;left:0;right:0;bottom:0;height:3px;background:rgba(255,255,255,.18)"><i style="display:block;height:100%;width:${pct}%;background:#ef233c"></i></div>
          </div>
          <div class="p-title">${esc(h.name)}</div>
          <div class="p-meta"><span>${pct > 0 ? Math.round(pct) + '% assistido' : 'Continuar'}</span></div>
        </article>`;
      }).join('')}</div>`;
  }

  async function renderHome() {
    setScreen('home');
    VIEW.innerHTML = `<div class="loading-center"><div class="spinner"></div><span>Carregando catálogo...</span></div>`;
    let data;
    try { data = await API.home(state.channelId); }
    catch (e) {
      VIEW.innerHTML = emptyState('wifi', 'Não foi possível carregar', 'Verifique sua conexão e tente novamente.', `<button class="btn primary sm" data-retry="home">Tentar novamente</button>`);
      return;
    }
    state.home = data;
    const channels = data.channel_list || [];
    if (channels.length && !channels.some((c) => Number(c.id) === Number(state.channelId))) state.channelId = Number(channels[0].id);
    const modules = data.channel_info || [];
    const banner = modules.find((m) => m.module_name === 'banner' || m.type === 1);
    const banners = (banner && banner.block_list || []).filter((b) => b.vod_info || b.data_id).slice(0, 8);
    const platform = modules.find((m) => m.type === 10);
    const rows = modules.filter((m) => m.type === 7 && (m.block_list || []).some((b) => (b.vod_list || []).length));
    const tabs = channels.map((c) => `<button class="chip ${Number(c.id) === Number(state.channelId) ? 'active' : ''}" data-channel="${c.id}">${esc(c.channel_name)}</button>`).join('');
    VIEW.innerHTML = `<div class="chip-row" style="margin-top:2px">${tabs}</div>
      ${banners.length ? heroMarkup(banners) : ''}
      ${continueMarkup()}
      ${platform ? homeRowMarkup(platform) : ''}
      ${rows.map(homeRowMarkup).join('')}
      <div style="height:14px"></div>`;
    initHero(banners.length);
  }

  function initHero(count) {
    if (state.heroTimer) clearInterval(state.heroTimer);
    if (!count) return;
    state.heroIndex = 0;
    const track = $('#hero-track');
    const dots = $$('[data-hero-dot]');
    const move = (i) => {
      state.heroIndex = (i + count) % count;
      if (track) track.style.transform = `translateX(-${state.heroIndex * 100}%)`;
      dots.forEach((d, di) => d.classList.toggle('active', di === state.heroIndex));
    };
    state.heroMove = move;
    state.heroTimer = setInterval(() => move(state.heroIndex + 1), 5200);
    const hero = $('#hero');
    if (hero) {
      let sx = 0, sy = 0;
      hero.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
      hero.addEventListener('touchend', (e) => {
        const dx = e.changedTouches[0].clientX - sx;
        const dy = e.changedTouches[0].clientY - sy;
        if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy)) move(state.heroIndex + (dx < 0 ? 1 : -1));
      }, { passive: true });
    }
  }

  function changeChannel(id) {
    state.channelId = Number(id);
    LS.set('ford_channel', state.channelId);
    renderHome();
  }

  /* ---------- RANK ---------- */
  function rankListMarkup(topic) {
    const list = (topic.vod_list || []).slice(0, 30);
    const max = Math.max(...list.map((v) => num(v.click_count) || 1), 1);
    return list.map((v, i) => {
      const n = normVod(v);
      const pct = Math.max(8, Math.round((n.clicks / max) * 100));
      return `<article class="rank-item" data-vod="${n.id}">
        <div class="rank-num">${i + 1}</div>
        <div class="rank-poster"><img loading="lazy" src="${esc(n.pic)}" alt="" onerror="this.onerror=null;this.src='${IMG_FALLBACK}'"></div>
        <div class="rank-info">
          <div class="t">${esc(n.name)}</div>
          <div class="m">${n.score ? `<span class="score">${icon('star')}${n.score.toFixed(1)}</span>` : ''}<span>${esc(n.year || '')}</span>${n.total > 1 ? `<span>${n.total} eps</span>` : ''}<span>${fmt(n.clicks)} views</span></div>
          <div class="bar"><i style="width:${pct}%"></i></div>
        </div>
        <button class="rank-play" data-play="${n.id}" aria-label="Assistir">${icon('play')}</button>
      </article>`;
    }).join('');
  }

  async function renderRank() {
    setScreen('rank');
    VIEW.innerHTML = `<div class="rank-hero"><h1>Tendência</h1><p>Os títulos mais assistidos agora no FordBrowser. Atualizado todos os dias.</p><div class="rank-tabs">${Array.from({ length: 4 }).map((_, i) => `<span class="rank-tab${i === 0 ? ' active' : ''}">···</span>`).join('')}</div></div><div class="loading-center"><div class="spinner"></div><span>Carregando ranking...</span></div>`;
    let data;
    try { data = await API.streaming(); }
    catch (e) { VIEW.innerHTML = pageHead('Tendência', 'Ranking FordBrowser') + emptyState('wifi', 'Ranking indisponível', 'Tente novamente em instantes.', `<button class="btn primary sm" data-retry="rank">Tentar novamente</button>`); return; }
    state.rankData = data;
    const meta = (data.topic_list && data.topic_list.topic_list) || [];
    let topics = [];
    if (meta.length) {
      const loaded = await Promise.all(meta.map(async (m) => {
        try {
          const d = await API.topic(m.id);
          const t = Object.values(d.topic_info || {})[0];
          return { id: m.id, name: m.name, vod_list: (t && t.vod_list) || [] };
        } catch (e) { return { id: m.id, name: m.name, vod_list: [] }; }
      }));
      topics = loaded.filter((t) => t.vod_list.length);
    }
    if (!topics.length) {
      const seen = new Set();
      topics = Object.values(data.topic_info || {}).filter((t) => (t.vod_list || []).length && !seen.has(t.id) && seen.add(t.id));
    }
    if (!topics.length) { VIEW.innerHTML = pageHead('Tendência') + emptyState('rank', 'Sem ranking', 'Ainda não há títulos em alta.'); return; }
    state.rankTopics = topics;
    state.rankTopic = 0;
    const tabs = topics.map((t, i) => `<button class="rank-tab${i === 0 ? ' active' : ''}" data-rank-tab="${i}">${esc(t.name)}</button>`).join('');
    VIEW.innerHTML = `<div class="rank-hero"><h1>Tendência</h1><p>Os títulos mais assistidos agora no FordBrowser. Atualizado todos os dias.</p><div class="rank-tabs">${tabs}</div></div>
      <div class="section-head"><div><h2>Top ${Math.min(30, topics[0].vod_list.length)}</h2><div class="sub">${esc(topics[0].name)} • atualizado agora</div></div><span class="tiny muted">${icon('trending')}</span></div>
      <div class="rank-list" id="rank-list">${rankListMarkup(topics[0])}</div>`;
  }

  function switchRank(i) {
    if (!state.rankTopics) return;
    state.rankTopic = Number(i);
    const t = state.rankTopics[state.rankTopic];
    $$('[data-rank-tab]').forEach((b) => b.classList.toggle('active', Number(b.dataset.rankTab) === state.rankTopic));
    const head = $('.section-head .sub');
    if (head) head.textContent = `${t.name} • atualizado agora`;
    const h2 = $('.section-head h2');
    if (h2) h2.textContent = `Top ${Math.min(30, t.vod_list.length)}`;
    const list = $('#rank-list');
    if (list) list.innerHTML = rankListMarkup(t);
  }

  /* ---------- CATEGORY ---------- */
  function classTypeEntry(data) {
    return (data.type_list || []).find((t) => Number(t.id) === Number(state.classType)) || (data.type_list || [])[0] || null;
  }
  function classVods(data) {
    const key = String(state.classType);
    let list = (data.vod_list && data.vod_list[key]) || [];
    if (!list.length && data.vod_list) list = Object.values(data.vod_list).flat();
    if (data._source === 'snapshot') {
      list = list.filter((v) => {
        const okType = state.classFilters.type === 'Tudo' || String(v.vod_tag || '').includes(state.classFilters.type);
        const okYear = state.classFilters.year === 'Tudo' || String(v.vod_year || '') === state.classFilters.year;
        return okType && okYear;
      });
    }
    return list;
  }
  function categoryMarkup(data) {
    const types = data.type_list || [];
    const entry = classTypeEntry(data);
    const groups = entry ? entry.msg || [] : [];
    const list = classVods(data);
    const tabs = types.map((t) => `<button class="cat-tab${Number(t.id) === Number(state.classType) ? ' active' : ''}" data-class-type="${t.id}">${esc(Number(t.id) === 2 ? 'Séries' : t.name)}</button>`).join('');
    const filterChips = ['type', 'year', 'sort'].map((k) => {
      const label = { type: 'Gênero', year: 'Ano', sort: 'Ordem' }[k];
      const val = state.classFilters[k];
      return `<button class="filter-btn ${val !== 'Tudo' && val !== 'Popularidade' ? 'active' : ''}" data-filter-open="${k}">${icon('filter')}${esc(label)}: ${esc(val)}</button>`;
    }).join('');
    const groupsHtml = groups.map((g) => `<div class="filter-group"><h4>${esc(g.name === 'type' ? 'Gênero' : g.name === 'year' ? 'Ano' : 'Ordenar por')}</h4><div class="filter-opts">${(g.data || []).map((d) => `<button class="filter-opt ${String(state.classFilters[g.name]) === String(d) ? 'active' : ''}" data-filter-key="${g.name}" data-filter-val="${esc(d)}">${esc(d)}</button>`).join('')}</div></div>`).join('');
    return `<div class="cat-top"><div><h1 class="page-title">Categorias</h1><p class="page-sub">Explore filmes e séries por gênero, ano e popularidade.</p></div><button class="icon-btn small" data-nav="search">${icon('search')}</button></div>
      <div class="cat-tabs">${tabs}</div>
      <div class="filter-row">${filterChips}<button class="filter-btn" data-filter-toggle>${icon('settings')} Filtros</button></div>
      <div class="filter-panel ${state.classFiltersOpen ? 'open' : ''}" id="filter-panel">${groupsHtml || '<div class="muted small">Sem filtros disponíveis.</div>'}<div style="display:flex;gap:8px;margin-top:12px"><button class="btn ghost sm" data-filter-reset>Limpar filtros</button><button class="btn primary sm" data-filter-apply>Ver resultados</button></div></div>
      <div class="grid-3" id="class-grid">${list.map((v) => posterCard(v)).join('')}</div>
      ${!list.length ? emptyState('filter', 'Nada encontrado', 'Tente outra combinação de filtros.') : ''}`;
  }
  async function renderCategory() {
    setScreen('category');
    VIEW.innerHTML = `<div class="cat-top"><div><h1 class="page-title">Categorias</h1><p class="page-sub">Explore filmes e séries por gênero, ano e popularidade.</p></div></div><div class="loading-center"><div class="spinner"></div><span>Carregando categorias...</span></div>`;
    let data;
    try { data = await API.classification({ type_id: state.classType, type: state.classFilters.type, year: state.classFilters.year, sort: state.classFilters.sort }); }
    catch (e) { VIEW.innerHTML = pageHead('Categorias') + emptyState('wifi', 'Categorias indisponíveis', 'Tente novamente em instantes.', `<button class="btn primary sm" data-retry="category">Tentar novamente</button>`); return; }
    state.classData = data;
    const types = data.type_list || [];
    if (types.length && !types.some((t) => Number(t.id) === Number(state.classType))) state.classType = Number(types[0].id);
    VIEW.innerHTML = categoryMarkup(data);
  }
  async function changeClassType(id) {
    state.classType = Number(id);
    state.classFilters = { type: 'Tudo', year: 'Tudo', sort: 'Popularidade' };
    state.classFiltersOpen = false;
    await renderCategory();
  }
  async function applyClassFilters() {
    state.classFiltersOpen = false;
    await renderCategory();
  }

  /* ---------- SEARCH ---------- */
  function searchHistory() { return LS.get('ford_search_history', []); }
  function pushSearchHistory(kw) {
    kw = String(kw || '').trim();
    if (!kw) return;
    const h = searchHistory().filter((x) => x.toLowerCase() !== kw.toLowerCase());
    h.unshift(kw);
    LS.set('ford_search_history', h.slice(0, 10));
  }
  function searchDiscoveryMarkup() {
    const history = searchHistory();
    const hot = (state.hotData && state.hotData.hot_search) || [];
    return `${history.length ? `<div class="history-row"><h3 style="margin:0;font-size:13px;font-weight:900">Buscas recentes</h3><button class="tiny muted" data-search-clear>Limpar</button></div><div class="history-chips">${history.map((h) => `<button class="history-chip" data-search-hot="${esc(h)}">${icon('clock')}${esc(h)}</button>`).join('')}</div>` : ''}
      <div class="section-head"><div><h2>Buscas populares</h2><div class="sub">O que todo mundo está procurando</div></div><span class="tiny muted">${icon('fire')}</span></div>
      <div class="hot-tags">${hot.map((h, i) => `<button class="hot-tag" data-search-hot="${esc(h.name || h.vod_name)}"><span style="color:${i < 3 ? '#ef233c' : '#5d6878'};font-weight:900">${i + 1}</span>${esc(h.name || h.vod_name)}</button>`).join('') || '<span class="muted small">Nenhuma busca popular agora.</span>'}</div>
      <div class="section-head"><div><h2>Explore por gênero</h2><div class="sub">Encontre algo novo para assistir</div></div></div>
      <div class="chip-row">${['Ação', 'Comédia', 'Drama', 'Terror', 'Romance', 'Anime', 'Documentário', 'Ficção científica'].map((g) => `<button class="chip" data-search-hot="${g}">${esc(g)}</button>`).join('')}</div>`;
  }
  function searchResultMarkup(list) {
    if (!list.length) return emptyState('search', 'Nenhum resultado', 'Não encontramos nada com esse termo. Tente outro título, ator ou diretor.', `<button class="btn ghost sm" data-search-request>Solicitar título</button>`);
    return `<div class="result-list">${list.map((v) => {
      const n = normVod(v);
      return `<article class="result-item" data-vod="${n.id}">
        <div class="result-poster"><img loading="lazy" src="${esc(n.pic)}" alt="" onerror="this.onerror=null;this.src='${IMG_FALLBACK}'">${n.total > 1 ? `<span class="ep">${n.total} eps</span>` : ''}</div>
        <div class="result-info">
          <div class="t">${esc(n.name)}</div>
          <div class="m">${n.score ? `<span class="score">${icon('star')}${n.score.toFixed(1)}</span>` : ''}${n.year ? `<span>${esc(n.year)}</span>` : ''}${n.area ? `<span>${esc(n.area)}</span>` : ''}${n.total > 1 ? `<span>${n.total} episódios</span>` : ''}</div>
          <div class="d">${esc(n.blurb || (n.director ? 'Direção: ' + n.director : '') || (n.actors ? 'Elenco: ' + n.actors : '') || 'Toque para ver detalhes e episódios.')}</div>
          <div class="tags">${n.tags.slice(0, 4).map((t) => `<span>${esc(t)}</span>`).join('')}</div>
        </div>
      </article>`;
    }).join('')}</div>`;
  }
  async function renderSearch() {
    setScreen('search');
    VIEW.innerHTML = `<div class="search-head"><div class="search-pill">${icon('search')}<input id="search-input" type="search" placeholder="Título / Ator / Diretor" value="${esc(state.searchKw)}" autocomplete="off"><button class="icon-btn small" data-search-clear-input style="width:26px;height:26px;background:transparent">${icon('close')}</button></div><button class="cancel" data-back>Cancelar</button></div>
      <div class="search-tabs">${[{ id: 0, n: 'Tudo' }, { id: 1, n: 'Filmes' }, { id: 2, n: 'Séries' }].map((t) => `<button class="search-tab${state.searchType === t.id ? ' active' : ''}" data-search-type="${t.id}">${t.n}</button>`).join('')}</div>
      <div id="search-body"><div class="loading-center"><div class="spinner"></div><span>Carregando...</span></div></div>`;
    if (!state.hotData) { try { state.hotData = await API.hot(); } catch (e) {} }
    if (!state.searchKw) $('#search-body').innerHTML = searchDiscoveryMarkup();
    else await runSearch();
    const input = $('#search-input');
    if (input) {
      input.focus();
      input.addEventListener('input', () => {
        state.searchKw = input.value;
        clearTimeout(state.searchTimer);
        state.searchTimer = setTimeout(() => { runSearch(); }, 450);
      });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(state.searchTimer); runSearch(); input.blur(); } });
    }
  }
  async function runSearch() {
    const kw = state.searchKw.trim();
    const body = $('#search-body');
    if (!body) return;
    if (!kw) { body.innerHTML = searchDiscoveryMarkup(); return; }
    body.innerHTML = `<div class="loading-center"><div class="spinner"></div><span>Buscando “${esc(kw)}”...</span></div>`;
    try {
      const data = await API.search(kw, state.searchType);
      state.searchData = data;
      const list = data.search_result || [];
      if (list.length) pushSearchHistory(kw);
      body.innerHTML = `<div class="row between" style="margin:4px 0 0"><span class="small muted">${list.length} resultado${list.length === 1 ? '' : 's'} para “${esc(kw)}”</span>${state.searchType ? '' : '<span class="tiny dim">Tudo</span>'}</div>${searchResultMarkup(list)}`;
    } catch (e) {
      body.innerHTML = emptyState('wifi', 'Busca indisponível', 'Verifique sua conexão e tente novamente.', `<button class="btn primary sm" data-search-retry>Tentar novamente</button>`);
    }
  }
  function switchSearchType(t) {
    state.searchType = Number(t);
    $$('[data-search-type]').forEach((b) => b.classList.toggle('active', Number(b.dataset.searchType) === state.searchType));
    runSearch();
  }

  /* ---------- DETAIL ---------- */
  const DEFAULT_COMMENTS = [
    { name: 'Lucas M.', time: 'há 2 horas', text: 'Qualidade excelente e sem travamentos. Já maratonei a temporada inteira!', likes: 128 },
    { name: 'Ana Paula', time: 'há 5 horas', text: 'A dublagem em português ficou muito boa. Recomendo assistir no modo tela cheia.', likes: 86 },
    { name: 'Rafael', time: 'ontem', text: 'História prende do começo ao fim. Ansioso pelo próximo episódio.', likes: 54 }
  ];
  function episodesOf(info) {
    const n = normVod(info);
    let cols = (info.vod_collection || []).filter((c) => num(c.is_ad) !== 1);
    if (!cols.length) cols = Array.from({ length: n.total }, (_, i) => ({ collection: i + 1, title: String(i + 1), duration: '', vod_duration: 0 }));
    return cols.map((c, i) => ({
      ep: num(c.collection) || i + 1,
      title: c.title || String(i + 1),
      duration: c.duration || '',
      seconds: num(c.vod_duration),
      raw: c
    }));
  }
  function seasonsOf(info) {
    return (info.series_info || []).map((s) => ({ id: num(s.vod_id), name: s.series, current: !!s.default }));
  }
  function fmtDuration(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + 'h ' : '') + String(m).padStart(h ? 2 : 1, '0') + 'min';
  }
  function descFor(n) {
    if (n.blurb) return n.blurb;
    const parts = [];
    parts.push(`${n.name}${n.year ? ' (' + n.year + ')' : ''} chega ao FordBrowser com uma história envolvente e elenco de destaque.`);
    if (n.tags.length) parts.push(`Gêneros: ${n.tags.join(', ')}.`);
    if (n.director) parts.push(`Direção de ${n.director}.`);
    if (n.actors) parts.push(`No elenco: ${n.actors}.`);
    if (n.total > 1) parts.push(`${n.total} episódios disponíveis para maratonar.`);
    parts.push('Assista em alta qualidade, com opção de dublado e legendado, direto no seu navegador.');
    return parts.join(' ');
  }
  function commentsFor(id) {
    const custom = state.comments[String(id)] || [];
    return [...custom, ...DEFAULT_COMMENTS];
  }
  function episodeGridMarkup(episodes, current, limit) {
    const show = limit || 30;
    const list = episodes.slice(0, show);
    return list.map((e) => {
      const prog = getProgress(state.detailId, e.ep);
      const watched = prog && prog.duration && prog.time / prog.duration > 0.85;
      const dl = state.downloads.some((d) => Number(d.id) === Number(state.detailId) && Number(d.episode) === Number(e.ep));
      return `<button class="ep ${Number(e.ep) === Number(current) ? 'active' : ''} ${watched ? 'watched' : ''}" data-ep="${e.ep}">${e.title}${dl ? `<span class="ep-dl">${icon('check')}</span>` : ''}</button>`;
    }).join('') + (episodes.length > show ? `<div class="ep-more"><button data-ep-more>Ver todos os ${episodes.length} episódios ${icon('chevron-down')}</button></div>` : '');
  }
  function detailMarkup(data) {
    const info = data.vod_info || data;
    const n = normVod(info);
    const episodes = episodesOf(info);
    const seasons = seasonsOf(info);
    const recs = data.recommend_list || [];
    const cur = state.currentEpisode || 1;
    const curEp = episodes.find((e) => Number(e.ep) === Number(cur)) || episodes[0];
    const resume = getProgress(n.id, curEp.ep);
    const desc = descFor(n);
    const comments = commentsFor(n.id);
    const seasonBtn = seasons.length > 1 ? `<button class="season" data-seasons>${icon('list')} ${esc((seasons.find((s) => s.current) || seasons[0]).name)} ${icon('chevron-down')}</button>` : '';
    return `<div class="detail-page">
      <div class="detail-hero">
        <img src="${esc(n.pic)}" alt="${esc(n.name)}" onerror="this.onerror=null;this.src='${IMG_FALLBACK}'">
        <button class="detail-back" data-back aria-label="Voltar">${icon('back')}</button>
        <button class="detail-share" data-share aria-label="Compartilhar">${icon('share')}</button>
        <button class="detail-play" data-play-detail aria-label="Assistir">${icon('play')}</button>
        <div class="hero-meta-bottom">${n.score ? `<span class="score">${icon('star')}${n.score.toFixed(1)}</span>` : ''}<span>${esc(n.year || '')}</span><span>${episodes.length > 1 ? episodes.length + ' episódios' : 'Filme'}</span><span>HD</span></div>
      </div>
      <h1 class="detail-title">${esc(n.name)}</h1>
      <div class="detail-sub">
        ${n.score ? `<span class="score">${icon('star')}${n.score.toFixed(1)}</span><i class="sep"></i>` : ''}
        <span>${esc(n.year || '—')}</span><i class="sep"></i><span>${esc(n.area || n.country || 'Brasil')}</span><i class="sep"></i><span>${episodes.length > 1 ? episodes.length + ' eps' : (curEp.seconds ? fmtDuration(curEp.seconds) : 'Filme')}</span><i class="sep"></i><span class="tag" style="padding:2px 5px">16</span>
      </div>
      <div class="tag-row">${n.tags.slice(0, 6).map((t) => `<span class="tag">${esc(t)}</span>`).join('') || '<span class="tag">Streaming</span>'}</div>
      <p class="desc clamped" id="detail-desc">${esc(desc)}</p>
      <button class="desc-toggle" data-desc-toggle>Ler mais ${icon('chevron-down')}</button>
      <div class="action-row">
        <button class="action ${isFavorite(n.id) ? 'active' : ''}" data-fav>${icon('heart')}<span>${isFavorite(n.id) ? 'Favoritado' : 'Favoritar'}</span></button>
        <button class="action" data-share>${icon('share')}<span>Compartilhar</span></button>
        <button class="action" data-download>${icon('download')}<span>Baixar</span></button>
        <button class="action" data-feedback>${icon('message')}<span>Feedback</span></button>
      </div>
      <div class="vip-banner"><div class="crown">${icon('sparkles')}</div><div class="txt"><b>Assista sem anúncios</b><span>Conteúdo VIP com qualidade máxima e sem interrupções.</span></div><button class="btn gold" data-vip>Assinar</button></div>
      <div class="ep-head"><h3>${episodes.length > 1 ? 'Episódios' : 'Assistir'}</h3>${seasonBtn}</div>
      <div class="ep-grid" id="ep-grid">${episodes.length > 1 ? episodeGridMarkup(episodes, curEp.ep) : `<button class="btn primary block" data-play-detail style="grid-column:span 5">${icon('play')} Assistir agora${resume && resume.time ? ' • ' + fmtDuration(resume.time) : ''}</button>`}</div>
      ${recs.length ? `<div class="section-head"><div><h2>Mais como este</h2><div class="sub">Recomendados para você</div></div></div><div class="poster-row">${recs.slice(0, 12).map((v) => posterCard(v)).join('')}</div>` : ''}
      <div class="section-head"><div><h2>Comentários</h2><div class="sub">${comments.length} comentários</div></div></div>
      <div class="comment-list" id="comment-list">${comments.map((c) => `<div class="comment"><div class="avatar">${esc((c.name || '?').slice(0, 1).toUpperCase())}</div><div class="body"><div class="who"><b>${esc(c.name)}</b><span>${esc(c.time || 'agora')}</span></div><div class="text">${esc(c.text)}</div><div class="meta"><button data-like>${icon('heart')} ${num(c.likes)}</button><button data-reply>Responder</button></div></div></div>`).join('')}</div>
      <div class="comment-bar"><div class="avatar">${state.user ? esc((state.user.name || 'U').slice(0, 1).toUpperCase()) : 'V'}</div><input id="comment-input" placeholder="Diga algumas palavras..." maxlength="300"><button class="send" data-send-comment>${icon('send')}</button></div>
      <div class="detail-actions-sticky"><button class="btn primary block" data-play-detail>${icon('play')} ${resume && resume.time ? 'Continuar assistindo' : 'Assistir agora'}</button></div>
    </div>`;
  }
  async function renderDetail(id) {
    setScreen('detail');
    state.detailId = Number(id);
    state.currentEpisode = 1;
    VIEW.innerHTML = `<div class="loading-center"><div class="spinner"></div><span>Carregando detalhes...</span></div>`;
    let data;
    try { data = await API.detail(id); }
    catch (e) {
      if (state.pendingVod && Number(state.pendingVod.id) === Number(id)) {
        data = { vod_info: state.pendingVod.raw || state.pendingVod, recommend_list: [], _source: 'seed' };
      } else {
        VIEW.innerHTML = `<div class="sub-head"><button class="icon-btn small" data-back>${icon('back')}</button></div>` + emptyState('wifi', 'Detalhes indisponíveis', 'Não foi possível carregar este título agora.', `<button class="btn primary sm" data-retry="detail" data-id="${id}">Tentar novamente</button>`);
        return;
      }
    }
    state.detail = data;
    const info = data.vod_info || data;
    const n = normVod(info);
    const firstEp = episodesOf(info)[0];
    const resume = getProgress(n.id, firstEp.ep);
    if (resume && resume.time > 10 && !resume.duration) state.currentEpisode = firstEp.ep;
    VIEW.innerHTML = detailMarkup(data);
    // auto-resume on the last watched episode
    const last = state.history.find((h) => Number(h.id) === n.id);
    if (last) {
      state.currentEpisode = last.episode || 1;
      const grid = $('#ep-grid');
      if (grid && episodesOf(info).length > 1) grid.innerHTML = episodeGridMarkup(episodesOf(info), state.currentEpisode);
    }
  }
  function toggleDesc(btn) {
    const d = $('#detail-desc');
    if (!d) return;
    d.classList.toggle('clamped');
    btn.innerHTML = d.classList.contains('clamped') ? `Ler mais ${icon('chevron-down')}` : `Ler menos ${icon('chevron-up')}`;
  }

  /* ---------- PROMOTION ---------- */
  function inviteCode() { return state.user && state.user.code ? state.user.code : ('FB' + state.seed.slice(0, 6)); }
  function renderPromotion() {
    setScreen('promotion');
    const code = inviteCode();
    const link = location.origin + '/#/home?ref=' + code;
    const qr = 'https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=0&data=' + encodeURIComponent(link);
    VIEW.innerHTML = `<div class="promo-hero"><div class="kicker">PROGRAMA DE INDICAÇÃO</div><h1>Convide amigos.<br>Ganhe recompensas.</h1><p>Compartilhe seu código e desbloqueie dias de acesso VIP para cada amigo que entrar no FordBrowser.</p><button class="btn primary" data-share-invite>${icon('share')} Convidar agora</button></div>
      <div class="invite-card">
        <div class="invite-code"><div><div class="tiny muted" style="margin-bottom:3px">SEU CÓDIGO</div><div class="code">${esc(code)}</div></div><button class="copy" data-copy-code>${icon('copy')} Copiar</button></div>
        <div class="qr-box"><div class="qr"><img src="${qr}" alt="QR Code" onerror="this.style.display='none'"></div><div class="qr-info"><b>Escaneie para entrar</b><span>Aponte a câmera do celular para o QR Code e comece a assistir grátis.</span></div></div>
        <div class="promo-stats"><div class="promo-stat"><b>0</b><span>Amigos convidados</span></div><div class="promo-stat"><b>0</b><span>Dias ganhos</span></div><div class="promo-stat"><b>0</b><span>Recompensas</span></div></div>
      </div>
      <div class="rules"><h3>Como funciona</h3>
        <div class="rule"><span class="n">1</span><span>Compartilhe seu código ou link com amigos que ainda não usam o FordBrowser.</span></div>
        <div class="rule"><span class="n">2</span><span>Quando seu amigo abrir o app pelo seu link e começar a assistir, a indicação é contabilizada.</span></div>
        <div class="rule"><span class="n">3</span><span>Cada indicação válida libera dias de acesso VIP e benefícios exclusivos.</span></div>
        <div class="rule"><span class="n">4</span><span>As recompensas são acumulativas e não expiram.</span></div>
      </div>
      <div class="vip-banner" style="margin-top:14px"><div class="crown">${icon('sparkles')}</div><div class="txt"><b>Indique 3 amigos</b><span>e ganhe 30 dias de VIP sem anúncios.</span></div><button class="btn gold" data-share-invite>Indicar</button></div>`;
  }

  /* ---------- MINE ---------- */
  function displayName() { return state.user ? (state.user.name || 'Usuário') : 'Visitante'; }
  function userId() { return state.user ? (state.user.id || state.seed) : ('FB-' + state.seed); }
  function renderMine() {
    setScreen('mine');
    const name = displayName();
    const vip = state.user && state.user.vip;
    VIEW.innerHTML = `<div class="profile-card">
        <div class="avatar">${state.user && state.user.avatar ? `<img src="${esc(state.user.avatar)}" alt="">` : esc(name.slice(0, 1).toUpperCase())}</div>
        <div class="profile-info"><div class="name">${esc(name)} ${vip ? `<span class="vip-tag">${icon('sparkles')} VIP</span>` : ''}</div><div class="id">ID: ${esc(userId())} <span class="badge-dot"></span> ${state.user ? 'Conta ativa' : 'Modo visitante'}</div>
          <div class="profile-actions">${state.user ? `<button class="btn ghost" data-nav="profile">${icon('edit')} Editar perfil</button>` : `<button class="btn primary" data-nav="login">Entrar</button><button class="btn ghost" data-nav="register">Criar conta</button>`}</div>
        </div>
        <button class="icon-btn small" data-nav="settings">${icon('settings')}</button>
      </div>
      <div class="stats-row"><div class="stat"><b>${state.favorites.length}</b><span>Minha lista</span></div><div class="stat"><b>${state.history.length}</b><span>Histórico</span></div><div class="stat"><b>${state.downloads.length}</b><span>Downloads</span></div></div>
      <div class="vip-banner"><div class="crown">${icon('sparkles')}</div><div class="txt"><b>FordBrowser VIP</b><span>Sem anúncios, qualidade máxima e downloads ilimitados.</span></div><button class="btn gold" data-vip>${vip ? 'Gerenciar' : 'Assinar'}</button></div>
      <div class="menu-group">
        <button class="menu-item" data-nav="history"><span class="mi">${icon('history')}</span><span class="label">Histórico<small>Continue de onde parou</small></span><span class="right">${state.history.length}</span><span class="chev">${icon('chevron-right')}</span></button>
        <button class="menu-item" data-nav="favorites"><span class="mi">${icon('heart')}</span><span class="label">Minha lista<small>Seus títulos favoritos</small></span><span class="right">${state.favorites.length}</span><span class="chev">${icon('chevron-right')}</span></button>
        <button class="menu-item" data-nav="downloads"><span class="mi">${icon('download')}</span><span class="label">Downloads<small>Assista offline</small></span><span class="right">${state.downloads.length}</span><span class="chev">${icon('chevron-right')}</span></button>
        <button class="menu-item" data-nav="orders"><span class="mi">${icon('ticket')}</span><span class="label">Meus pedidos<small>Assinaturas e compras</small></span><span class="chev">${icon('chevron-right')}</span></button>
      </div>
      <div class="menu-group">
        <button class="menu-item" data-nav="language"><span class="mi">${icon('globe')}</span><span class="label">Idioma<small>Português (Brasil)</small></span><span class="chev">${icon('chevron-right')}</span></button>
        <div class="menu-item"><span class="mi">${icon('eye')}</span><span class="label">Conteúdo adulto<small>Mostrar títulos +18</small></span><button class="toggle ${state.adult ? 'on' : ''}" data-adult-toggle></button></div>
        <button class="menu-item" data-clear-cache><span class="mi">${icon('trash')}</span><span class="label">Limpar cache<small>Liberar espaço e recarregar dados</small></span><span class="chev">${icon('chevron-right')}</span></button>
      </div>
      <div class="menu-group">
        <button class="menu-item" data-nav="feedback"><span class="mi">${icon('message')}</span><span class="label">Feedback<small>Envie sua opinião</small></span><span class="chev">${icon('chevron-right')}</span></button>
        <button class="menu-item" data-privacy><span class="mi">${icon('shield')}</span><span class="label">Política de privacidade<small>Como tratamos seus dados</small></span><span class="chev">${icon('chevron-right')}</span></button>
        <button class="menu-item" data-support><span class="mi">${icon('headset')}</span><span class="label">Atendimento<small>Fale com a nossa equipe</small></span><span class="chev">${icon('chevron-right')}</span></button>
        <button class="menu-item" data-rate><span class="mi">${icon('star')}</span><span class="label">Avaliar o app<small>Sua opinião é importante</small></span><span class="chev">${icon('chevron-right')}</span></button>
        <button class="menu-item" data-update><span class="mi">${icon('refresh')}</span><span class="label">Verificar atualizações<small>Versão 3.0.0</small></span><span class="right">Atual</span></button>
      </div>
      ${state.user ? `<button class="btn ghost block" style="margin-top:14px;color:#ff5368" data-logout>${icon('logout')} Sair da conta</button>` : ''}
      <div class="tiny dim" style="text-align:center;margin:16px 0 4px">FordBrowser • Streaming grátis<br>Conteúdo fornecido por Freecine</div>`;
  }

  /* ---------- LISTS ---------- */
  function renderHistory() {
    setScreen('history');
    const items = state.history;
    VIEW.innerHTML = pageHead('Histórico', 'Continue de onde parou') + (items.length ? `<div class="list-toolbar"><span class="small muted">${items.length} títulos</span><button class="edit" data-history-clear>Limpar tudo</button></div>` + items.map((h) => {
      const p = getProgress(h.id, h.episode) || { time: h.time, duration: h.duration };
      const pct = p.duration ? Math.min(100, (p.time / p.duration) * 100) : 0;
      return `<article class="history-item" data-vod="${h.id}" data-resume="${h.episode}">
        <div class="history-thumb"><img src="${esc(h.pic)}" alt="" onerror="this.onerror=null;this.src='${IMG_FALLBACK}'"><div class="resume">${icon('play')}</div></div>
        <div class="history-info"><div class="t">${esc(h.name)}</div><div class="m">Episódio ${h.episode} • ${pct ? Math.round(pct) + '% assistido' : 'Não iniciado'}</div><div class="history-progress"><i style="width:${pct}%"></i></div></div>
        <button class="history-del" data-history-del="${h.id}:${h.episode}" aria-label="Remover">${icon('close')}</button>
      </article>`;
    }).join('') : emptyState('history', 'Nada por aqui', 'Os títulos que você assistir aparecerão aqui.', `<button class="btn primary sm" data-nav="home">Explorar catálogo</button>`));
  }
  function renderFavorites() {
    setScreen('favorites');
    const items = state.favorites;
    VIEW.innerHTML = pageHead('Minha lista', 'Seus títulos favoritos') + (items.length ? `<div class="list-toolbar"><span class="small muted">${items.length} títulos</span><span class="tiny dim">Toque no ✕ para remover</span></div><div class="grid-3">${items.map((f) => `<div style="position:relative"><article class="poster-card" data-vod="${f.id}"><div class="poster"><img src="${esc(f.pic)}" alt="" onerror="this.onerror=null;this.src='${IMG_FALLBACK}'">${f.score ? `<span class="rating">${icon('star')}${Number(f.score).toFixed(1)}</span>` : ''}${f.total > 1 ? `<span class="ep">${f.total} eps</span>` : ''}</div><div class="p-title">${esc(f.name)}</div><div class="p-meta">${esc(f.year || '')}</div></article><button class="history-del" style="top:-5px;right:-5px;background:#ef233c;color:#fff" data-fav-del="${f.id}">${icon('close')}</button></div>`).join('')}</div>` : emptyState('heart', 'Sua lista está vazia', 'Toque no coração na página de detalhes para salvar um título.', `<button class="btn primary sm" data-nav="home">Descobrir títulos</button>`));
  }
  function renderDownloads() {
    setScreen('downloads');
    const items = state.downloads;
    VIEW.innerHTML = pageHead('Downloads', 'Assista offline quando quiser') + (items.length ? `<div class="list-toolbar"><span class="small muted">${items.length} downloads</span></div>` + items.map((d) => `<article class="history-item" data-vod="${d.id}" data-resume="${d.episode}">
      <div class="history-thumb"><img src="${esc(d.pic)}" alt="" onerror="this.onerror=null;this.src='${IMG_FALLBACK}'"><div class="resume">${icon('play')}</div></div>
      <div class="history-info"><div class="t">${esc(d.name)}</div><div class="m">Episódio ${d.episode} • ${d.size || 'HD'} • ${d.status === 'done' ? 'Concluído' : 'Baixando...'}</div><div class="history-progress"><i style="width:${d.progress || 100}%"></i></div></div>
      <button class="history-del" data-download-del="${d.id}:${d.episode}" aria-label="Remover">${icon('trash')}</button>
    </article>`).join('') : emptyState('download', 'Nenhum download', 'Baixe episódios para assistir sem internet.', `<button class="btn primary sm" data-nav="home">Explorar catálogo</button>`));
  }
  function renderOrders() {
    setScreen('orders');
    VIEW.innerHTML = pageHead('Meus pedidos', 'Assinaturas e compras') + emptyState('ticket', 'Nenhum pedido', 'Você ainda não possui assinaturas ou compras.', `<button class="btn primary sm" data-vip>Conhecer o VIP</button>`);
  }
  function renderFeedback() {
    setScreen('feedback');
    const types = ['Problema de conteúdo', 'Problema de reprodução', 'Problema de download', 'Sugestão de título', 'Outro'];
    VIEW.innerHTML = pageHead('Feedback', 'Sua opinião ajuda a melhorar o FordBrowser') + `<div class="auth-wrap" style="padding-top:0">
      <div class="field"><label>TIPO DE MENSAGEM</label><div class="chip-row" style="flex-wrap:wrap">${types.map((t, i) => `<button class="chip ${i === 0 ? 'active' : ''}" data-fb-type="${esc(t)}">${esc(t)}</button>`).join('')}</div></div>
      <div class="field"><label>DESCRIÇÃO</label><div class="input" style="height:120px;align-items:flex-start;padding-top:10px"><textarea id="fb-text" style="flex:1;background:none;border:0;outline:0;resize:none;font-size:12px;color:#eff1f6;height:96px" placeholder="Descreva seu problema ou sugestão com detalhes..."></textarea></div><div class="hint">Máximo de 500 caracteres.</div></div>
      <div class="field"><label>CONTATO (OPCIONAL)</label><div class="input">${icon('message')}<input id="fb-contact" placeholder="E-mail ou telefone"></div></div>
      <button class="btn primary block" style="margin-top:18px" data-fb-submit>Enviar feedback</button>
    </div>`;
  }
  function renderSettings() {
    setScreen('settings');
    const auto = LS.get('ford_autoplay', true);
    const notify = LS.get('ford_notify', true);
    VIEW.innerHTML = pageHead('Configurações') + `<div class="menu-group">
      <div class="menu-item"><span class="mi">${icon('play')}</span><span class="label">Reprodução automática<small>Iniciar o próximo episódio</small></span><button class="toggle ${auto ? 'on' : ''}" data-toggle-setting="autoplay"></button></div>
      <div class="menu-item"><span class="mi">${icon('eye')}</span><span class="label">Conteúdo adulto<small>Mostrar títulos +18</small></span><button class="toggle ${state.adult ? 'on' : ''}" data-adult-toggle></button></div>
      <div class="menu-item"><span class="mi">${icon('message')}</span><span class="label">Notificações<small>Novidades e lançamentos</small></span><button class="toggle ${notify ? 'on' : ''}" data-toggle-setting="notify"></button></div>
      <button class="menu-item" data-nav="language"><span class="mi">${icon('globe')}</span><span class="label">Idioma<small>Português (Brasil)</small></span><span class="chev">${icon('chevron-right')}</span></button>
      <button class="menu-item" data-clear-cache><span class="mi">${icon('trash')}</span><span class="label">Limpar cache<small>Liberar espaço e recarregar dados</small></span><span class="chev">${icon('chevron-right')}</span></button>
      <button class="menu-item" data-update><span class="mi">${icon('refresh')}</span><span class="label">Verificar atualizações<small>Versão 3.0.0</small></span><span class="right">Atual</span></button>
      <button class="menu-item" data-privacy><span class="mi">${icon('shield')}</span><span class="label">Política de privacidade</span><span class="chev">${icon('chevron-right')}</span></button>
      <button class="menu-item" data-about><span class="mi">${icon('info')}</span><span class="label">Sobre o FordBrowser<small>Streaming grátis</small></span><span class="chev">${icon('chevron-right')}</span></button>
    </div><div class="tiny dim" style="text-align:center;margin-top:16px">FordBrowser 3.0.0 • build 30000</div>`;
  }
  function renderLanguage() {
    setScreen('language');
    const langs = [{ id: 'pt-BR', name: 'Português (Brasil)', flag: '🇧🇷' }, { id: 'en-US', name: 'English', flag: '🇺🇸' }, { id: 'es-ES', name: 'Español', flag: '🇪🇸' }];
    VIEW.innerHTML = pageHead('Idioma', 'Escolha o idioma da interface') + `<div class="menu-group">${langs.map((l) => `<button class="menu-item" data-lang="${l.id}"><span class="mi" style="background:none;font-size:18px">${l.flag}</span><span class="label">${l.name}<small>${l.id === state.language ? 'Idioma atual' : 'Toque para selecionar'}</small></span>${l.id === state.language ? `<span class="teal">${icon('check')}</span>` : ''}</button>`).join('')}</div><p class="tiny dim" style="margin-top:12px;line-height:1.5">O catálogo é exibido no idioma disponível na fonte. A interface permanece em português nesta versão.</p>`;
  }
  function renderProfile() {
    setScreen('profile');
    if (!state.user) { nav('#/login'); return; }
    VIEW.innerHTML = pageHead('Editar perfil') + `<div class="auth-wrap" style="padding-top:0">
      <div style="display:flex;justify-content:center;margin:8px 0 16px"><div class="avatar" style="width:78px;height:78px;font-size:28px">${esc((state.user.name || 'U').slice(0, 1).toUpperCase())}</div></div>
      <div class="field"><label>NOME</label><div class="input">${icon('user')}<input id="pf-name" value="${esc(state.user.name || '')}" maxlength="24" placeholder="Seu nome"></div></div>
      <div class="field"><label>ID DA CONTA</label><div class="input">${icon('info')}<input value="${esc(state.user.id || userId())}" readonly></div></div>
      <div class="field"><label>GÊNERO</label><div class="chip-row">${['Masculino', 'Feminino', 'Outro'].map((g) => `<button class="chip ${state.user.gender === g ? 'active' : ''}" data-pf-gender="${g}">${g}</button>`).join('')}</div></div>
      <div class="field"><label>TELEFONE</label><div class="input">${icon('message')}<input id="pf-phone" value="${esc(state.user.phone || '')}" placeholder="(00) 00000-0000"></div></div>
      <div class="field"><label>ASSINATURA</label><div class="input">${icon('edit')}<input id="pf-sign" value="${esc(state.user.sign || '')}" maxlength="60" placeholder="Uma frase sobre você"></div></div>
      <button class="btn primary block" style="margin-top:18px" data-pf-save>Salvar alterações</button>
    </div>`;
  }
  function renderAuth(mode) {
    setScreen(mode);
    const isLogin = mode === 'login';
    VIEW.innerHTML = `<div class="sub-head"><button class="icon-btn small" data-back>${icon('back')}</button></div>
      <div class="auth-wrap"><img class="auth-logo" src="assets/logo.webp" alt=""><div class="auth-title">${isLogin ? 'Bem-vindo de volta' : 'Crie sua conta'}</div><div class="auth-sub">${isLogin ? 'Entre para sincronizar sua lista, histórico e downloads.' : 'É rápido e grátis. Comece a assistir em segundos.'}</div>
      <div class="field"><label>E-MAIL OU USUÁRIO</label><div class="input">${icon('user')}<input id="auth-user" placeholder="Digite seu e-mail ou usuário" autocomplete="username"></div></div>
      <div class="field"><label>SENHA</label><div class="input">${icon('lock')}<input id="auth-pass" type="password" placeholder="Digite sua senha" autocomplete="${isLogin ? 'current-password' : 'new-password'}"><button class="eye" data-auth-eye>${icon('eye')}</button></div>${isLogin ? '' : '<div class="hint">Mínimo de 6 caracteres, com letras e números.</div>'}</div>
      ${isLogin ? '' : `<div class="field"><label>CONFIRMAR SENHA</label><div class="input">${icon('lock')}<input id="auth-pass2" type="password" placeholder="Repita a senha" autocomplete="new-password"></div></div>`}
      <div class="agreement"><button class="box ${state.agree ? 'on' : ''}" data-agree>${state.agree ? icon('check') : ''}</button><span>Li e aceito os <a href="#" data-privacy>Termos de Uso</a> e a <a href="#" data-privacy>Política de Privacidade</a>.</span></div>
      <button class="btn primary block" style="margin-top:16px" data-auth-submit="${mode}">${isLogin ? 'Entrar' : 'Criar conta'}</button>
      <div class="auth-links"><span>${isLogin ? 'Não tem conta?' : 'Já tem conta?'}</span><a href="#/${isLogin ? 'register' : 'login'}" data-nav="${isLogin ? 'register' : 'login'}">${isLogin ? 'Criar conta' : 'Entrar'}</a></div>
      <div class="divider">OU CONTINUE COM</div>
      <div class="social-row"><button class="social-btn" data-social>${icon('globe')}</button><button class="social-btn" data-social>${icon('message')}</button><button class="social-btn" data-social>${icon('user')}</button></div>
      <p class="tiny dim" style="text-align:center;margin-top:18px;line-height:1.5">Ao continuar, você concorda em receber comunicações sobre novidades. Você pode cancelar quando quiser.</p></div>`;
  }

  /* ---------- TOPIC ---------- */
  function topicListMarkup(topic) {
    const list = (topic.vod_list || []).slice(0, 40);
    return `<div class="grid-3">${list.map((v) => posterCard(v)).join('')}</div>${!list.length ? emptyState('filter', 'Nada por aqui', 'Este tópico ainda não tem títulos.') : ''}`;
  }
  async function renderTopic(id) {
    setScreen('topic');
    VIEW.innerHTML = `<div class="loading-center"><div class="spinner"></div><span>Carregando tópico...</span></div>`;
    let data, streamData = null;
    try { [data, streamData] = await Promise.all([API.topic(id), API.streaming().catch(() => null)]); }
    catch (e) { VIEW.innerHTML = pageHead('Tópico') + emptyState('wifi', 'Tópico indisponível', 'Tente novamente em instantes.', `<button class="btn primary sm" data-retry="topic" data-id="${id}">Tentar novamente</button>`); return; }
    const meta = (streamData && streamData.topic_list && streamData.topic_list.topic_list) || [];
    let topics = meta.map((m) => ({ id: m.id, name: m.name, vod_list: [] }));
    if (!topics.length) {
      const seen = new Set();
      topics = Object.values(data.topic_info || {}).filter((t) => (t.vod_list || []).length && !seen.has(t.id) && seen.add(t.id)).map((t) => ({ id: t.id, name: t.name, vod_list: t.vod_list || [] }));
    }
    const curData = Object.values(data.topic_info || {})[0];
    const idx = Math.max(0, topics.findIndex((t) => Number(t.id) === Number(id)));
    if (topics[idx] && curData) topics[idx].vod_list = curData.vod_list || [];
    if (!topics.length) { VIEW.innerHTML = pageHead('Tópico') + emptyState('filter', 'Tópico vazio', 'Ainda não há títulos neste tópico.'); return; }
    state.topicTopics = topics;
    state.topicIndex = idx;
    const cur = topics[idx];
    VIEW.innerHTML = `<div class="sub-head"><button class="icon-btn small" data-back>${icon('back')}</button><div class="sub-head-txt"><h1 class="page-title">${esc(cur.name)}</h1><p class="page-sub">${cur.vod_list.length} títulos • atualizado agora</p></div></div>
      <div class="rank-tabs" style="margin-top:2px">${topics.map((t, i) => `<button class="rank-tab${i === state.topicIndex ? ' active' : ''}" data-topic-tab="${i}">${esc(t.name)}</button>`).join('')}</div>
      <div id="topic-body" style="margin-top:14px">${topicListMarkup(cur)}</div>`;
  }
  async function switchTopic(i) {
    if (!state.topicTopics) return;
    state.topicIndex = Number(i);
    const t = state.topicTopics[state.topicIndex];
    $$('[data-topic-tab]').forEach((b) => b.classList.toggle('active', Number(b.dataset.topicTab) === state.topicIndex));
    const h = $('.sub-head .page-title'), sub = $('.sub-head .page-sub'), body = $('#topic-body');
    if (h) h.textContent = t.name;
    if (sub) sub.textContent = `${t.vod_list.length} títulos • atualizado agora`;
    if (!t.vod_list.length && body) {
      body.innerHTML = `<div class="loading-center"><div class="spinner"></div><span>Carregando...</span></div>`;
      try {
        const d = await API.topic(t.id);
        const ti = Object.values(d.topic_info || {})[0];
        t.vod_list = (ti && ti.vod_list) || [];
      } catch (e) { t.vod_list = []; }
      if (state.topicIndex !== Number(i)) return;
      if (sub) sub.textContent = `${t.vod_list.length} títulos • atualizado agora`;
    }
    if (body) body.innerHTML = topicListMarkup(t);
  }

  /* ---------- PLAYER BRIDGE ---------- */
  async function startPlay(vodId, episode, seed) {
    vodId = Number(vodId);
    episode = Number(episode) || 1;
    let data = null;
    if (state.detail && Number(state.detailId) === vodId) data = state.detail;
    if (!data) {
      try { data = await API.detail(vodId); } catch (e) { data = null; }
    }
    if (!data && seed) data = { vod_info: seed.raw || seed, recommend_list: [] };
    if (!data) { toast('Não foi possível abrir este título.', 'error'); return; }
    const info = data.vod_info || data;
    const n = normVod(info);
    const eps = episodesOf(info);
    if (!eps.length) { toast('Nenhum episódio disponível.', 'error'); return; }
    const epObj = eps.find((e) => Number(e.ep) === episode) || eps[0];
    if (window.Player && window.Player.open) {
      window.Player.open({ vod: n, info, episodes: eps, episode: epObj.ep, detail: data });
    } else {
      toast('Player indisponível.', 'error');
    }
  }

  /* ---------- ROUTER ---------- */
  function parseRoute() {
    const raw = (location.hash || '#/home').replace(/^#\/?/, '');
    const clean = raw.split('?')[0];
    const parts = clean.split('/').filter(Boolean);
    return { screen: parts[0] || 'home', args: parts.slice(1) };
  }

  async function router() {
    if (state.heroTimer) { clearInterval(state.heroTimer); state.heroTimer = null; }
    closeSheet(); closeModal();
    const r = parseRoute();
    state.route = location.hash;
    scrollTop();
    try {
      switch (r.screen) {
        case 'home': await renderHome(); break;
        case 'rank': await renderRank(); break;
        case 'category': await renderCategory(); break;
        case 'promotion': renderPromotion(); break;
        case 'mine': renderMine(); break;
        case 'search': await renderSearch(); break;
        case 'detail': await renderDetail(r.args[0]); break;
        case 'topic': await renderTopic(r.args[0]); break;
        case 'history': renderHistory(); break;
        case 'favorites': renderFavorites(); break;
        case 'downloads': renderDownloads(); break;
        case 'orders': renderOrders(); break;
        case 'feedback': renderFeedback(); break;
        case 'settings': renderSettings(); break;
        case 'language': renderLanguage(); break;
        case 'profile': renderProfile(); break;
        case 'login': renderAuth('login'); break;
        case 'register': renderAuth('register'); break;
        default: await renderHome(); break;
      }
    } catch (e) {
      console.error(e);
      VIEW.innerHTML = emptyState('info', 'Algo deu errado', 'Tente novamente em instantes.', `<button class="btn primary sm" data-nav="home">Voltar ao início</button>`);
    }
  }
  window.Ford.render = router;

  /* ---------- ACTIONS ---------- */
  function copyText(text) {
    const done = () => toast('Copiado para a área de transferência');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else fallbackCopy(text, done);
  }
  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('Não foi possível copiar', 'error'); }
    ta.remove();
  }
  function shareContent(title, text, url) {
    const link = url || location.href;
    if (navigator.share) {
      navigator.share({ title, text, url: link }).catch(() => {});
    } else {
      copyText(link);
    }
  }
  function addDownload() {
    const info = state.detail && (state.detail.vod_info || state.detail);
    if (!info) return;
    const n = normVod(info);
    const ep = state.currentEpisode || 1;
    if (state.downloads.some((d) => Number(d.id) === n.id && Number(d.episode) === Number(ep))) { toast('Este episódio já foi baixado'); return; }
    state.downloads.unshift({ id: n.id, name: n.name, pic: n.pic, episode: ep, size: '720p • 480 MB', status: 'done', progress: 100, updated: Date.now() });
    saveDownloads();
    toast('Download concluído! Veja em Downloads.');
  }
  function addComment() {
    const input = $('#comment-input');
    if (!input) return;
    const text = input.value.trim();
    if (!text) { toast('Escreva um comentário primeiro', 'error'); return; }
    const id = String(state.detailId);
    state.comments[id] = state.comments[id] || [];
    state.comments[id].unshift({ name: (state.user && state.user.name) || 'Você', time: 'agora', text, likes: 0 });
    saveComments();
    input.value = '';
    const list = $('#comment-list');
    if (list) {
      const el = document.createElement('div');
      el.className = 'comment';
      el.innerHTML = `<div class="avatar">${esc(((state.user && state.user.name) || 'V').slice(0, 1).toUpperCase())}</div><div class="body"><div class="who"><b>${esc((state.user && state.user.name) || 'Você')}</b><span>agora</span></div><div class="text">${esc(text)}</div><div class="meta"><button data-like>${icon('heart')} 0</button><button data-reply>Responder</button></div></div>`;
      list.prepend(el);
    }
    toast('Comentário publicado');
  }
  function openSeasons() {
    const info = state.detail && (state.detail.vod_info || state.detail);
    const seasons = seasonsOf(info || {});
    if (!seasons.length) return;
    openSheet(`<h3>Temporadas</h3><div class="season-tabs" style="flex-direction:column;align-items:stretch">${seasons.map((s) => `<button class="season-tab ${s.current ? 'active' : ''}" data-season-id="${s.id}">${esc(s.name)}${s.current ? ' • atual' : ''}</button>`).join('')}</div>`);
  }
  function openFeedbackSheet() {
    const types = ['Problema de conteúdo', 'Problema de reprodução', 'Problema de download', 'Outro'];
    openSheet(`<h3>Enviar feedback</h3><div class="sheet-sub">Conte o que aconteceu com este título.</div>
      <div class="sheet-options">${types.map((t, i) => `<button class="sheet-opt ${i === 0 ? 'active' : ''}" data-sheet-fb="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      <div class="field"><label>DESCRIÇÃO</label><div class="input" style="height:100px;align-items:flex-start;padding-top:10px"><textarea id="sheet-fb-text" style="flex:1;background:none;border:0;outline:0;resize:none;height:78px;font-size:12px;color:#eff1f6" placeholder="Descreva o problema..."></textarea></div></div>
      <button class="btn primary block" style="margin-top:14px" data-sheet-fb-submit>Enviar</button>`);
  }
  function openRateSheet() {
    openSheet(`<h3>Avaliar o FordBrowser</h3><div class="sheet-sub">Sua opinião ajuda a melhorar o app.</div><div style="display:flex;justify-content:center;gap:10px;padding:10px 0 16px">${[1,2,3,4,5].map((i) => `<button class="icon-btn" style="width:42px;height:42px;color:#ffb800" data-rate-star="${i}">${icon('star')}</button>`).join('')}</div><button class="btn primary block" data-rate-submit>Enviar avaliação</button>`);
  }
  function openVip() {
    modal('FordBrowser VIP', 'Aproveite o melhor do streaming sem anúncios, com qualidade máxima, downloads ilimitados e lançamentos exclusivos.<br><br><b style="color:#ffd166">Plano mensal: R$ 19,90</b><br>Plano anual: R$ 149,90 (2 meses grátis)', `<button class="btn ghost" data-modal-close>Agora não</button><button class="btn gold" data-modal-close data-vip-buy>Assinar VIP</button>`);
  }
  function handleAuth(mode) {
    const user = ($('#auth-user') && $('#auth-user').value || '').trim();
    const pass = ($('#auth-pass') && $('#auth-pass').value || '');
    const pass2 = ($('#auth-pass2') && $('#auth-pass2').value || '');
    if (!user) { toast('Informe seu e-mail ou usuário', 'error'); return; }
    if (pass.length < 6) { toast('A senha deve ter pelo menos 6 caracteres', 'error'); return; }
    if (mode === 'register' && pass !== pass2) { toast('As senhas não conferem', 'error'); return; }
    if (mode === 'register' && !state.agree) { toast('Aceite os termos para continuar', 'error'); return; }
    state.user = {
      name: user.includes('@') ? user.split('@')[0] : user,
      email: user.includes('@') ? user : '',
      id: 'FB' + Math.random().toString(36).slice(2, 8).toUpperCase(),
      code: 'FB' + state.seed.slice(0, 6),
      vip: false,
      joined: Date.now()
    };
    saveUser();
    toast(mode === 'login' ? 'Login realizado com sucesso' : 'Conta criada com sucesso');
    nav('#/mine');
  }
  function setLanguage(id) {
    state.language = id;
    LS.set('ford_language', id);
    toast('Idioma atualizado');
    nav('#/mine');
  }
  function removeHistory(key) {
    const [id, ep] = String(key).split(':');
    state.history = state.history.filter((h) => !(Number(h.id) === Number(id) && Number(h.episode) === Number(ep)));
    saveHistory(); renderHistory(); toast('Removido do histórico');
  }
  function removeFavorite(id) {
    state.favorites = state.favorites.filter((f) => Number(f.id) !== Number(id));
    saveFavorites(); renderFavorites(); toast('Removido da Minha lista');
  }
  function removeDownload(key) {
    const [id, ep] = String(key).split(':');
    state.downloads = state.downloads.filter((d) => !(Number(d.id) === Number(id) && Number(d.episode) === Number(ep)));
    saveDownloads(); renderDownloads(); toast('Download removido');
  }
  function clearCache() {
    const keep = { ford_user: LS.get('ford_user', null), ford_favorites: LS.get('ford_favorites', []), ford_history: LS.get('ford_history', []), ford_downloads: LS.get('ford_downloads', []), ford_seed: state.seed };
    localStorage.clear();
    Object.entries(keep).forEach(([k, v]) => { if (v != null) LS.set(k, v); });
    API.clear();
    toast('Cache limpo com sucesso');
  }

  /* ---------- EVENTS ---------- */
  document.addEventListener('click', async (e) => {
    const hit = (sel) => e.target.closest(sel);
    let el;

    if (hit('[data-modal-close]')) { closeModal(); return; }
    if (hit('[data-vip-buy]')) { if (state.user) { state.user.vip = true; saveUser(); } toast('VIP ativado! Aproveite.'); return; }

    if ((el = hit('[data-nav]'))) { nav('#/' + el.dataset.nav); return; }
    if (hit('[data-back]')) { if (history.length > 1) history.back(); else nav('#/home'); return; }

    if ((el = hit('[data-play]'))) {
      const seed = state.pendingVod && Number(state.pendingVod.id) === Number(el.dataset.play) ? state.pendingVod : null;
      await startPlay(el.dataset.play, 1, seed);
      return;
    }
    if (hit('[data-play-detail]')) { await startPlay(state.detailId, state.currentEpisode, state.detail && state.detail.vod_info); return; }
    if ((el = hit('[data-resume]'))) { await startPlay(el.dataset.vod, el.dataset.resume, state.pendingVod); return; }
    if ((el = hit('[data-ep]'))) {
      state.currentEpisode = Number(el.dataset.ep);
      $$('[data-ep]').forEach((b) => b.classList.toggle('active', Number(b.dataset.ep) === state.currentEpisode));
      await startPlay(state.detailId, state.currentEpisode, state.detail && state.detail.vod_info);
      return;
    }
    if (hit('[data-ep-more]')) {
      const info = state.detail && (state.detail.vod_info || state.detail);
      const eps = episodesOf(info || {});
      const grid = $('#ep-grid');
      if (grid) grid.innerHTML = episodeGridMarkup(eps, state.currentEpisode, eps.length);
      return;
    }
    if ((el = hit('[data-vod]'))) {
      const v = state.pendingVod;
      if (v && Number(v.id) === Number(el.dataset.vod)) seedFromVod(v);
      nav('#/detail/' + el.dataset.vod);
      return;
    }
    if ((el = hit('[data-topic]'))) { nav('#/topic/' + el.dataset.topic); return; }
    if ((el = hit('[data-channel]'))) { changeChannel(el.dataset.channel); return; }
    if ((el = hit('[data-rank-tab]'))) { switchRank(el.dataset.rankTab); return; }
    if ((el = hit('[data-topic-tab]'))) { switchTopic(el.dataset.topicTab); return; }
    if ((el = hit('[data-hero-dot]'))) { if (state.heroMove) state.heroMove(Number(el.dataset.heroDot)); return; }
    if ((el = hit('[data-class-type]'))) { await changeClassType(el.dataset.classType); return; }
    if (hit('[data-filter-toggle]')) { const p = $('#filter-panel'); if (p) p.classList.toggle('open'); return; }
    if (hit('[data-filter-open]')) { const p = $('#filter-panel'); if (p) p.classList.add('open'); return; }
    if ((el = hit('[data-filter-key]'))) {
      state.classFilters[el.dataset.filterKey] = el.dataset.filterVal;
      const group = el.closest('.filter-group');
      if (group) $$('.filter-opt', group).forEach((b) => b.classList.toggle('active', b === el));
      return;
    }
    if (hit('[data-filter-reset]')) { state.classFilters = { type: 'Tudo', year: 'Tudo', sort: 'Popularidade' }; await renderCategory(); return; }
    if (hit('[data-filter-apply]')) { await applyClassFilters(); return; }

    if ((el = hit('[data-search-type]'))) { switchSearchType(el.dataset.searchType); return; }
    if ((el = hit('[data-search-hot]'))) {
      state.searchKw = el.dataset.searchHot;
      const input = $('#search-input');
      if (input) input.value = state.searchKw;
      await runSearch();
      return;
    }
    if (hit('[data-search-clear]')) { LS.set('ford_search_history', []); const b = $('#search-body'); if (b) b.innerHTML = searchDiscoveryMarkup(); return; }
    if (hit('[data-search-clear-input]')) { state.searchKw = ''; const input = $('#search-input'); if (input) { input.value = ''; input.focus(); } await runSearch(); return; }
    if (hit('[data-search-retry]')) { await runSearch(); return; }
    if (hit('[data-search-request]')) { toast('Pedido registrado. Obrigado!'); return; }

    if (hit('[data-desc-toggle]')) { toggleDesc(hit('[data-desc-toggle]')); return; }
    if (hit('[data-fav]')) {
      const info = state.detail && (state.detail.vod_info || state.detail);
      if (!info) return;
      const added = toggleFavorite(info);
      const btn = hit('[data-fav]');
      btn.classList.toggle('active', added);
      const span = btn.querySelector('span');
      if (span) span.textContent = added ? 'Favoritado' : 'Favoritar';
      return;
    }
    if (hit('[data-share]')) {
      const info = state.detail && (state.detail.vod_info || state.detail);
      const n = info ? normVod(info) : { name: 'FordBrowser' };
      shareContent(n.name, 'Assista ' + n.name + ' grátis no FordBrowser', location.href);
      return;
    }
    if (hit('[data-share-invite]')) { shareContent('FordBrowser', 'Assista filmes e séries grátis no FordBrowser. Use meu código ' + inviteCode(), location.origin + '/#/home?ref=' + inviteCode()); return; }
    if (hit('[data-copy-code]')) { copyText(inviteCode()); return; }
    if (hit('[data-download]')) { addDownload(); return; }
    if (hit('[data-feedback]')) { openFeedbackSheet(); return; }
    if (hit('[data-vip]')) { openVip(); return; }
    if (hit('[data-send-comment]')) { addComment(); return; }
    if (hit('[data-like]') || hit('[data-reply]')) { toast('Interação registrada'); return; }

    if ((el = hit('[data-history-del]'))) { removeHistory(el.dataset.historyDel); return; }
    if (hit('[data-history-clear]')) { state.history = []; saveHistory(); renderHistory(); toast('Histórico limpo'); return; }
    if ((el = hit('[data-fav-del]'))) { removeFavorite(el.dataset.favDel); return; }
    if ((el = hit('[data-download-del]'))) { removeDownload(el.dataset.downloadDel); return; }

    if (hit('[data-adult-toggle]')) { state.adult = !state.adult; LS.set('ford_adult', state.adult); $$('.toggle[data-adult-toggle], [data-adult-toggle]').forEach((b) => b.classList.toggle('on', state.adult)); toast(state.adult ? 'Conteúdo adulto ativado' : 'Conteúdo adulto desativado'); return; }
    if ((el = hit('[data-toggle-setting]'))) {
      const k = el.dataset.toggleSetting;
      const key = 'ford_' + k;
      const val = !LS.get(key, true);
      LS.set(key, val);
      el.classList.toggle('on', val);
      toast((k === 'autoplay' ? 'Reprodução automática' : 'Notificações') + (val ? ' ativada' : ' desativada'));
      return;
    }
    if (hit('[data-clear-cache]')) { clearCache(); return; }
    if (hit('[data-privacy]')) { modal('Política de privacidade', 'O FordBrowser respeita sua privacidade. Não coletamos dados pessoais sem seu consentimento. Histórico, favoritos e preferências são armazenados apenas no seu dispositivo. Ao usar o app, você concorda com o uso de dados anônimos para melhorar a experiência.<br><br>Este é um projeto de demonstração baseado no aplicativo FordBrowser.'); return; }
    if (hit('[data-support]')) { modal('Atendimento', 'Precisa de ajuda? Fale com a nossa equipe:<br><br><b>E-mail:</b> suporte@fordbrowser.app<br><b>Horário:</b> seg–sex, 9h às 18h<br><br>Responderemos em até 24 horas.'); return; }
    if (hit('[data-rate]')) { openRateSheet(); return; }
    if ((el = hit('[data-rate-star]'))) { state.rating = Number(el.dataset.rateStar); $$('[data-rate-star]').forEach((b) => b.style.color = Number(b.dataset.rateStar) <= state.rating ? '#ffb800' : '#5d6878'); return; }
    if (hit('[data-rate-submit]')) { closeSheet(); toast('Obrigado pela sua avaliação!'); return; }
    if (hit('[data-update]')) { toast('Você já está na versão mais recente (3.0.0)'); return; }
    if (hit('[data-about]')) { modal('Sobre o FordBrowser', 'FordBrowser 3.0.0 (build 30000)<br><br>Um aplicativo de streaming gratuito com filmes, séries, animes, novelas e documentários. Catálogo fornecido por Freecine.<br><br>Este projeto é uma recriação web para fins educacionais e de demonstração.'); return; }
    if (hit('[data-logout]')) { state.user = null; LS.del('ford_user'); nav('#/mine'); toast('Você saiu da conta'); return; }
    if ((el = hit('[data-lang]'))) { setLanguage(el.dataset.lang); return; }
    if ((el = hit('[data-pf-gender]'))) { state.tempGender = el.dataset.pfGender; $$('[data-pf-gender]').forEach((b) => b.classList.toggle('active', b === el)); return; }
    if (hit('[data-pf-save]')) {
      if (!state.user) return;
      state.user.name = ($('#pf-name') && $('#pf-name').value || state.user.name).trim() || state.user.name;
      state.user.phone = ($('#pf-phone') && $('#pf-phone').value || '').trim();
      state.user.sign = ($('#pf-sign') && $('#pf-sign').value || '').trim();
      if (state.tempGender) state.user.gender = state.tempGender;
      saveUser(); toast('Perfil atualizado'); nav('#/mine');
      return;
    }
    if ((el = hit('[data-auth-submit]'))) { handleAuth(el.dataset.authSubmit); return; }
    if (hit('[data-auth-eye]')) {
      const input = $('#auth-pass');
      if (input) { input.type = input.type === 'password' ? 'text' : 'password'; hit('[data-auth-eye]').innerHTML = icon(input.type === 'password' ? 'eye' : 'eye-off'); }
      return;
    }
    if (hit('[data-agree]')) { state.agree = !state.agree; const b = hit('[data-agree]'); b.classList.toggle('on', state.agree); b.innerHTML = state.agree ? icon('check') : ''; return; }
    if (hit('[data-social]')) { toast('Login social estará disponível em breve'); return; }
    if ((el = hit('[data-fb-type]'))) { $$('[data-fb-type]').forEach((b) => b.classList.toggle('active', b === el)); return; }
    if (hit('[data-fb-submit]')) { toast('Feedback enviado. Obrigado!'); nav('#/mine'); return; }
    if ((el = hit('[data-sheet-fb]'))) { $$('[data-sheet-fb]').forEach((b) => b.classList.toggle('active', b === el)); return; }
    if (hit('[data-sheet-fb-submit]')) { closeSheet(); toast('Feedback enviado. Obrigado!'); return; }
    if ((el = hit('[data-season-id]'))) { closeSheet(); nav('#/detail/' + el.dataset.seasonId); return; }

    if ((el = hit('[data-retry]'))) {
      const r = el.dataset.retry;
      if (r === 'home') await renderHome();
      else if (r === 'rank') await renderRank();
      else if (r === 'category') await renderCategory();
      else if (r === 'detail') await renderDetail(el.dataset.id || state.detailId);
      else if (r === 'topic') await renderTopic(el.dataset.id);
      return;
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeSheet(); closeModal(); }
  });

  /* ---------- INIT ---------- */
  function tickClock() {
    const el = $('#device-clock');
    if (!el) return;
    const d = new Date();
    el.textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function init() {
    tickClock();
    setInterval(tickClock, 30000);
    window.addEventListener('hashchange', router);
    if (!location.hash) location.hash = '#/home';
    setTimeout(() => { const s = $('#splash'); if (s) s.classList.add('done'); const sh = $('#shell'); if (sh) sh.hidden = false; }, 850);
    router();
    window.Ford.onPlayerClose = () => {
      if (state.screen === 'detail') {
        const grid = $('#ep-grid');
        if (grid && state.detail) {
          const info = state.detail.vod_info || state.detail;
          if (normVod(info).total > 1) grid.innerHTML = episodeGridMarkup(episodesOf(info), state.currentEpisode);
        }
      }
    };
  }
  init();
})();
