(function () {
  'use strict';

  const catalog = window.ZukiBoxCatalog;
  const browse = document.getElementById('browse');
  const overlay = document.getElementById('overlay');
  const navbar = document.querySelector('.topbar');
  const footer = document.getElementById('footer');
  const announcement = document.getElementById('announcement');
  const storageKey = 'zukibox-tv-v1';
  const savedTabs = ['home', 'movies', 'anime', 'cartoons', 'search', 'saved'];
  const indexed = new Map(catalog.titles.map(item => [item.id, item]));
  const colors = [['#31646d','#15282d'],['#78594a','#392324'],['#58577c','#20213a'],['#31683c','#182b23']];
  const navQuery = 'button:not(:disabled), a[href], input:not(:disabled), [tabindex="0"]';
  const data = load();
  const state = {
    tab: 'home', query: '', filter: 'all', results: [], keyboard: false, searchStatus: '', searchBusy: false,
    searchJob: null, searchTimer: null, player: null, returnFocus: null, modal: '', refreshOnClose: false,
    searchCache: new Map()
  };
  let youtubeApi;

  function load() {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || '{}');
      return {
        saved: Array.isArray(stored.saved) ? stored.saved.filter(item => item && item.id && item.title) : [],
        progress: stored.progress && typeof stored.progress === 'object' ? stored.progress : {}
      };
    } catch (_) {
      return {saved: [], progress: {}};
    }
  }
  function persist() {
    try { localStorage.setItem(storageKey, JSON.stringify(data)); } catch (_) { /* A private TV session still works. */ }
  }
  function esc(value) {
    return String(value || '').replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
  }
  function https(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' ? url.href : '';
    } catch (_) { return ''; }
  }
  function action(label, name, extra, title) {
    return '<button class="action' + (extra || '') + '" data-action="' + name + '"' +
      (title ? ' data-id="' + esc(title.id) + '"' : '') + '>' + label + '</button>';
  }
  function link(label, url, className) {
    const safe = https(url);
    return safe ? '<a class="' + className + '" href="' + esc(safe) + '">' + label + '</a>' : '';
  }
  function art(item, detail) {
    const value = colors[item.title.charCodeAt(0) % colors.length];
    const source = https(item.image);
    return '<span class="' + (detail ? 'detail-art' : 'card-art') + '" style="--art-light:' + value[0] + ';--art-deep:' + value[1] + '">' +
      '<span class="art-title">' + esc(item.title) + '</span>' +
      (source ? '<img alt="" ' + (detail ? '' : 'loading="lazy" ') + 'decoding="async" src="' + esc(source) + '">' : '') +
      (detail ? '' : progressBar(item.id)) + '</span>';
  }
  function progressBar(id) {
    const record = data.progress[id];
    const fraction = record ? Math.min(1, record.time / record.duration) : 0;
    return fraction > 0 ? '<span class="progress-wrap" aria-hidden="true"><span class="progress-bar" style="width:' + Math.round(100 * fraction) + '%"></span></span>' : '';
  }
  function card(item) {
    indexed.set(item.id, item);
    const metadata = [item.format, item.provider].filter(Boolean).join(' · ');
    return '<button class="card" data-action="detail" data-id="' + esc(item.id) + '" aria-label="' + esc(item.title + ' · ' + metadata) + '">' +
      art(item, false) + '<span class="card-text"><span class="card-title">' + esc(item.title) + '</span><span class="card-meta">' + esc(metadata) + '</span></span></button>';
  }
  function shelf(title, items, tab) {
    if (!items.length) return '';
    return '<section class="shelf"><div class="shelf-head"><h2>' + esc(title) + '</h2>' +
      (tab ? '<button class="text-button" data-action="tab" data-tab="' + esc(tab) + '">View all ' + esc(catalog.sectionNames[tab].toLowerCase()) + '</button>' : '') +
      '</div><div class="rail">' + items.map(card).join('') + '</div></section>';
  }
  function providerLinks(category, query) {
    const options = catalog.providers.filter(provider => !category || category === 'all' || provider.category === category || provider.category === 'all');
    return '<div class="provider-list">' + options.filter(provider => !query || provider.search).map(provider =>
      link(esc(provider.name) + '<small>' + esc(provider.caption) + '</small>', query ? provider.search + encodeURIComponent(query) : provider.href, 'provider')).join('') + '</div>';
  }
  function metaLine(item, includeGenre) {
    return '<p class="meta">' + [item.year, includeGenre && item.genre, item.format].filter(Boolean).map(label => '<span>' + esc(label) + '</span>').join('') + '</p>';
  }
  function resumable(item) {
    const record = data.progress[item.id];
    return record && record.duration > 0 && record.time > 5 && record.time / record.duration < .96;
  }
  function playButton(item) {
    return action('<span class="play-icon" aria-hidden="true"></span>' + (resumable(item) ? 'Resume' : 'Watch now'), 'play', ' primary', item);
  }
  function renderHome() {
    const hero = catalog.titles[0];
    const watching = Object.values(data.progress).filter(record => record && record.item && resumable(record.item))
      .sort((a, b) => b.updated - a.updated).map(record => record.item);
    return '<section class="hero"><div class="hero-image"></div><div class="hero-copy">' +
      '<p class="kicker">Featured open film</p><h1>' + esc(hero.title) + '</h1>' +
      metaLine(hero, true) + '<p class="hero-description">' + esc(hero.description) + '</p><div class="actions">' +
      playButton(hero) + action('Details', 'detail', '', hero) + '</div></div></section>' +
      '<div class="shelves">' + shelf('Continue watching', watching.slice(0, 12)) +
      shelf('Free to watch', catalog.titles.slice(1, 9)) +
      shelf('Movies', catalog.titles.filter(item => item.category === 'movies'), 'movies') +
      shelf('Anime', catalog.titles.filter(item => item.category === 'anime'), 'anime') +
      shelf('Cartoons', catalog.titles.filter(item => item.category === 'cartoons'), 'cartoons') + '</div>';
  }
  function renderCategory(tab) {
    const descriptions = {
      movies: 'Full-length films, Filipino favorites and live-action shorts.',
      anime: 'Licensed anime series and episodes.',
      cartoons: 'Animated shorts, TV episodes and family favorites.'
    };
    const items = catalog.titles.filter(item => item.category === tab);
    return '<div class="page"><h1 class="page-title">' + catalog.sectionNames[tab] + '</h1><p class="page-copy">' + descriptions[tab] + '</p>' +
      '<div class="grid">' + items.map(card).join('') + '</div><section class="section"><h2>More to browse</h2>' + providerLinks(tab) + '</section></div>';
  }
  function renderSaved() {
    return '<div class="page"><h1 class="page-title">My List</h1><p class="page-copy">Titles saved on this TV or browser.</p>' +
      (data.saved.length ? '<div class="grid">' + data.saved.map(card).join('') + '</div>' :
        '<p class="empty">Open a title and choose Add to My List.</p>' + action('Browse titles', 'home')) + '</div>';
  }
  function keyboardKeys() {
    return 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('').map(key => '<button type="button" data-action="key" data-key="' + key + '">' + key + '</button>').join('') +
      '<button class="wide" type="button" data-action="key" data-key="space">Space</button>' +
      '<button class="wide" type="button" data-action="key" data-key="delete">Delete</button>';
  }
  function renderSearch() {
    return '<div class="page"><h1 class="page-title">Search</h1><p class="page-copy">Find a title, series or genre across the catalog and open video libraries.</p>' +
      '<form id="search-form" class="search-box" role="search"><input id="search-input" type="search" maxlength="120" aria-label="Search titles" placeholder="Try SPY × FAMILY or Filipino drama" value="' + esc(state.query) + '" autocomplete="off">' +
      '<button id="keyboard-toggle" class="action" type="button" data-action="keyboard" aria-controls="keyboard" aria-pressed="' + state.keyboard + '">TV keyboard</button>' +
      '<button type="submit" class="action primary">Search</button></form>' +
      '<div id="keyboard" class="keyboard"' + (state.keyboard ? '' : ' hidden') + '>' + keyboardKeys() + '</div>' +
      '<div id="results"></div></div>';
  }
  function render() {
    const tabs = navbar.querySelectorAll('.tabs button, .tools button');
    Array.from(tabs).forEach(button => {
      if (button.dataset.tab === state.tab) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    if (state.tab === 'home') browse.innerHTML = renderHome();
    else if (state.tab === 'saved') browse.innerHTML = renderSaved();
    else if (state.tab === 'search') {
      browse.innerHTML = renderSearch();
      renderResults();
    } else browse.innerHTML = renderCategory(state.tab);
    wireImages(browse);
  }

  function mergeResults(items) {
    const results = new Map();
    items.forEach(item => {
      const key = catalog.norm(item.title);
      if (!results.has(key)) results.set(key, item);
    });
    return Array.from(results.values());
  }
  function renderResults() {
    const panel = document.getElementById('results');
    if (!panel) return;
    const selected = document.activeElement;
    const focusKey = panel.contains(selected) ? actionKey(selected) : '';
    const category = state.filter;
    const results = state.results.filter(item => category === 'all' || item.category === category);
    const query = state.query.trim();
    const filters = Object.assign({all: 'All'}, catalog.sectionNames);
    const count = results.length;
    panel.innerHTML = '<div class="filters" aria-label="Search categories">' + Object.entries(filters).map(entry =>
      '<button data-action="filter" data-filter="' + esc(entry[0]) + '" aria-pressed="' + (category === entry[0]) + '">' + esc(entry[1]) + '</button>').join('') + '</div>' +
      '<p class="status" role="status">' + esc(state.searchStatus || (query ? '' : 'Browse the catalog or enter a title.')) + '</p>' +
      (count ? '<div class="grid">' + results.map(card).join('') + '</div>' : (query && !state.searchBusy ? '<p class="empty">No free video matched this search.</p>' : '')) +
      (query && !state.searchBusy ? '<section class="section"><h2>Search providers</h2>' + providerLinks(category, query) + '</section>' : '');
    wireImages(panel);
    if (focusKey) {
      const target = Array.from(panel.querySelectorAll('[data-action]')).find(button => actionKey(button) === focusKey);
      if (target) focus(target, false);
    }
  }
  function scheduleSearch(value, now) {
    state.query = value.slice(0, 120);
    clearTimeout(state.searchTimer);
    if (state.searchJob) state.searchJob.cancel();
    const query = state.query.trim();
    const local = query ? catalog.titles.filter(item => catalog.match(item, query)).sort((a, b) => catalog.match(b, query) - catalog.match(a, query)) : catalog.titles;
    const cacheKey = catalog.norm(query);
    const cached = state.searchCache.get(cacheKey);
    state.results = cached ? mergeResults(local.concat(cached)) : local;
    state.searchBusy = query.length >= 2 && !cached;
    state.searchStatus = state.searchBusy ? 'Checking Internet Archive and Wikimedia Commons…' :
      query.length === 1 ? 'Enter at least two characters to search open libraries.' : cached ? 'Results from the catalog and open libraries.' : '';
    renderResults();
    if (state.searchBusy) state.searchTimer = setTimeout(() => searchOnline(query, cacheKey), now ? 0 : 380);
  }

  function searchOnline(query, cacheKey) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let cancelled = false;
    let timer;
    const job = {cancel: () => {
      cancelled = true;
      clearTimeout(timer);
      if (controller) controller.abort();
    }};
    state.searchJob = job;

    const signal = controller && controller.signal || undefined;
    const requests = [catalog.searchArchive(query, signal), catalog.searchCommons(query, signal)];
    const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(null), 6500); });
    const settled = requests.map(request => Promise.race([request.catch(() => null), timeout]));
    Promise.all(settled).then(sources => {
      clearTimeout(timer);
      if (controller) controller.abort();
      if (cancelled || state.searchJob !== job) return;
      state.searchJob = null;
      state.searchBusy = false;
      const failures = sources.filter(source => source === null).length;
      const remote = sources.reduce((items, source) => items.concat(source || []), [])
        .sort((a, b) => catalog.match(b, query) - catalog.match(a, query));
      if (failures === 0) {
        if (state.searchCache.size >= 32) state.searchCache.delete(state.searchCache.keys().next().value);
        state.searchCache.set(cacheKey, remote);
      }
      state.results = mergeResults(state.results.concat(remote));
      state.searchStatus = failures === 0 ? 'Results from the catalog and open libraries.' :
        failures === 1 ? 'One open library is unavailable. Results from other sources are shown.' :
        'Open libraries are unavailable. Showing the built-in catalog.';
      renderResults();
    });
  }

  function wireImages(root) {
    Array.from(root.querySelectorAll('.card-art img, .detail-art img')).forEach(image => {
      const show = () => image.parentElement && image.parentElement.classList.add('has-image');
      if (image.complete && image.naturalWidth > 0) show();
      else image.addEventListener('load', show, {once: true});
      image.addEventListener('error', () => image.remove(), {once: true});
    });
  }
  function scrollTop() { window.scrollTo(0, 0); }
  function go(tab, fromHistory) {
    if (savedTabs.indexOf(tab) === -1) tab = 'home';
    if (state.tab !== tab) {
      if (!fromHistory) {
        const address = new URL(location.href);
        address.hash = tab === 'home' ? '' : tab;
        history.pushState({zukiboxTab: tab, hasPrevious: true}, '', address);
      }
      state.tab = tab;
      render();
    }
    scrollTop();
    const nav = navbar.querySelector('.tabs [data-tab="' + tab + '"], .tools [data-tab="' + tab + '"]');
    if (nav) focus(nav, false);
    if (tab === 'search' && state.results.length === 0 && !state.query) scheduleSearch('', true);
  }
  function openModal(kind, item, fromHistory) {
    if (!fromHistory) history.pushState({zukiboxTab: state.tab, modal: kind, itemId: item && item.id}, '', location.href);
    if (!state.modal) {
      const active = document.activeElement;
      state.returnFocus = {element: active, key: actionKey(active), top: active ? active.getBoundingClientRect().top : 0};
      navbar.setAttribute('inert', '');
      browse.setAttribute('inert', '');
      footer.setAttribute('inert', '');
      document.body.style.overflow = 'hidden';
    }
    if (state.player) {
      cleanupPlayer();
      state.refreshOnClose = true;
    }
    state.modal = kind;
    overlay.hidden = false;
    overlay.scrollTop = 0;
    if (kind === 'detail') showDetail(item);
    else if (kind === 'player') showPlayer(item);
    else showHelp();
  }
  function closeModal(fromHistory) {
    if (!state.modal) return;
    if (!fromHistory && history.state && history.state.modal) {
      history.back();
      return;
    }
    const refresh = state.refreshOnClose || state.modal === 'player' || state.tab === 'saved';
    cleanupPlayer();
    overlay.hidden = true;
    overlay.innerHTML = '';
    state.modal = '';
    state.refreshOnClose = false;
    [navbar, browse, footer].forEach(element => element.removeAttribute('inert'));
    document.body.style.overflow = '';
    if (refresh) render();
    const anchor = state.returnFocus;
    let match = anchor && anchor.element && anchor.element.isConnected ? anchor.element : null;
    if (!match && anchor && anchor.key) {
      match = Array.from(document.querySelectorAll(navQuery)).filter(element => actionKey(element) === anchor.key)
        .sort((a, b) => Math.abs(a.getBoundingClientRect().top - anchor.top) - Math.abs(b.getBoundingClientRect().top - anchor.top))[0];
    }
    focus(match || navbar.querySelector('[aria-current]'));
    state.returnFocus = null;
  }
  function actionKey(element) {
    if (!element || !element.dataset.action) return '';
    return [element.dataset.action, element.dataset.id, element.dataset.tab, element.dataset.filter].join('|');
  }
  function closeButton() {
    return '<button class="action close" data-action="close" aria-label="Close">Close</button>';
  }
  function showDetail(item) {
    const saved = data.saved.some(existing => existing.id === item.id);
    overlay.innerHTML = '<section class="dialog detail" role="dialog" aria-modal="true" aria-labelledby="dialog-title">' +
      art(item, true) + '<div class="detail-copy"><div class="dialog-head">' +
      '<div><p class="kicker">' + esc(catalog.sectionNames[item.category]) + '</p><h2 id="dialog-title">' + esc(item.title) + '</h2></div>' + closeButton() + '</div>' +
      metaLine(item, true) + (item.description ? '<p>' + esc(item.description) + '</p>' : '') +
      '<p class="source-label">Source · ' + esc(item.provider) +
      (item.credit ? ' · ' + (https(item.license) ? link(esc(item.credit), item.license, 'license') : esc(item.credit)) : '') + '</p>' +
      '<div class="actions">' + playButton(item) + action(saved ? 'Remove from My List' : 'Add to My List', 'save', '', item) +
      link('Open source', item.url, 'action') + '</div></div></section>';
    wireImages(overlay);
    focus(overlay.querySelector('[data-action="play"]'), false);
  }
  function showHelp() {
    overlay.innerHTML = '<section class="dialog help" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><div class="dialog-head">' +
      '<h2 id="dialog-title">Remote &amp; sources</h2>' + closeButton() + '</div><dl><dt>Directional pad</dt><dd>Move between tabs, titles and player controls.</dd>' +
      '<dt>OK</dt><dd>Open the highlighted title or select a control.</dd><dt>Back</dt><dd>Return to the previous screen.</dd>' +
      '<dt>TV keyboard</dt><dd>Use the directional pad to type a search.</dd></dl>' +
      '<p>Free titles come from official uploads and open video libraries. Provider availability varies by region. If an embedded upload is blocked, Open source takes you to the provider.</p>' +
      providerLinks() + '</section>';
    focus(overlay.querySelector('[data-action="close"]'), false);
  }

  function showPlayer(item) {
    cleanupPlayer();
    overlay.innerHTML = '<section class="dialog player-shell" role="dialog" aria-modal="true" aria-labelledby="dialog-title">' +
      '<div class="dialog-head"><div><p class="kicker">' + esc(item.provider) + '</p><h2 id="dialog-title">' + esc(item.title) + '</h2></div>' +
      closeButton() + '</div><div id="player-frame" class="player-frame"></div>' +
      '<div class="actions player-tools">' + action('Play', 'toggle-play', ' primary') + action('−10 sec', 'rewind') +
      action('+10 sec', 'forward') + action('Full screen', 'fullscreen') + link('Open source', item.url, 'action') +
      '</div><p id="player-message" class="player-message" role="status">Loading video…</p></section>';
    const frame = document.getElementById('player-frame');
    const player = {
      item, frame, control: null, timer: null, waiting: null, triedYoutube: false, video: null,
      controller: typeof AbortController === 'function' ? new AbortController() : null
    };
    state.player = player;
    focus(overlay.querySelector('[data-action="toggle-play"]'), false);
    if (item.kind === 'archive') {
      const signal = player.controller && player.controller.signal || undefined;
      let pending = true;
      catalog.resolveArchive(item, signal).then(url => {
        if (state.player === player && pending) openVideo(player, url);
      }).catch(() => {
        if (state.player === player && pending) {
          clearTimeout(player.waiting);
          playerMessage('A compatible stream could not be loaded. Try Open source.');
        }
      });
      player.waiting = setTimeout(() => {
        if (state.player !== player) return;
        pending = false;
        if (player.controller) player.controller.abort();
        playerMessage('The archive is taking too long to respond. Try Open source.');
      }, 11000);
    } else if (item.direct) openVideo(player, item.direct);
    else openYoutube(player);
  }
  function playerMessage(message) {
    const field = document.getElementById('player-message');
    if (field) field.textContent = message;
  }
  function updatePlayButton(isPlaying) {
    const button = overlay.querySelector('[data-action="toggle-play"]');
    if (button) button.textContent = isPlaying ? 'Pause' : 'Play';
  }
  function startProgress(player) {
    clearInterval(player.timer);
    player.timer = setInterval(() => remember(player), 3000);
  }
  function remember(player) {
    if (!player || !player.control) return;
    let time;
    let duration;
    try {
      time = player.control.time();
      duration = player.control.duration();
    } catch (_) { return; }
    if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0) return;
    if (time < 3 && !data.progress[player.item.id]) return;
    data.progress[player.item.id] = {time, duration, item: player.item, updated: Date.now()};
    const records = Object.values(data.progress).sort((a, b) => b.updated - a.updated);
    records.slice(100).forEach(record => { delete data.progress[record.item.id]; });
    persist();
  }
  function resumePoint(item) { return resumable(item) ? data.progress[item.id].time : 0; }

  function openVideo(player, url) {
    clearTimeout(player.waiting);
    const src = https(url);
    if (!src) { playerMessage('This source has no playable video.'); return; }
    const video = document.createElement('video');
    video.setAttribute('playsinline', '');
    video.setAttribute('tabindex', '-1');
    video.preload = 'metadata';
    video.src = src;
    player.video = video;
    player.frame.appendChild(video);
    player.control = {
      toggle: () => video.paused ? video.play().catch(() => playerMessage('Press Play to start the video.')) : video.pause(),
      play: () => video.play().catch(() => playerMessage('Press Play to start the video.')),
      pause: () => video.pause(),
      time: () => video.currentTime, duration: () => video.duration,
      seek: seconds => { if (Number.isFinite(seconds) && Number.isFinite(video.duration)) video.currentTime = Math.max(0, Math.min(video.duration, seconds)); }
    };
    video.addEventListener('loadedmetadata', () => {
      if (state.player !== player) return;
      clearTimeout(player.waiting);
      player.control.seek(resumePoint(player.item));
      updatePlayButton(false);
      playerMessage('');
      video.play().catch(() => {
        if (state.player === player && video.paused) playerMessage('Press Play to start the video.');
      });
    });
    video.addEventListener('playing', () => { updatePlayButton(true); playerMessage(''); });
    video.addEventListener('pause', () => { updatePlayButton(false); remember(player); });
    video.addEventListener('ended', () => { updatePlayButton(false); remember(player); });
    const failed = () => {
      if (state.player !== player || player.video !== video) return;
      clearTimeout(player.waiting);
      player.video = null;
      player.control = null;
      video.remove();
      if (player.item.videoId && !player.triedYoutube) openYoutube(player);
      else {
        updatePlayButton(false);
        playerMessage('This stream could not play on this device. Try Open source.');
      }
    };
    video.addEventListener('error', failed);
    player.waiting = setTimeout(failed, 11000);
    startProgress(player);
  }

  function loadYoutube() {
    if (window.YT && typeof window.YT.Player === 'function') return Promise.resolve(window.YT);
    if (!youtubeApi) {
      youtubeApi = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        const timer = setTimeout(() => {
          script.remove();
          reject(new Error('YouTube player unavailable'));
        }, 8500);
        window.onYouTubeIframeAPIReady = () => {
          clearTimeout(timer);
          resolve(window.YT);
        };
        script.src = 'https://www.youtube.com/iframe_api';
        script.onerror = () => {
          clearTimeout(timer);
          script.remove();
          reject(new Error('YouTube player unavailable'));
        };
        document.head.appendChild(script);
      }).catch(error => {
        youtubeApi = null;
        throw error;
      });
    }
    return youtubeApi;
  }

  function openYoutube(player) {
    if (!/^[\w-]{11}$/.test(player.item.videoId || '')) { playerMessage('No video was found on this provider.'); return; }
    player.triedYoutube = true;
    playerMessage('Loading YouTube…');
    const element = document.createElement('div');
    player.frame.appendChild(element);
    loadYoutube().then(api => {
      if (state.player !== player) return;
      let ytPlayer;
      const showFallback = () => {
        if (state.player !== player) return;
        clearTimeout(player.waiting);
        updatePlayButton(false);
        playerMessage('The embedded YouTube player is unavailable. Choose Open source to watch on YouTube.');
      };
      ytPlayer = new api.Player(element, {
        host: 'https://www.youtube.com',
        videoId: player.item.videoId,
        playerVars: {autoplay: 1, playsinline: 1, rel: 0, origin: location.origin, start: Math.floor(resumePoint(player.item))},
        events: {
          onReady: event => {
            if (state.player !== player) return;
            clearTimeout(player.waiting);
            event.target.getIframe().setAttribute('tabindex', '-1');
            event.target.getIframe().setAttribute('title', player.item.title + ' on YouTube');
            player.control = {
              toggle: () => event.target.getPlayerState() === 1 ? event.target.pauseVideo() : event.target.playVideo(),
              play: () => event.target.playVideo(), pause: () => event.target.pauseVideo(),
              time: () => event.target.getCurrentTime(), duration: () => event.target.getDuration(),
              seek: seconds => event.target.seekTo(Math.max(0, seconds), true)
            };
            startProgress(player);
            updatePlayButton(false);
            playerMessage('Press Play if the video has not started.');
          },
          onError: showFallback,
          onAutoplayBlocked: () => {
            if (state.player === player) {
              updatePlayButton(false);
              playerMessage('Press Play to start the video.');
            }
          },
          onStateChange: event => {
            if (state.player !== player) return;
            if (event.data === 1) { updatePlayButton(true); playerMessage(''); }
            if (event.data === 2 || event.data === 0) { updatePlayButton(false); remember(player); }
          }
        }
      });
      player.youtube = ytPlayer;
      player.waiting = setTimeout(showFallback, 11000);
    }).catch(() => {
      if (state.player === player) {
        updatePlayButton(false);
        playerMessage('YouTube is unavailable in this browser. Choose Open source to watch on YouTube.');
      }
    });
  }

  function cleanupPlayer() {
    const player = state.player;
    if (!player) return;
    state.player = null;
    if (overlay.classList.contains('expanded')) collapsePlayer();
    clearInterval(player.timer);
    clearTimeout(player.waiting);
    remember(player);
    if (player.controller) player.controller.abort();
    if (player.video) {
      player.video.pause();
      player.video.removeAttribute('src');
      player.video.load();
    }
    if (player.youtube) player.youtube.destroy();
  }

  function focus(element, scroll) {
    if (!element) return;
    try { element.focus({preventScroll: true}); } catch (_) { element.focus(); }
    if (scroll === false) return;
    try { element.scrollIntoView({block: 'nearest', inline: 'nearest'}); } catch (_) { element.scrollIntoView(); }
    if (!state.modal && !navbar.contains(element)) {
      const box = element.getBoundingClientRect();
      const top = navbar.getBoundingClientRect().bottom + 10;
      if (box.top < top) window.scrollBy(0, box.top - top);
    }
  }

  function candidates() {
    const root = state.modal ? overlay : document;
    return Array.from(root.querySelectorAll(navQuery)).filter(element => !element.closest('[hidden]') &&
      !element.closest('[inert]') && element.getClientRects().length);
  }

  function move(direction) {
    const options = candidates();
    const active = document.activeElement;
    if (!options.includes(active)) {
      const fallback = state.modal ? options[0] : browse.querySelector('.hero .primary') || navbar.querySelector('[aria-current]');
      focus(fallback);
      return;
    }
    if (direction === 'down' && navbar.contains(active) && !state.modal) {
      const navBottom = navbar.getBoundingClientRect().bottom;
      if (active.getBoundingClientRect().bottom > navBottom - 30 || window.innerWidth > 610) {
        focus(browse.querySelector('#keyboard-toggle, .hero .primary, .card, .action'));
        return;
      }
    }
    const origin = active.getBoundingClientRect();
    const pos = rect => ({x: (rect.left + rect.right) / 2, y: (rect.top + rect.bottom) / 2});
    const from = pos(origin);
    const vertical = direction === 'up' || direction === 'down';
    const sign = direction === 'up' || direction === 'left' ? -1 : 1;
    let best = null;
    let lowest = Infinity;
    options.forEach(element => {
      if (element === active) return;
      const rect = element.getBoundingClientRect();
      const to = pos(rect);
      const distance = sign * (vertical ? to.y - from.y : to.x - from.x);
      if (distance < 8) return;
      const overlap = vertical ? Math.min(origin.right, rect.right) - Math.max(origin.left, rect.left) :
        Math.min(origin.bottom, rect.bottom) - Math.max(origin.top, rect.top);
      const lateral = Math.abs(vertical ? to.x - from.x : to.y - from.y);
      if (!vertical && overlap < Math.min(origin.height, rect.height) * .24) return;
      const rail = element.closest('.rail');
      if (vertical && rail) {
        const railRect = rail.getBoundingClientRect();
        if (rect.right < railRect.left || rect.left > railRect.right) return;
      }
      if (vertical && overlap > 0 && distance < Math.min(rect.height, origin.height) * .42) return;
      const score = distance + lateral * (overlap > 0 ? .18 : .76) + (overlap > 0 ? 0 : 22);
      if (score < lowest) { lowest = score; best = element; }
    });
    if (best) focus(best);
  }

  function toggleKeyboard() {
    state.keyboard = !state.keyboard;
    const keys = document.getElementById('keyboard');
    const toggle = document.getElementById('keyboard-toggle');
    if (!keys) return;
    keys.hidden = !state.keyboard;
    toggle.setAttribute('aria-pressed', String(state.keyboard));
    focus(state.keyboard ? keys.querySelector('button') : toggle);
  }
  function typeKey(key) {
    const input = document.getElementById('search-input');
    const next = (key === 'delete' ? input.value.slice(0, -1) : input.value + (key === 'space' ? ' ' : key)).slice(0, 120);
    input.value = next;
    scheduleSearch(next, false);
  }
  function toggleSave(item) {
    const exists = data.saved.some(existing => existing.id === item.id);
    if (exists) data.saved = data.saved.filter(existing => existing.id !== item.id);
    else data.saved.unshift(item);
    persist();
    const button = overlay.querySelector('[data-action="save"]');
    if (button) button.textContent = exists ? 'Add to My List' : 'Remove from My List';
    announcement.textContent = exists ? 'Removed from My List' : 'Added to My List';
  }
  function setExpanded(expanded) {
    overlay.classList.toggle('expanded', expanded);
    const button = overlay.querySelector('[data-action="fullscreen"]');
    if (button) button.textContent = expanded ? 'Exit full screen' : 'Full screen';
  }
  function collapsePlayer() {
    setExpanded(false);
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) {
        try { Promise.resolve(exit.call(document)).catch(() => {}); } catch (_) { /* Already closed. */ }
      }
    }
  }
  function toggleFullscreen() {
    if (overlay.classList.contains('expanded')) { collapsePlayer(); return; }
    const player = overlay.querySelector('.player-shell');
    if (!player) return;
    setExpanded(true);
    const request = player.requestFullscreen || player.webkitRequestFullscreen;
    if (request) {
      try { Promise.resolve(request.call(player)).catch(() => {}); } catch (_) { /* Keep the viewport fallback. */ }
    }
  }

  function goBack() {
    if (overlay.classList.contains('expanded')) {
      collapsePlayer();
    } else if (state.modal) {
      closeModal(false);
    } else if (state.tab !== 'home') {
      if (history.state && history.state.hasPrevious) history.back();
      else go('home');
    } else {
      return false;
    }
    return true;
  }

  const arrows = {ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', 37: 'left', 38: 'up', 39: 'right', 40: 'down'};

  window.ZukiBoxRemote = {
    back: goBack,
    key(key, repeat) {
      const active = document.activeElement;
      const input = active && active.id === 'search-input';
      if (arrows[key]) {
        if (input && (key === 'ArrowLeft' || key === 'ArrowRight')) {
          const offset = key === 'ArrowLeft' ? -1 : 1;
          const position = Math.max(0, Math.min(active.value.length, active.selectionStart + offset));
          active.setSelectionRange(position, position);
        } else move(arrows[key]);
      } else if (key === 'Enter' && !repeat) {
        if (input) scheduleSearch(active.value, true);
        else if (active && (active.tagName === 'BUTTON' || active.tagName === 'A')) active.click();
        else focus(browse.querySelector('.hero .primary') || navbar.querySelector('[aria-current]'));
      } else if (state.player && state.player.control) {
        if (key === 'MediaPlayPause' && !repeat) state.player.control.toggle();
        else if (key === 'MediaPlay') state.player.control.play();
        else if (key === 'MediaPause') state.player.control.pause();
      }
    },
    pause() {
      if (state.player && state.player.control) {
        state.player.control.pause();
        remember(state.player);
      }
    }
  };

  document.addEventListener('load', event => {
    const image = event.target;
    if (image.tagName === 'IMG' && image.parentElement && image.parentElement.matches('.card-art, .detail-art')) image.parentElement.classList.add('has-image');
  }, true);
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (!button) {
      if (event.target === overlay) closeModal(false);
      return;
    }
    const item = button.dataset.id && indexed.get(button.dataset.id);
    switch (button.dataset.action) {
      case 'tab': go(button.dataset.tab); break;
      case 'home': go('home'); break;
      case 'detail': if (item) openModal('detail', item); break;
      case 'play': if (item) openModal('player', item); break;
      case 'save': if (item) toggleSave(item); break;
      case 'close': closeModal(false); break;
      case 'help': openModal('help'); break;
      case 'keyboard': toggleKeyboard(); break;
      case 'key': typeKey(button.dataset.key); break;
      case 'filter':
        state.filter = button.dataset.filter;
        renderResults();
        focus(browse.querySelector('[data-filter="' + state.filter + '"]'), false);
        break;
      case 'toggle-play':
        if (state.player && state.player.control) state.player.control.toggle();
        break;
      case 'rewind':
      case 'forward':
        if (state.player && state.player.control) {
          const control = state.player.control;
          control.seek(control.time() + (button.dataset.action === 'forward' ? 10 : -10));
        }
        break;
      case 'fullscreen': toggleFullscreen(); break;
    }
  });
  browse.addEventListener('input', event => {
    if (event.target.id === 'search-input') scheduleSearch(event.target.value, false);
  });
  browse.addEventListener('submit', event => {
    if (event.target.id !== 'search-form') return;
    event.preventDefault();
    scheduleSearch(document.getElementById('search-input').value, true);
  });
  document.addEventListener('keydown', event => {
    const key = event.key;
    const code = event.keyCode;
    const active = document.activeElement;
    const input = active && active.tagName === 'INPUT';
    if (arrows[key] || arrows[code]) {
      if (input && (code === 37 || code === 39 || key === 'ArrowLeft' || key === 'ArrowRight')) return;
      event.preventDefault();
      move(arrows[key] || arrows[code]);
    } else if (key === 'Escape' || key === 'Backspace' && !input || key === 'BrowserBack' || key === 'GoBack' || code === 461 || code === 10009) {
      if (goBack()) event.preventDefault();
    } else if (key === 'MediaPlayPause' || code === 179) {
      if (state.player && state.player.control) { event.preventDefault(); state.player.control.toggle(); }
    } else if (key === 'Enter' || key === 'Accept' || key === 'Select' || code === 13 || code === 23) {
      if (!input && active && (active.tagName === 'BUTTON' || active.tagName === 'A')) {
        event.preventDefault();
        if (!event.repeat) active.click();
      }
    } else if (key === 'Tab' && state.modal) {
      const options = candidates();
      const next = options.indexOf(active) + (event.shiftKey ? -1 : 1);
      event.preventDefault();
      focus(options[(next + options.length) % options.length]);
    }
  });
  ['fullscreenchange', 'webkitfullscreenchange'].forEach(event => {
    document.addEventListener(event, () => setExpanded(Boolean(document.fullscreenElement || document.webkitFullscreenElement)));
  });
  window.addEventListener('popstate', event => {
    const route = event.state || {};
    if (route.modal) {
      const item = indexed.get(route.itemId);
      if (item || route.modal === 'help') openModal(route.modal, item, true);
      return;
    }
    if (state.modal) closeModal(true);
    if (route.zukiboxTab !== state.tab) go(route.zukiboxTab, true);
  });
  window.addEventListener('pagehide', () => remember(state.player));

  data.saved.forEach(item => indexed.set(item.id, item));
  const requestedTab = location.hash.slice(1);
  if (savedTabs.includes(requestedTab)) state.tab = requestedTab;
  history.replaceState({zukiboxTab: state.tab}, '', location.href);
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  render();
  if (state.tab === 'search') scheduleSearch('', true);
  const androidApp = location.hostname === 'appassets.androidplatform.net';
  if (androidApp || matchMedia('(min-width: 800px)').matches) {
    focus(browse.querySelector('.hero .primary') || navbar.querySelector('[aria-current]'), false);
  }
  if (!androidApp && 'serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
