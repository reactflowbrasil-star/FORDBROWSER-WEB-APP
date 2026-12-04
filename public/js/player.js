/* FordBrowser video player — HLS + MP4, custom controls, gestures. */
(function () {
  'use strict';
  const icon = (name, cls) => `<svg class="icon ${cls || ''}"><use href="#i-${name}"></use></svg>`;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (sec) => {
    sec = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };
  const root = document.getElementById('player-root');
  const S = {
    open: false, vod: null, info: null, episodes: [], episode: 1,
    hls: null, hideTimer: null, nextTimer: null, speed: 1, brightness: 1,
    lastTap: 0, tapTimer: null, pressTimer: null, gestureStart: null,
    nextShown: false, trailerMode: false, trailerSeq: 0
  };

  function open(opts) {
    if (S.open) close(true);
    S.open = true;
    S.vod = opts.vod;
    S.info = opts.info || {};
    S.episodes = opts.episodes || [];
    S.episode = Number(opts.episode) || 1;
    S.nextShown = false;
    S.speed = 1;
    S.brightness = 1;
    document.body.style.overflow = 'hidden';
    root.innerHTML = `<div class="player" id="p-root">
      <div class="player-stage" id="p-stage">
        <video id="p-video" playsinline webkit-playsinline preload="metadata"></video>
        <div class="player-gesture"><div class="gz" data-gz="left"></div><div class="gz" data-gz="right"></div></div>
        <div class="player-top" id="p-top">
          <button class="icon-btn" data-player-close aria-label="Voltar">${icon('back')}</button>
          <div class="pt-title"><b id="p-title"></b><span id="p-sub"></span></div>
          <button class="icon-btn" data-player-settings aria-label="Configurações">${icon('settings')}</button>
        </div>
        <div class="player-center" id="p-center">
          <button class="pc-btn" data-player-rewind aria-label="Voltar 10s">${icon('rewind')}</button>
          <button class="pc-btn big" data-player-play id="p-play-big" aria-label="Reproduzir">${icon('play')}</button>
          <button class="pc-btn" data-player-forward aria-label="Avançar 10s">${icon('forward')}</button>
        </div>
        <div class="gesture-toast" id="g-toast"></div>
        <div class="player-bottom" id="p-bottom">
          <div class="pb-progress">
            <span class="pb-time" id="p-cur">00:00</span>
            <div class="seek" id="p-seek"><div class="track"><div class="buffered" id="p-buffered"></div><div class="played" id="p-played"></div><div class="knob" id="p-knob"></div></div></div>
            <span class="pb-time" id="p-dur">00:00</span>
          </div>
          <div class="pb-buttons">
            <div class="pb-left">
              <button class="pb-btn" data-player-play id="p-play-small">${icon('play')}<span>Play</span></button>
              <button class="pb-btn" data-player-next id="p-next-btn">${icon('next')}<span>Próximo</span></button>
              <button class="pb-btn" data-player-mute id="p-mute">${icon('volume')}<span>Som</span></button>
            </div>
            <div class="pb-right">
              <button class="pb-btn" data-player-speed id="p-speed-btn">${icon('settings')}<span>1x</span></button>
              <button class="pb-btn" id="p-episodes" data-player-episodes>${icon('list')}<span>Episódios</span></button>
              <button class="pb-btn" data-player-fullscreen id="p-full-btn">${icon('fullscreen')}<span>Tela</span></button>
            </div>
          </div>
        </div>
      </div>
    </div>`;
    bind();
    const epBtn = document.getElementById('p-episodes');
    if (epBtn) epBtn.style.display = S.episodes.length > 1 ? '' : 'none';
    loadEpisode(S.episode, true);
    scheduleHide();
  }

  function bind() {
    const v = document.getElementById('p-video');
    const stage = document.getElementById('p-stage');
    const seek = document.getElementById('p-seek');
    if (!v || !stage) return;

    v.addEventListener('timeupdate', onTime);
    v.addEventListener('durationchange', onTime);
    v.addEventListener('progress', onTime);
    v.addEventListener('play', () => { updatePlayIcon(); scheduleHide(); });
    v.addEventListener('pause', () => { updatePlayIcon(); showControls(); });
    v.addEventListener('ended', onEnded);
    v.addEventListener('error', onVideoError);

    stage.addEventListener('click', (e) => {
      if (e.target.closest('button, .seek, .player-top, .player-bottom')) return;
      toggleControls();
    });
    stage.addEventListener('mousemove', () => { showControls(); scheduleHide(); });

    // seek bar
    let dragging = false;
    const seekTo = (clientX) => {
      const rect = seek.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      if (v.duration) v.currentTime = ratio * v.duration;
      updateTime();
    };
    seek.addEventListener('pointerdown', (e) => { dragging = true; seek.setPointerCapture(e.pointerId); seekTo(e.clientX); });
    seek.addEventListener('pointermove', (e) => { if (dragging) seekTo(e.clientX); });
    seek.addEventListener('pointerup', (e) => { dragging = false; try { seek.releasePointerCapture(e.pointerId); } catch (err) {} });
    seek.addEventListener('pointercancel', () => { dragging = false; });

    // gestures
    stage.addEventListener('touchstart', onTouchStart, { passive: false });
    stage.addEventListener('touchmove', onTouchMove, { passive: false });
    stage.addEventListener('touchend', onTouchEnd, { passive: true });
    stage.addEventListener('touchcancel', onTouchEnd, { passive: true });

    document.addEventListener('fullscreenchange', updateFullIcon);
    document.addEventListener('keydown', onKey);
  }

  function stopVideo(v) {
    if (!v) return;
    try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {}
  }

  function removeTrailer() {
    const stage = document.getElementById('p-stage');
    if (!stage) return;
    stage.classList.remove('trailer-mode');
    stage.querySelectorAll('#p-trailer, .trailer-tag, .trailer-note, .trailer-link, .trailer-error').forEach((el) => el.remove());
  }

  function setLoading(on) {
    const stage = document.getElementById('p-stage');
    if (stage) stage.classList.toggle('loading', !!on);
  }

  async function fetchTrailer(title, year) {
    if (!title || !window.API || !window.API.trailer) return null;
    try { return await window.API.trailer(title, year); } catch (e) { return null; }
  }

  function loadEpisode(ep, autoplay) {
    const v = document.getElementById('p-video');
    if (!v) return;
    S.episode = Number(ep) || 1;
    S.trailerSeq += 1;
    const seq = S.trailerSeq;
    S.nextShown = false;
    removeNextCard();
    if (S.hls) { try { S.hls.destroy(); } catch (e) {} S.hls = null; }
    stopVideo(v);
    removeTrailer();
    S.trailerMode = false;
    setLoading(true);
    const epObj = S.episodes.find((e) => Number(e.ep) === Number(S.episode)) || S.episodes[0];
    const title = S.vod.name;
    const sub = S.episodes.length > 1 ? `Episódio ${S.episode}${epObj && epObj.title && String(epObj.title) !== String(S.episode) ? ' • ' + epObj.title : ''}` : (S.vod.year || 'Filme');
    const t = document.getElementById('p-title'), s = document.getElementById('p-sub');
    if (t) t.textContent = title;
    if (s) s.textContent = sub;
    const nextBtn = document.getElementById('p-next-btn');
    if (nextBtn) nextBtn.style.opacity = hasNext() ? '1' : '.35';
    fetchTrailer(title, S.vod.year || '').then((data) => {
      if (!S.open || seq !== S.trailerSeq) return;
      if (data && data.video_id) renderTrailer(data, sub);
      else startFallback(title);
    });
    updatePlayIcon();
    updateTime();
    updateSpeedLabel();
  }

  function renderTrailer(data, sub) {
    const stage = document.getElementById('p-stage');
    const v = document.getElementById('p-video');
    if (!stage) return;
    if (v) { stopVideo(v); v.style.display = 'none'; }
    removeTrailer();
    const frame = document.createElement('iframe');
    frame.id = 'p-trailer';
    frame.className = 'player-trailer';
    frame.src = data.embed_url || `https://www.youtube.com/embed/${encodeURIComponent(data.video_id)}?autoplay=0&rel=0&modestbranding=1&playsinline=1&hl=pt-BR`;
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.setAttribute('allowfullscreen', '');
    stage.appendChild(frame);
    const tag = document.createElement('div');
    tag.className = 'trailer-tag';
    tag.textContent = 'TRAILER OFICIAL';
    stage.appendChild(tag);
    const note = document.createElement('div');
    note.className = 'trailer-note';
    note.textContent = 'Conteúdo completo no app FordBrowser';
    stage.appendChild(note);
    const link = document.createElement('div');
    link.className = 'trailer-link';
    link.innerHTML = `<a href="${esc(data.watch_url || '#')}" target="_blank" rel="noopener">Abrir no YouTube</a>`;
    stage.appendChild(link);
    stage.classList.add('trailer-mode');
    S.trailerMode = true;
    setLoading(false);
    const s = document.getElementById('p-sub');
    if (s) s.textContent = `Trailer oficial • ${sub}`;
  }

  function startFallback(title) {
    const stage = document.getElementById('p-stage');
    const v = document.getElementById('p-video');
    if (!stage) return;
    if (v) { stopVideo(v); v.style.display = 'none'; }
    removeTrailer();
    setLoading(false);
    S.trailerMode = true;
    stage.classList.add('trailer-mode');
    const box = document.createElement('div');
    box.className = 'trailer-error';
    box.innerHTML = `<b>Trailer indisponível agora</b><span>Não foi possível carregar o vídeo deste título.</span><a href="https://www.youtube.com/results?search_query=${encodeURIComponent(title + ' trailer oficial')}" target="_blank" rel="noopener">Buscar no YouTube</a>`;
    stage.appendChild(box);
    const s = document.getElementById('p-sub');
    if (s) s.textContent = 'Trailer indisponível';
  }

  function onTime() {
    const v = document.getElementById('p-video');
    if (!v || S.trailerMode) return;
    const cur = document.getElementById('p-cur'), dur = document.getElementById('p-dur');
    const played = document.getElementById('p-played'), buffered = document.getElementById('p-buffered'), knob = document.getElementById('p-knob');
    const d = v.duration || 0;
    const c = v.currentTime || 0;
    if (cur) cur.textContent = fmt(c);
    if (dur) dur.textContent = fmt(d);
    const pct = d ? (c / d) * 100 : 0;
    if (played) played.style.width = pct + '%';
    if (knob) knob.style.left = pct + '%';
    if (buffered && v.buffered && v.buffered.length) {
      try { buffered.style.width = Math.min(100, (v.buffered.end(v.buffered.length - 1) / d) * 100) + '%'; } catch (e) {}
    }
    if (d && c / d > 0.9) showNext();
    if (Math.floor(c) % 5 === 0) saveProgress();
  }

  function updatePlayIcon() {
    const v = document.getElementById('p-video');
    if (!v || S.trailerMode) return;
    const big = document.getElementById('p-play-big');
    const small = document.getElementById('p-play-small');
    const paused = v.paused;
    if (big) big.innerHTML = icon(paused ? 'play' : 'pause');
    if (small) small.innerHTML = icon(paused ? 'play' : 'pause') + `<span>${paused ? 'Play' : 'Pause'}</span>`;
  }
  function togglePlay() {
    const v = document.getElementById('p-video');
    if (!v || S.trailerMode) return;
    if (v.paused) v.play().catch(() => {}); else v.pause();
  }
  function seekBy(n) {
    const v = document.getElementById('p-video');
    if (!v || S.trailerMode) return;
    v.currentTime = Math.min(v.duration || 0, Math.max(0, v.currentTime + n));
    updateTime();
    showGesture((n > 0 ? '+' : '') + n + 's', n > 0 ? 'forward' : 'rewind');
  }
  function updateTime() { onTime(); }

  function showControls() {
    ['p-top', 'p-center', 'p-bottom'].forEach((id) => { const el = document.getElementById(id); if (el) el.classList.remove('hide'); });
  }
  function hideControls() {
    const v = document.getElementById('p-video');
    if (S.trailerMode || (v && v.paused)) return;
    ['p-top', 'p-center', 'p-bottom'].forEach((id) => { const el = document.getElementById(id); if (el) el.classList.add('hide'); });
  }
  function toggleControls() {
    const top = document.getElementById('p-top');
    if (!top) return;
    if (top.classList.contains('hide')) { showControls(); scheduleHide(); } else hideControls();
  }
  function scheduleHide() {
    clearTimeout(S.hideTimer);
    S.hideTimer = setTimeout(hideControls, 3200);
  }
  function showGesture(text, iconName) {
    const el = document.getElementById('g-toast');
    if (!el) return;
    el.innerHTML = `${icon(iconName || 'volume')}<span>${esc(text)}</span>`;
    el.classList.add('show');
    clearTimeout(S.gestureTimer);
    S.gestureTimer = setTimeout(() => el.classList.remove('show'), 900);
  }

  /* ---------- gestures ---------- */
  function onTouchStart(e) {
    if (S.trailerMode || e.target.closest('button, .seek')) return;
    const t = e.touches[0];
    S.gestureStart = { x: t.clientX, y: t.clientY, time: Date.now(), side: t.clientX < window.innerWidth / 2 ? 'left' : 'right', moved: false };
    clearTimeout(S.pressTimer);
    S.pressTimer = setTimeout(() => {
      const v = document.getElementById('p-video');
      if (v && S.gestureStart && !S.gestureStart.moved) { v.playbackRate = 2; S.longPress = true; showGesture('2x', 'forward'); }
    }, 520);
  }
  function onTouchMove(e) {
    if (!S.gestureStart) return;
    const t = e.touches[0];
    const dy = t.clientY - S.gestureStart.y;
    const dx = t.clientX - S.gestureStart.x;
    if (Math.abs(dy) > 10 || Math.abs(dx) > 10) S.gestureStart.moved = true;
    if (Math.abs(dy) > 26 && Math.abs(dx) < 40) {
      e.preventDefault();
      clearTimeout(S.pressTimer);
      const v = document.getElementById('p-video');
      if (!v) return;
      const delta = -dy / 180;
      if (S.gestureStart.side === 'right') {
        v.volume = Math.min(1, Math.max(0, v.volume + delta * 0.06));
        showGesture(Math.round(v.volume * 100) + '%', v.volume === 0 ? 'mute' : 'volume');
      } else {
        S.brightness = Math.min(1.6, Math.max(0.35, S.brightness + delta * 0.08));
        v.style.filter = `brightness(${S.brightness})`;
        showGesture(Math.round(S.brightness * 100) + '%', 'sparkles');
      }
    }
  }
  function onTouchEnd(e) {
    clearTimeout(S.pressTimer);
    const v = document.getElementById('p-video');
    if (S.longPress) { if (v) v.playbackRate = S.speed; S.longPress = false; }
    if (!S.gestureStart) return;
    const dt = Date.now() - S.gestureStart.time;
    const moved = S.gestureStart.moved;
    const side = S.gestureStart.side;
    S.lastTouch = Date.now();
    if (!moved && dt < 280) {
      const now = Date.now();
      if (now - S.lastTap < 330) {
        seekBy(side === 'left' ? -10 : 10);
        S.lastTap = 0;
      } else {
        S.lastTap = now;
        clearTimeout(S.tapTimer);
        S.tapTimer = setTimeout(() => { toggleControls(); }, 260);
      }
    }
    S.gestureStart = null;
  }
  function onKey(e) {
    if (!S.open) return;
    if (e.key === ' ' || e.key === 'k') { e.preventDefault(); togglePlay(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); seekBy(-10); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); seekBy(10); }
    else if (e.key === 'f') { toggleFullscreen(); }
    else if (e.key === 'm') { toggleMute(); }
    else if (e.key === 'Escape') { close(); }
  }

  /* ---------- next ---------- */
  function currentIndex() { return S.episodes.findIndex((e) => Number(e.ep) === Number(S.episode)); }
  function hasNext() { const i = currentIndex(); return i >= 0 && i < S.episodes.length - 1; }
  function nextEpisode() {
    const i = currentIndex();
    if (i >= 0 && i < S.episodes.length - 1) {
      saveProgress();
      loadEpisode(S.episodes[i + 1].ep, true);
      showControls();
    } else {
      toast('Este é o último episódio disponível.');
    }
  }
  function showNext() {
    if (S.trailerMode || S.nextShown || !hasNext()) return;
    S.nextShown = true;
    const i = currentIndex();
    const next = S.episodes[i + 1];
    const card = document.createElement('div');
    card.className = 'next-card';
    card.innerHTML = `<img src="${esc(S.vod.pic)}" alt=""><div class="nx"><span>Próximo episódio</span><b>${esc(S.vod.name)} • EP ${next.ep}</b><button data-next-play>Assistir agora</button></div>`;
    const stage = document.getElementById('p-stage');
    if (stage) stage.appendChild(card);
    if (window.Ford && window.Ford.state && window.Ford.state.user && window.Ford.state.user.autoplay === false) return;
    clearTimeout(S.nextTimer);
    S.nextTimer = setTimeout(() => { if (S.open) nextEpisode(); }, 6000);
  }
  function removeNextCard() {
    clearTimeout(S.nextTimer);
    const c = document.querySelector('.next-card');
    if (c) c.remove();
  }
  function onEnded() {
    saveProgress();
    showNext();
    updatePlayIcon();
  }
  function onVideoError() {
    showGesture('Não foi possível carregar o vídeo', 'info');
  }

  /* ---------- sheets ---------- */
  function openSpeedSheet() {
    const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];
    playerSheet(`<h3>Velocidade de reprodução</h3><div class="speed-list">${speeds.map((s) => `<button class="speed-item ${S.speed === s ? 'active' : ''}" data-speed="${s}">${s}x</button>`).join('')}</div>`);
  }
  function openQualitySheet() {
    const levels = S.hls && S.hls.levels ? S.hls.levels : [];
    const current = S.hls ? S.hls.currentLevel : -1;
    const opts = [`<button class="sheet-opt ${current === -1 ? 'active' : ''}" data-quality="-1">Auto</button>`].concat(levels.map((l, i) => `<button class="sheet-opt ${current === i ? 'active' : ''}" data-quality="${i}">${l.height ? l.height + 'p' : (l.name || 'Nível ' + (i + 1))}</button>`));
    playerSheet(`<h3>Qualidade</h3><div class="sheet-sub">A qualidade se ajusta automaticamente à sua conexão.</div><div class="sheet-options">${opts.join('')}</div>`);
  }
  function openEpisodesSheet() {
    playerSheet(`<h3>Episódios</h3><div class="sheet-sub">${esc(S.vod.name)}</div><div class="ep-grid">${S.episodes.map((e) => `<button class="ep ${Number(e.ep) === Number(S.episode) ? 'active' : ''}" data-player-ep="${e.ep}">${esc(e.title || e.ep)}</button>`).join('')}</div>`);
  }
  function openSettingsSheet() {
    playerSheet(`<h3>Configurações do player</h3>
      <div class="sheet-row"><span>Velocidade</span><span class="val" id="ps-speed">${S.speed}x</span></div>
      <div class="sheet-row"><span>Qualidade</span><span class="val" id="ps-quality">${qualityLabel()}</span></div>
      <div class="sheet-row"><span>Áudio</span><span class="val">Dublado</span></div>
      <div class="sheet-row"><span>Legendas</span><span class="val">Desativadas</span></div>
      <div class="sheet-row"><span>Picture-in-Picture</span><button class="btn ghost sm" data-player-pip>Ativar</button></div>
      <div style="display:flex;gap:8px;margin-top:14px"><button class="btn ghost sm" data-player-speed style="flex:1">Velocidade</button><button class="btn ghost sm" data-player-episodes style="flex:1">Episódios</button></div>`);
  }
  function qualityLabel() {
    if (S.hls && S.hls.currentLevel >= 0 && S.hls.levels[S.hls.currentLevel]) return (S.hls.levels[S.hls.currentLevel].height || 'HD') + 'p';
    return 'Auto';
  }
  function updateQualityLabel() {
    const el = document.getElementById('ps-quality');
    if (el) el.textContent = qualityLabel();
  }
  function updateSpeedLabel() {
    const el = document.getElementById('p-speed-btn');
    if (el) el.innerHTML = icon('settings') + `<span>${S.speed}x</span>`;
    const el2 = document.getElementById('ps-speed');
    if (el2) el2.textContent = S.speed + 'x';
  }
  function setSpeed(s) {
    S.speed = Number(s);
    const v = document.getElementById('p-video');
    if (v) v.playbackRate = S.speed;
    updateSpeedLabel();
    closePlayerSheet();
    showGesture(S.speed + 'x', 'forward');
  }
  function setQuality(i) {
    if (S.hls) S.hls.currentLevel = Number(i);
    updateQualityLabel();
    closePlayerSheet();
    showGesture(qualityLabel(), 'settings');
  }
  function toggleMute() {
    const v = document.getElementById('p-video');
    if (!v) return;
    v.muted = !v.muted;
    const btn = document.getElementById('p-mute');
    if (btn) btn.innerHTML = icon(v.muted ? 'mute' : 'volume') + `<span>${v.muted ? 'Mudo' : 'Som'}</span>`;
    showGesture(v.muted ? 'Mudo' : 'Som ativado', v.muted ? 'mute' : 'volume');
  }
  function toggleFullscreen() {
    const p = document.getElementById('p-root');
    if (!document.fullscreenElement) {
      (p || document.documentElement).requestFullscreen && (p || document.documentElement).requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen && document.exitFullscreen().catch(() => {});
    }
  }
  function updateFullIcon() {
    const btn = document.getElementById('p-full-btn');
    if (btn) btn.innerHTML = icon(document.fullscreenElement ? 'exit-fullscreen' : 'fullscreen') + '<span>Tela</span>';
  }
  function togglePiP() {
    const v = document.getElementById('p-video');
    if (!v) return;
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
    else if (v.requestPictureInPicture) v.requestPictureInPicture().catch(() => toast('Picture-in-Picture indisponível'));
    else toast('Picture-in-Picture indisponível');
  }
  function saveProgress() {
    const v = document.getElementById('p-video');
    if (!v || !S.vod || S.trailerMode) return;
    if (v.currentTime > 2) {
      window.Ford.setProgress(S.vod.id, S.episode, v.currentTime, v.duration || 0);
      window.Ford.pushHistory(S.vod, S.episode, v.currentTime, v.duration || 0);
    }
  }
  function close(silent) {
    if (!S.open) return;
    closePlayerSheet();
    saveProgress();
    S.trailerSeq += 1;
    S.trailerMode = false;
    clearTimeout(S.hideTimer); clearTimeout(S.nextTimer); clearTimeout(S.tapTimer); clearTimeout(S.pressTimer);
    if (S.hls) { try { S.hls.destroy(); } catch (e) {} S.hls = null; }
    stopVideo(document.getElementById('p-video'));
    removeTrailer();
    root.innerHTML = '';
    document.body.style.overflow = '';
    S.open = false;
    if (!silent && window.Ford.onPlayerClose) window.Ford.onPlayerClose();
  }
  function toast(msg) { if (window.Ford && window.Ford.toast) window.Ford.toast(msg); }
  function playerSheet(html) {
    closePlayerSheet();
    const p = document.getElementById('p-root');
    if (!p) return;
    const wrap = document.createElement('div');
    wrap.className = 'player-panel-mask player-sheet';
    wrap.innerHTML = `<div class="player-panel"><div class="sheet-grip"></div>${html}</div>`;
    p.appendChild(wrap);
    requestAnimationFrame(() => {
      wrap.classList.add('open');
      const panel = wrap.querySelector('.player-panel');
      if (panel) panel.classList.add('open');
    });
    wrap.addEventListener('click', (e) => { if (e.target === wrap) closePlayerSheet(); });
  }
  function closePlayerSheet() {
    const m = document.querySelector('#p-root .player-sheet');
    if (!m) return;
    m.classList.remove('open');
    const panel = m.querySelector('.player-panel');
    if (panel) panel.classList.remove('open');
    setTimeout(() => m.remove(), 280);
  }

  window.addEventListener('hashchange', () => {
    if (S.open) close(true);
  });

  document.addEventListener('click', (e) => {
    if (!S.open) return;
    const hit = (sel) => e.target.closest(sel);
    let el;
    if (hit('[data-player-close]')) { close(); return; }
    if (hit('[data-player-play]')) { togglePlay(); return; }
    if (hit('[data-player-rewind]')) { seekBy(-10); return; }
    if (hit('[data-player-forward]')) { seekBy(10); return; }
    if (hit('[data-player-next]')) { nextEpisode(); return; }
    if (hit('[data-player-mute]')) { toggleMute(); return; }
    if (hit('[data-player-fullscreen]')) { toggleFullscreen(); return; }
    if (hit('[data-player-settings]')) { openSettingsSheet(); return; }
    if (hit('[data-player-speed]')) { openSpeedSheet(); return; }
    if (hit('[data-player-episodes]')) { openEpisodesSheet(); return; }
    if (hit('[data-player-pip]')) { togglePiP(); return; }
    if (hit('[data-next-play]')) { nextEpisode(); return; }
    if ((el = hit('[data-player-ep]'))) { const ep = Number(el.dataset.playerEp); closePlayerSheet(); loadEpisode(ep, true); showControls(); return; }
    if ((el = hit('[data-speed]'))) { setSpeed(el.dataset.speed); return; }
    if ((el = hit('[data-quality]'))) { setQuality(el.dataset.quality); return; }
  });

  window.Player = { open, close, state: S };
})();
