(function () {
  'use strict';

  const catalog = window.ZukiBoxCatalog;
  const addons = window.ZukiBoxAddons;
  const playback = window.ZukiBoxPlayback;
  const vidsrc = window.ZukiBoxVidSrc;
  const embeds = window.ZukiBoxEmbedSources;
  const gogoanime = window.ZukiBoxGogoanime;
  const tv = window.ZukiBoxTV;
  const liveTracks = window.ZukiBoxLiveTracks;
  const subtitles = window.ZukiBoxSubtitles;
  const sources = window.ZukiBoxSources;
  const playerControls = window.ZukiBoxPlayerControls;
  const androidClient = location.hostname === 'appassets.androidplatform.net';
  const tvClient = androidClient && new URLSearchParams(location.search).get('deviceTV') === '1';
  if (androidClient) vidsrc.warmup();
  const browse = document.getElementById('browse');
  const overlay = document.getElementById('overlay');
  const navbar = document.querySelector('.topbar');
  const tabButtons = Array.from(navbar.querySelectorAll('button[data-tab]'));
  const footer = document.getElementById('footer');
  const announcement = document.getElementById('announcement');
  const storageKey = 'zukibox-tv-v1';
  const savedTabs = ['home', 'movies', 'anime', 'cartoons', 'series', 'shows', 'search', 'saved', 'addons'];
  const indexed = new Map(catalog.titles.map(item => [item.id, item]));
  const colors = [['#31646d','#15282d'],['#78594a','#392324'],['#58577c','#20213a'],['#31683c','#182b23']];
  const navQuery = 'button:not(:disabled), a[href], input:not(:disabled), [tabindex="0"]';
  const pageSize = 24;
  const gogoRetryDelays = [1500, 5000, 12000];
  const genres = ['Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family', 'Fantasy',
    'History', 'Horror', 'Mystery', 'Romance', 'Science Fiction', 'Sport', 'Thriller', 'War', 'Western'];
  const browseViews = Object.fromEntries(['movies', 'anime', 'cartoons', 'series'].map(tab =>
    [tab, {tab, query: '', genre: '', sort: 'trending', page: 0, items: [], ranks: new Map(), cursor: {}, more: true}]));
  const data = load();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const featured = {
    id: '', rankings: [], indexed: [], titles: [], timer: null, paused: reducedMotion.matches, promoted: false
  };
  const state = {
    tab: 'home', query: '', filter: 'all', results: [], keyboard: false, searchStatus: '', searchBusy: false,
    searchJob: null, searchTimer: null, player: null, returnFocus: null, modal: '', refreshOnClose: false,
    searchCache: new Map(), library: {}, automatic: {}, addonCatalog: [], addonGeneration: 0, addonInput: '',
    builtInSources: [],
    keyboardUppercase: false, installing: false, addonStatus: '',
    tvMode: 'live', tvChannels: {}, tvLoading: false, tvPage: 0, tvNotice: '',
    searchGenre: '', searchPage: 0
  };
  const builtInAddons = addons.loadBuiltIns().then(loaded => {
    state.builtInSources = loaded.sources;
    return loaded.metadata;
  });
  let supplementalSubtitles = [];
  const supplementalAddons = addons.loadSupplemental().then(loaded => {
    supplementalSubtitles = loaded.subtitles;
    return loaded;
  });
  let youtubeApi;
  let hlsApi;
  let nativeRequest;
  let nativeMetadata;
  let lastFocus;
  let keyboardReturn;
  let resultFocus;
  let providerSelection;
  let gogoPreview;
  let playbackPort;

  function reportPlaybackView() {
    if (playbackPort) playbackPort.postMessage(state.modal === 'player' ? 'watching' : 'browsing');
  }

  if (androidClient) {
    window.addEventListener('message', event => {
      if (event.source !== null || event.data !== 'zukibox-playback' || event.ports.length !== 1) return;
      if (playbackPort) playbackPort.close();
      playbackPort = event.ports[0];
      reportPlaybackView();
    });
  }

  function load() {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || '{}');
      return {
        saved: Array.isArray(stored.saved) ? stored.saved.filter(item => item && item.id && item.title) : [],
        progress: stored.progress && typeof stored.progress === 'object' ? stored.progress : {},
        addons: Array.isArray(stored.addons) ? stored.addons.filter(addon => addon && addon.url && Array.isArray(addon.resources)).slice(0, 8) : [],
        country: /^(?:[A-Z]{2}|device|world)$/.test(stored.country || '') ? stored.country : 'device',
        tvEnglishOnly: stored.tvEnglishOnly === true,
        englishCaptions: stored.englishCaptions !== false
      };
    } catch (_) {
      return {saved: [], progress: {}, addons: [], country: 'device', tvEnglishOnly: false, englishCaptions: true};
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
  function card(item, cardAction = 'detail') {
    indexed.set(item.id, item);
    const clock = cardAction === 'play' && resumable(item) ? playerControls.time(resumePoint(item)) + ' watched' : '';
    const tracks = trackSummary(item).join(' · ');
    const metadata = [item.year, item.format, clock, item.provider].filter(Boolean).join(' · ');
    const series = cardAction === 'play' && providerSeries(item);
    return '<button class="card" data-action="' + cardAction + '" data-id="' + esc(item.id) + '"' +
      (series ? ' data-resume-series="' + esc(series) + '"' : '') + ' aria-label="' +
      esc([(cardAction === 'play' ? 'Continue ' : '') + item.title, metadata, tracks].filter(Boolean).join(' · ')) + '">' +
      art(item, false) + '<span class="card-text"><span class="card-title">' + esc(item.title) + '</span><span class="card-meta">' + esc(metadata) + '</span>' +
      (tracks ? '<span class="card-meta">' + esc(tracks) + '</span>' : '') + '</span></button>';
  }

  function trackSummary(item) {
    if (item.kind === 'live') return [tv.audioLabel(item)];
    const streams = item.streams || [];
    const languages = [...new Set(streams.flatMap(stream => stream.audioLanguages || []).map(tv.languageName).filter(Boolean))];
    const audio = item.gogoAudio ? (item.gogoAudio === 'dub' ? 'Dubbed audio' : 'Original audio') : languages.slice(0, 3).join(' / ');
    const captions = streams.flatMap(stream => stream.subtitles || []).filter(track => https(track.url));
    const captionsLabel = captions.some(track => tv.english(track.lang || track.label)) ? 'English subtitles' :
      captions.length ? 'Subtitles available' : '';
    return [audio, captionsLabel].filter(Boolean);
  }
  function shelf(title, items, tab, cardAction) {
    if (!items.length) return '';
    return '<section class="shelf"><div class="shelf-head"><h2>' + esc(title) + '</h2>' +
      (tab ? '<button class="text-button" data-action="tab" data-tab="' + esc(tab) + '">View all ' +
        esc(tab === 'series' ? 'series' : catalog.sectionNames[tab].toLowerCase()) + '</button>' : '') +
      '</div><div class="rail">' + items.map(item => card(item, cardAction)).join('') + '</div></section>';
  }
  function providerLinks(category) {
    const options = catalog.providers.filter(provider => !category || provider.category === category || provider.category === 'all');
    return '<div class="provider-list">' + options.map(provider =>
      link(esc(provider.name) + '<small>' + esc(provider.caption) + '</small>', provider.href, 'provider')).join('') + '</div>';
  }
  function metaLine(item, includeGenre) {
    return '<p class="meta">' + [item.year, includeGenre && item.genre, item.format].filter(Boolean).map(label => '<span>' + esc(label) + '</span>').join('') + '</p>';
  }
  function resumable(item) {
    const record = data.progress[item.id];
    return record && !record.completed && record.duration > 0 && record.time > 5 &&
      (item.gogoanime || embeds.source(item) ? record.time < record.duration : record.time / record.duration < .96);
  }
  function playButton(item) {
    const playIcon = '<span class="play-icon" aria-hidden="true"></span>';
    if (item.kind === 'collection' || (!item.episodeInfo && (item.gogoanime || embeds.source(item)?.type === 'tv'))) {
      return action('Episodes', 'episodes', ' primary', item);
    }
    return action(playIcon + (item.kind === 'live' ? 'Watch live' : resumable(item) ? (item.gogoanime ? 'Continue episode' : 'Resume') : 'Watch now'),
      'play', ' primary', item);
  }
  function installedAddon(item) {
    return item.addon && enabledAddons().find(addon => addon.url === item.addon.url);
  }
  function primaryAddons() {
    return state.builtInSources.concat(data.addons.filter(addon => addons.offers(addon, 'stream') &&
      !state.builtInSources.some(source => source.url === addon.url)));
  }
  function enabledAddons() {
    const primary = primaryAddons();
    return primary.some(addon => addon.url === addons.hdhub.url) ? primary : primary.concat(addons.hdhub);
  }
  function metadataAddons(metadata) {
    return metadata.concat(data.addons.filter(addon => addon.metadataOnly && !metadata.some(source => source.url === addon.url)));
  }
  function subtitleAddons(item) {
    const first = installedAddon(item);
    const seen = new Set();
    return [first, ...supplementalSubtitles, ...data.addons].filter(addon => {
      if (!addons.offers(addon, 'subtitles') || seen.has(addon.url)) return false;
      seen.add(addon.url);
      return true;
    });
  }
  function findSupplemental(query, signal, publish) {
    const topic = catalog.searchTopic(query);
    const reference = topic ? builtInAddons.then(metadataAddons) : Promise.resolve([]);
    const hdHub = query && !primaryAddons().some(addon => addon.url === addons.hdhub.url) ?
      reference.then(metadata => addons.find([addons.hdhub], query, signal, metadata, publish)) : [];
    const catalogs = supplementalAddons.then(loaded => {
      if (signal && signal.aborted || !loaded.metadata.length) return [];
      return androidClient ?
        addons.findIndexed(query, signal, Promise.resolve(loaded.metadata), publish) :
        addons.find(primaryAddons(), query, signal, loaded.metadata, publish);
    });
    return Promise.all([hdHub, catalogs]).then(pages => pages.flat());
  }
  function categoryItems(tab) {
    return combinedCatalog().filter(item => item.category === tab && item.kind !== 'live');
  }
  function combinedCatalog(extra = []) {
    const automatic = Object.values(state.automatic).reduce((all, items) => all.concat(items), []);
    const all = state.addonCatalog.concat(automatic, catalog.titles, state.library.movies || [], state.library.cartoons || [], extra);
    return mergeResults(all.filter(item => item.kind !== 'external'));
  }
  function catalogShelves() {
    const anime = state.automatic.gogoanime || categoryItems('anime');
    return shelf('Free movies', categoryItems('movies').slice(0, 18), 'movies') +
      shelf('Free anime', anime.slice(0, 18), 'anime') +
      shelf('Free cartoons', categoryItems('cartoons').slice(0, 18), 'cartoons') +
      shelf('Free TV series', categoryItems('shows').slice(0, 18), 'series');
  }

  function featuredTitles() {
    const selected = [];
    const seen = new Set();
    function add(item, entry) {
      if (!item || seen.has(item.id) || selected.length >= 7) return;
      seen.add(item.id);
      selected.push(entry ? {...item, background: entry.background || item.background, featuredPopular: true} : item);
    }
    if (featured.rankings.length) {
      const available = combinedCatalog(featured.indexed);
      const byImdb = new Map(available.map(item => [playback.externalImdb(item), item]));
      const byTitle = new Map(available.map(item => [catalog.norm(item.title) + '/' + item.year, item]));
      featured.rankings.forEach(entry => {
        const match = byImdb.get(entry.key) || (entry.year && byTitle.get(catalog.norm(entry.title) + '/' + entry.year));
        add(match, entry);
      });
    }
    ['yt-eRsGyueVLvQ', 'yt-OHOpb2fS-cM', 'yt-1EBKSwYWVSw', 'yt-Ib2Fm4CxY7U', 'yt-UQ7ZE-mGu6c', 'yt-aqz-KE-bpKQ']
      .map(id => catalog.titles.find(item => item.id === id)).forEach(item => add(item));
    return selected;
  }

  function loadFeatured() {
    addons.limited(async signal => {
      featured.rankings = await addons.popular(signal);
      updateFeatured();
      if (androidClient && featured.rankings.length) {
        featured.indexed = addons.embedChoices(featured.rankings, signal);
        updateFeatured();
        const players = await addons.indexedPlayers(featured.rankings, signal);
        if (!signal || !signal.aborted) {
          featured.indexed = players;
          updateFeatured();
        }
      }
    }, 10000).catch(() => {});
  }

  function scheduleFeatured() {
    clearTimeout(featured.timer);
    const hero = document.getElementById('featured');
    if (!hero || featured.paused || document.hidden || state.modal || hero.contains(document.activeElement) ||
        featured.titles.length < 2) return;
    featured.timer = setTimeout(() => updateFeatured(1), 8500);
  }

  function updateFeatured(direction) {
    const hero = document.getElementById('featured');
    if (!hero) return;
    if (!direction || !featured.titles.length) featured.titles = featuredTitles();
    let current = featured.titles.findIndex(item => item.id === featured.id);
    if (!direction && (state.modal || hero.contains(document.activeElement)) && hero.dataset.title) return;
    if (!direction && !featured.promoted && featured.titles[0] && featured.titles[0].featuredPopular) {
      featured.promoted = true;
      current = 0;
    }
    const length = featured.titles.length;
    const index = current < 0 ? (direction === -1 ? length - 1 : 0) : (current + (direction || 0) + length) % length;
    const item = featured.titles[index];
    if (!item) return;
    const initial = !hero.dataset.title;
    const key = item.id + '/' + Boolean(item.featuredPopular);
    if (hero.dataset.title !== key) {
      featured.id = item.id;
      hero.dataset.title = key;
      indexed.set(item.id, item);
      const copy = hero.querySelector('.hero-content');
      const category = item.category === 'shows' ? 'series' : item.category === 'movies' ? 'movie' : item.category;
      copy.innerHTML = '<p class="kicker">' + (item.featuredPopular ? 'Popular now' : 'Featured') + ' · ' + esc(category) +
        '</p><h1 id="featured-title">' + esc(item.title) + '</h1>' + metaLine(item, true) +
        (item.description ? '<p class="hero-description">' + esc(item.description) + '</p>' : '') +
        '<div class="actions">' + playButton(item) + action('Details', 'detail', '', item) + '</div>';
      if (!initial && !reducedMotion.matches && typeof copy.animate === 'function') {
        copy.getAnimations && copy.getAnimations().forEach(animation => animation.cancel());
        copy.animate([{opacity: .35, transform: 'translateY(5px)'}, {opacity: 1, transform: 'translateY(0)'}],
          {duration: 330, easing: 'ease-out'});
      }
      crossfade(hero, item, key);
    }
    const toggle = hero.querySelector('[data-action="featured-pause"]');
    toggle.textContent = featured.paused ? '▶' : 'Ⅱ';
    toggle.setAttribute('aria-label', featured.paused ? 'Start featured rotation' : 'Pause featured rotation');
    if (direction && hero.contains(document.activeElement)) announcement.textContent = item.title;
    scheduleFeatured();
  }

  function crossfade(hero, item, key) {
    const images = Array.from(hero.querySelectorAll('.hero-image img'));
    const active = images.find(image => image.classList.contains('art-active'));
    const next = images.find(image => image !== active);
    const artwork = item.id === 'yt-eRsGyueVLvQ' ? [window.ZukiBoxBundle?.scene || 'assets/scene.webp'] :
      [...new Set([https(item.background), https(item.image)].filter(Boolean))];
    function load(index) {
      if (hero.dataset.title !== key || !hero.isConnected) return;
      const url = artwork[index];
      if (!url) {
        if (active) active.classList.remove('art-active');
        return;
      }
      const reveal = () => {
        if (hero.dataset.title !== key || !hero.isConnected) return;
        next.classList.add('art-active');
        if (active) active.classList.remove('art-active');
      };
      if (next.src === new URL(url, location.href).href && next.complete && next.naturalWidth) {
        reveal();
        return;
      }
      next.onload = reveal;
      next.onerror = () => load(index + 1);
      next.src = url;
    }
    load(0);
  }

  function renderHome() {
    return '<section class="hero" id="featured" aria-label="Featured titles"><div class="hero-image" aria-hidden="true">' +
      '<img alt="" decoding="async"><img alt="" decoding="async"></div><div class="hero-copy"><div class="hero-content"></div>' +
      '<div class="featured-controls" role="group" aria-label="Featured titles controls">' +
      '<button data-action="featured-prev" aria-label="Previous featured title">‹</button>' +
      '<button data-action="featured-next" aria-label="Next featured title">›</button>' +
      '<button data-action="featured-pause"></button></div></div></section>' +
      '<div class="shelves">' + shelf('Continue watching', continueWatching(), null, 'play') +
      shelf('Open movie library', catalog.titles.filter(item => item.kind === 'archive' || item.kind === 'file').slice(0, 12)) +
      '<div id="home-catalog" class="shelves">' + catalogShelves() + '</div></div>';
  }
  function renderCategory(tab, anchor) {
    const view = browseViews[tab];
    const name = tab === 'series' ? 'TV Series' : catalog.sectionNames[tab];
    return '<div class="page"><h1 class="page-title">' + name + '</h1>' +
      searchFields(view.query, 'Search ' + name.toLowerCase(), view.genre) +
      '<div class="filters catalog-sort" role="group" aria-label="Sort titles"><span>Sort</span>' +
      [['trending', 'Trending'], ['newest', 'Newest'], ['title', 'A–Z']].map(([key, label]) =>
        filterButton('catalog-sort', 'sort', key, label, view.sort)).join('') + '</div>' +
      '<div id="category-catalog">' + categoryGrid(view, anchor) + '</div></div>';
  }

  function filterButton(actionName, field, key, label, selected) {
    return '<button data-action="' + actionName + '" data-' + field + '="' + esc(key) + '" aria-pressed="' +
      (key === selected) + '">' + esc(label) + '</button>';
  }

  function resultPages(items, page, actionName, more, busy) {
    const start = page * pageSize;
    const canAdvance = start + pageSize < items.length || more;
    const pager = position => '<nav class="pager" aria-label="' + (position === 'top' ? 'Go to page' : 'More pages') + '">' +
      '<button class="action" data-action="' + actionName + '" data-step="-1" data-position="' + position +
      '"' + (page ? '' : ' disabled') + '>‹ Previous</button><span>Page ' + (page + 1) + '</span>' +
      '<button class="action" data-action="' + actionName + '" data-step="1" data-position="' + position +
      '"' + (canAdvance && !busy ? '' : ' disabled') + '>Next ›</button></nav>';
    const used = Boolean(page || canAdvance);
    const cards = items.slice(start, start + pageSize);
    return (used ? pager('top') : '') + (cards.length ? '<div class="grid">' + cards.map(item => card(item)).join('') + '</div>' : '') +
      (used && cards.length > 6 ? pager('bottom') : '');
  }

  function titleKey(item) {
    return catalog.norm(item.title) + '/' + (item.year || '');
  }

  function browseGogoanime(view) {
    if (!androidClient || view.tab !== 'anime') return false;
    const query = view.query.trim();
    const topic = catalog.searchTopic(query);
    if (!topic) return gogoanime.canBrowse(view.genre, query);
    return !topic.origin && !topic.service && (!topic.category || topic.category === 'anime') &&
      gogoanime.canBrowse(view.genre || topic.genre, '');
  }

  function browseItems(view) {
    const category = view.tab === 'series' ? 'shows' : view.tab;
    const gogo = browseGogoanime(view) && view.items.length > 0;
    const query = view.query.trim();
    const topic = catalog.searchTopic(query);
    const items = (gogo ? view.items : combinedCatalog(view.items)).filter(item => item.category === category && item.kind !== 'live' &&
      catalog.hasGenre(item, view.genre) && (!query || (topic ? catalog.matchesTopic(item, topic) : catalog.match(item, query))));
    const rank = item => view.ranks.get(item.id) ?? view.ranks.get(playback.externalImdb(item)) ??
      view.ranks.get(titleKey(item)) ?? Number.MAX_SAFE_INTEGER;
    const newest = (a, b) => (Number(b.year) || 0) - (Number(a.year) || 0);
    if (query && !topic) return items.sort((a, b) => catalog.match(b, query) - catalog.match(a, query) || rank(a) - rank(b));
    if (view.sort === 'title') return items.sort((a, b) => a.title.localeCompare(b.title));
    if (view.sort === 'newest' && !gogo) return items.sort(newest);
    return items.sort((a, b) => rank(a) - rank(b) || (b.votes || 0) - (a.votes || 0) || newest(a, b));
  }

  function resultPage(items, page, anchor) {
    if (anchor?.item) {
      let index = items.findIndex(item => item.id === anchor.item.id);
      if (index < 0) index = items.findIndex(item => sameListing(item, anchor.item));
      if (index >= 0) return Math.floor(index / pageSize);
    }
    return Math.min(page, Math.max(0, Math.ceil(items.length / pageSize) - 1));
  }

  function categoryGrid(view, anchor) {
    const items = browseItems(view);
    view.page = resultPage(items, view.page, anchor);
    const retry = view.failed && browseGogoanime(view);
    const message = view.busy ? (retry ? 'Reconnecting to Gogoanime…' : 'Checking more titles…') :
      retry && navigator.onLine === false ? 'You’re offline. ZukiBox will retry Gogoanime when you reconnect.' : view.notice;
    return (message ? '<p class="status" role="status">' + esc(message) + '</p>' : '') +
      (retry ? action('Retry Gogoanime', 'catalog-retry') : '') +
      (!items.length && !view.busy ? '<p class="empty">No playable titles match these filters yet.</p>' : '') +
      resultPages(items, view.page, 'catalog-page', view.more, view.busy);
  }

  function focusPage(actionName, position) {
    const next = browse.querySelector('[data-action="' + actionName + '"][data-position="top"][data-step="' + position + '"]:not(:disabled)');
    focus(next || browse.querySelector('#category-catalog .card, #results .card') ||
      browse.querySelector('[data-genre][aria-pressed="true"]'));
  }

  async function loadBrowse(view, target) {
    if (view.busy || !view.more || target === undefined && view.loaded) return;
    clearTimeout(view.retryTimer);
    target = target ?? view.retryPage;
    const controller = new AbortController();
    view.controller = controller;
    view.busy = true;
    view.notice = '';
    if (state.tab === view.tab) refreshCatalog();
    const category = view.tab === 'series' ? 'shows' : view.tab;
    const query = view.query.trim();
    const topic = catalog.searchTopic(query);
    const gogo = browseGogoanime(view);
    const attempts = target !== undefined || gogo ? 3 : 1;
    const wanted = gogo ? ((target || 0) + 1) * pageSize : (target || 0) * pageSize + 1;
    try {
      for (let batch = 0; batch < attempts; batch++) {
        const result = await addons.limited(signal => {
          const request = AbortSignal.any ? AbortSignal.any([signal, controller.signal]) : signal;
          if (gogo) return gogoanime.browsePage(view.genre || (topic?.genre || ''), topic ? '' : query, view.sort, view.cursor, request);
          if (topic) {
            const metadata = builtInAddons.then(metadataAddons);
            const sources = [metadata.then(listings => addons.find(primaryAddons(), query, request, listings, () => {}))];
            if (androidClient) sources.push(addons.findIndexed(query, request, metadata, () => {}));
            return Promise.all(sources).then(results => ({items: results.flat(), rankings: [], cursor: view.cursor, more: false}));
          }
          return addons.browsePage(category, view.genre, query, view.cursor, primaryAddons(), androidClient, request);
        }, 11000);
        if (controller.signal.aborted) return;
        if (gogo && !view.cursor.page && !query && !view.genre && view.sort === 'trending' && result.items.length) {
          state.automatic.gogoanime = result.items;
        }
        view.cursor = result.cursor;
        view.more = result.more;
        for (const title of result.rankings) {
          if (view.ranks.has(title.key)) continue;
          const order = view.ranks.size;
          view.ranks.set(title.key, order);
          if (!view.ranks.has(titleKey(title))) view.ranks.set(titleKey(title), order);
        }
        view.items = mergeResults(view.items.concat(result.items));
        if (result.partial) view.notice = 'Some catalogs are unavailable. Next can try again.';
        if (!view.more || result.partial || (gogo || target !== undefined) && browseItems(view).length >= wanted) break;
      }
      if (target !== undefined && browseItems(view).length > target * pageSize) view.page = target;
      else if (target !== undefined && !view.notice && view.more) view.notice = 'No more playable titles in this batch. Select Next to check further.';
      view.loaded = true;
      view.failed = false;
      view.retries = 0;
      view.retryPage = undefined;
    } catch (_) {
      if (view.controller !== controller || controller.signal.aborted) return;
      view.loaded = false;
      view.failed = true;
      view.retryPage = target;
      view.notice = gogo ? 'Gogoanime didn’t respond.' : 'Online catalogs are unavailable. Select Next to retry.';
    } finally {
      if (view.controller === controller) {
        view.busy = false;
        if (state.tab === view.tab) {
          refreshCatalog();
          if (target !== undefined && !state.modal && !view.failed) focusPage('catalog-page', 1);
          const delay = gogoRetryDelays[view.retries || 0];
          if (gogo && view.failed && delay && navigator.onLine !== false && !document.hidden) {
            view.retries = (view.retries || 0) + 1;
            view.retryTimer = setTimeout(() => {
              if (state.tab === view.tab && !document.hidden) loadBrowse(view);
            }, delay);
          }
        } else if (gogo && state.tab === 'home') {
          refreshCatalog();
        }
      }
    }
  }

  function resetBrowse(view, delay) {
    if (view.controller) view.controller.abort();
    view.controller = null;
    clearTimeout(view.timer);
    clearTimeout(view.retryTimer);
    Object.assign(view, {page: 0, items: [], ranks: new Map(), cursor: {}, more: true, loaded: false,
      busy: false, failed: false, retries: 0, retryPage: undefined, notice: ''});
    refreshCatalog();
    view.timer = setTimeout(() => loadBrowse(view), delay);
  }

  function turnCatalogPage(direction) {
    const view = browseViews[state.tab];
    const target = view.page + direction;
    if (target < 0) return;
    const count = browseItems(view).length;
    const needsGogoPage = direction > 0 && browseGogoanime(view) && view.more && count < (target + 1) * pageSize;
    if (target * pageSize >= count || needsGogoPage) { loadBrowse(view, target); return; }
    view.page = target;
    refreshCatalog();
    focusPage('catalog-page', direction);
  }
  function selectedCountry() {
    return data.country === 'device' ? tv.defaultCountry() : data.country;
  }
  function channelsFor(country) {
    const world = state.tvChannels.world;
    const channels = world ? world.filter(item => tv.showMatches(item, country)) :
      country === 'world' ? tv.known(country).concat(...Object.values(state.tvChannels)) :
      state.tvChannels[country] || tv.known(country);
    const addOnChannels = state.addonCatalog.filter(item => item.kind === 'live' && tv.showMatches(item, country));
    return mergeResults(channels.concat(addOnChannels).filter(item => item.kind === 'live'));
  }
  function tvItems() {
    const country = selectedCountry();
    if (state.tvMode === 'shows') return categoryItems('shows').filter(item => tv.showMatches(item, country))
      .sort((a, b) => (b.votes || 0) - (a.votes || 0) || (Number(b.year) || 0) - (Number(a.year) || 0));
    const cable = state.tvMode === 'cable';
    const channels = channelsFor(cable ? 'world' : country).filter(item => Boolean(item.cable) === cable);
    return channels.filter(item => !cable || !data.tvEnglishOnly || tv.listsEnglishOnly(item))
      .sort((a, b) => (cable ? tv.audioRank(b) - tv.audioRank(a) : 0) ||
        Number(tv.showMatches(b, country)) - Number(tv.showMatches(a, country)) || a.title.localeCompare(b.title));
  }
  function tvCatalog() {
    const mode = state.tvMode;
    const live = mode === 'live';
    const cable = mode === 'cable';
    const items = tvItems();
    const loading = mode !== 'shows' && state.tvLoading;
    state.tvPage = Math.min(state.tvPage, Math.max(0, Math.ceil(items.length / pageSize) - 1));
    return '<div class="filters" role="group" aria-label="TV views">' +
      '<button data-action="tv-mode" data-mode="live" aria-pressed="' + live + '">Live channels</button>' +
      '<button data-action="tv-mode" data-mode="cable" aria-pressed="' + cable + '">Cable Channels</button>' +
      '<button data-action="tv-mode" data-mode="shows" aria-pressed="' + (mode === 'shows') + '">TV shows</button></div>' +
      (cable ? '<div class="filters catalog-sort" role="group" aria-label="Cable audio language"><span>Audio</span>' +
        filterButton('tv-audio', 'audio', 'preferred', 'English first', data.tvEnglishOnly ? 'only' : 'preferred') +
        filterButton('tv-audio', 'audio', 'only', 'English only', data.tvEnglishOnly ? 'only' : 'preferred') +
        '</div><div class="actions broadcaster-links" role="group" aria-label="Broadcaster sites">' +
        tv.broadcasterOptions().map(item => link(esc(item.title) + ' · Site', item.url, 'action')).join('') + '</div>' : '') +
      '<section class="section tv-list"><h2>' + (live ? 'Live channels' : cable ? 'Cable Channels' : 'Free TV shows') + '</h2>' +
      (loading ? '<p class="status" role="status">Checking the global channel directory…</p>' :
        mode !== 'shows' && state.tvNotice ? '<p class="status" role="status">' + esc(state.tvNotice) + '</p>' : '') +
      (!items.length && !loading ? '<p class="empty">' +
        (cable && data.tvEnglishOnly ? 'No feeds list English as their only audio language.' :
          mode === 'shows' ? 'No free shows listed for this country.' : 'No public channels found for this selection.') + '</p>' : '') +
      resultPages(items, state.tvPage, 'tv-page', false, false) + '</section>';
  }
  function renderTV() {
    const country = tv.nameFor(selectedCountry());
    return '<div class="page"><h1 class="page-title">TV</h1>' +
      '<p class="page-copy">Browse free shows and public live channels by country. Streaming access varies by region.</p>' +
      '<button class="action" data-action="countries">Country · ' + esc(country) + (data.country === 'device' ? ' (device)' : '') + '</button>' +
      '<div id="category-catalog">' + tvCatalog() + '</div></div>';
  }
  function loadChannels() {
    const country = selectedCountry();
    if (state.tvMode === 'shows' || state.tvChannels.world || state.tvLoading) return;
    state.tvLoading = true;
    state.tvNotice = '';
    refreshCatalog();
    addons.limited(signal => tv.load('world', signal), 16000).then(result => {
      state.tvChannels.world = result;
    }).catch(async () => {
      state.tvNotice = 'The global directory is unavailable. Showing saved and regional feeds.';
      if (country !== 'world' && !state.tvChannels[country]) {
        state.tvChannels[country] = await addons.limited(signal => tv.loadRegional(country, signal), 6500).catch(() => tv.known(country));
      }
    }).finally(() => {
      state.tvLoading = false;
      if (state.tab === 'shows') refreshCatalog();
    });
  }
  function renderSaved() {
    const available = data.saved.filter(item => item.kind !== 'external' && (!item.addon || installedAddon(item)));
    return '<div class="page"><h1 class="page-title">My List</h1><p class="page-copy">Titles saved on this TV or browser.</p>' +
      (available.length ? '<div class="grid">' + available.map(item => card(item)).join('') + '</div>' :
        '<p class="empty">Open a title and choose Add to My List.</p>' + action('Browse titles', 'home')) + '</div>';
  }
  function keyboardKeys(url) {
    const alphabet = url && !state.keyboardUppercase ? 'abcdefghijklmnopqrstuvwxyz' : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    return (alphabet + '0123456789' + (url ? ':/.-_?&=%+~@#' : '')).split('').map(key =>
      '<button type="button" data-action="key" data-key="' + esc(key) + '">' + esc(key) + '</button>').join('') +
      (url ? '<button class="wide" type="button" data-action="shift">Shift</button>' : '<button class="wide" type="button" data-action="key" data-key="space">Space</button>') +
      '<button class="wide" type="button" data-action="key" data-key="delete">Delete</button>' +
      (url ? '' : '<button class="wide" type="submit" form="search-form">Search</button>');
  }
  function searchFields(query, placeholder, genre) {
    return '<form id="search-form" class="search-box" role="search"><input id="search-input" type="search" maxlength="120" aria-label="Search titles" placeholder="' +
      esc(placeholder) + '" value="' + esc(query) + '" autocomplete="off" aria-controls="keyboard"' +
      (tvClient ? ' inputmode="none"' : '') + '>' +
      '<button id="keyboard-toggle" class="action" type="button" data-action="keyboard" aria-controls="keyboard" aria-pressed="' + state.keyboard + '">TV keyboard</button>' +
      '<button type="submit" class="action primary">Search</button></form>' +
      '<div class="filters genre-rail" role="group" aria-label="Filter by genre">' +
      filterButton('catalog-genre', 'genre', '', 'All genres', genre) +
      genres.map(name => filterButton('catalog-genre', 'genre', name, name === 'Science Fiction' ? 'Sci-fi' : name, genre)).join('') +
      '</div><div id="keyboard" class="keyboard"' + (state.keyboard ? '' : ' hidden') + '>' + keyboardKeys() + '</div>';
  }
  function renderSearch() {
    return '<div class="page"><h1 class="page-title">Search</h1>' +
      searchFields(state.query, 'Try Inception, K-drama or horror movies', state.searchGenre) + '<div id="results"></div></div>';
  }
  function renderAddons() {
    return '<div class="page"><h1 class="page-title">Manage add-ons</h1><p class="page-copy">Built-in sources load automatically. You can also add a personal Stremio-compatible HTTPS manifest.</p>' +
      '<form id="addon-form" class="search-box"><input id="addon-input" type="url" inputmode="url" aria-label="Manifest URL" autocomplete="off" maxlength="2400" placeholder="https://provider.example/manifest.json" value="' + esc(state.addonInput) + '">' +
      '<button id="keyboard-toggle" class="action" type="button" data-action="keyboard" aria-controls="keyboard" aria-pressed="' + state.keyboard + '">TV keyboard</button>' +
      '<button type="submit" class="action primary"' + (state.installing ? ' disabled' : '') + '>' + (state.installing ? 'Checking…' : 'Add') + '</button></form>' +
      '<div id="keyboard" class="keyboard"' + (state.keyboard ? '' : ' hidden') + '>' + keyboardKeys(true) + '</div>' +
      '<p class="status" role="status">' + esc(state.addonStatus) + '</p>' +
      '<section class="section"><h2>Installed add-ons</h2>' + (data.addons.length ?
        '<div class="addon-list">' + data.addons.map(entry => '<article class="addon-entry"><div><h3>' + esc(entry.name) + '</h3><p>' +
          esc(entry.description || new URL(entry.url).host) + '</p></div><button class="action" data-action="remove-addon" data-id="' +
          esc(entry.id) + '" aria-label="Remove ' + esc(entry.name) + '">Remove</button></article>').join('') + '</div>' :
        '<p class="empty">No add-ons installed.</p>') + '</section></div>';
  }
  function render(anchor = browse.contains(document.activeElement) ? focusAnchor() : null) {
    clearTimeout(featured.timer);
    tabButtons.forEach(button => {
      if (button.dataset.tab === state.tab) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    if (state.tab === 'home') {
      browse.innerHTML = renderHome();
      updateFeatured();
    }
    else if (state.tab === 'saved') browse.innerHTML = renderSaved();
    else if (state.tab === 'addons') browse.innerHTML = renderAddons();
    else if (state.tab === 'shows') browse.innerHTML = renderTV();
    else if (state.tab === 'search') {
      browse.innerHTML = renderSearch();
      renderResults(anchor);
    } else browse.innerHTML = renderCategory(state.tab, anchor);
    wireImages(browse);
    if (anchor) restoreFocus(anchor);
  }

  function sourceRank(item) {
    if (item.kind === 'live') return tv.audioRank(item);
    if (item.gogoanime) return 6;
    if (item.vidsrc) return 5;
    if (item.kind === 'collection') return 4;
    if (item.streams && item.streams.length && item.streams.every(stream => stream.native)) return 2.5;
    if (item.direct || item.kind === 'archive' || item.kind === 'blender') return 3;
    if (item.embed) return 2;
    return 1;
  }

  function listingType(item) {
    if (item.kind === 'live' || item.kind === 'external' && item.id.startsWith('live-')) return 'live';
    const source = embeds.source(item);
    if (source) return source.type === 'tv' ? 'series' : 'movie';
    if (item.addon) return item.addon.type === 'anime' ? 'series' : item.addon.type;
    if (item.mediaType) return item.mediaType;
    if (item.kind === 'collection' || item.category === 'shows' || item.episodeInfo || item.gogoanime && item.format !== 'Anime movie') return 'series';
    return 'movie';
  }

  function sameListing(a, b) {
    if (!a || !b || listingType(a) !== listingType(b)) return false;
    if (a.id === b.id || a.alternates?.some(source => source.id === b.id)) return true;
    const aId = playback.externalImdb(a);
    const bId = playback.externalImdb(b);
    if (aId && bId) return aId === bId;
    if (a.gogoanime && b.gogoanime && a.gogoanime !== b.gogoanime) return false;
    const first = catalog.listingInfo(a);
    const second = catalog.listingInfo(b);
    return a.category === b.category && first.title === second.title &&
      (!first.year || !second.year || first.year === second.year);
  }

  function mergeResults(items) {
    const groups = [];
    const titles = new Map();
    const imdb = new Map();
    const sources = items.flatMap(item => item.alternates ? [{...item, alternates: undefined}, ...item.alternates] : [item]);
    sources.forEach(item => {
      const type = listingType(item);
      const live = type === 'live';
      const externalId = live ? '' : playback.externalImdb(item);
      const reference = externalId && externalId + '/' + type;
      const {title, year} = catalog.listingInfo(item);
      const key = [title, type, item.category, live ? item.country : ''].join('|');
      const matches = titles.get(key) || [];
      const compatible = matches.filter(match => {
        const anime = match.sources.get('Gogoanime');
        return (!match.year || !year || match.year === year) && (!match.externalId || !externalId || match.externalId === externalId) &&
          (!item.gogoanime || !anime || anime.id === item.id);
      });
      let group = imdb.get(reference) || compatible.find(match => year && match.year === year) ||
        (compatible.length === 1 ? compatible[0] : null);
      if (!group) {
        group = {year, externalId, votes: 0, service: '', sources: new Map()};
        groups.push(group);
      }
      if (!matches.includes(group)) {
        matches.push(group);
        titles.set(key, matches);
      }
      group.year = group.year || year;
      group.votes = Math.max(group.votes, item.votes || 0);
      group.service = group.service || item.service;
      if (externalId) {
        group.externalId = externalId;
        imdb.set(reference, group);
      }
      const source = item.addon ? item.addon.url : live ? item.direct || item.id : item.provider || item.id;
      const current = group.sources.get(source);
      const moreMetadata = embeds.source(item) && (!current || !current.country && item.country || !current.genre && item.genre);
      if (!current || sourceRank(item) > sourceRank(current) || moreMetadata) group.sources.set(source, item);
    });
    return groups.map(group => {
      const [first, ...alternates] = Array.from(group.sources.values()).sort((a, b) => sourceRank(b) - sourceRank(a));
      if (!alternates.length || first.kind === 'external') {
        return group.votes > (first.votes || 0) || group.service && first.service !== group.service ?
          {...first, votes: group.votes, service: group.service} : first;
      }
      const classified = alternates.find(item => item.country && (item.category === 'anime' ||
        item.category === 'cartoons' && (first.category === 'movies' || first.category === 'shows')));
      return Object.assign({}, first, classified && {category: classified.category, country: classified.country},
        {year: first.year || group.year, alternates, votes: group.votes, service: group.service, imdbId: group.externalId || first.imdbId});
    });
  }
  function renderResults(anchor) {
    const panel = document.getElementById('results');
    if (!panel) return;
    if (state.modal) {
      state.refreshOnClose = true;
      return;
    }
    const selected = anchor || (panel.contains(document.activeElement) ? focusAnchor() : null);
    const category = state.filter;
    const results = state.results.filter(item => (category === 'all' || item.category === category) && catalog.hasGenre(item, state.searchGenre));
    const query = state.query.trim();
    const topic = catalog.searchTopic(query);
    const filters = Object.assign({all: 'All'}, catalog.sectionNames);
    const count = results.length;
    state.searchPage = resultPage(results, state.searchPage, selected);
    panel.innerHTML = '<div class="filters" aria-label="Search categories">' + Object.entries(filters).map(entry =>
      '<button data-action="filter" data-filter="' + esc(entry[0]) + '" aria-pressed="' + (category === entry[0]) + '">' + esc(entry[1]) + '</button>').join('') + '</div>' +
      '<p class="status" role="status">' + esc(state.searchStatus || (topic ? topic.label : query ? '' : 'Search by title, genre, or country.')) + '</p>' +
      (count ? resultPages(results, state.searchPage, 'search-page', false, false) : ((query || state.searchGenre) && !state.searchBusy ?
        '<p class="empty">No free in-app stream found for this search.</p><button class="action" data-action="home">Browse free titles</button>' : ''));
    wireImages(panel);
    if (selected && selected.key) restoreFocus(selected, false, candidates(), panel.querySelector('.card, [data-action]'));
    focusSearchResult();
  }
  function mergeSearchResults(items, query) {
    if (!query) return mergeResults(items);
    const topic = catalog.searchTopic(query);
    const matched = items.map(item => ({item, score: topic ? Number(catalog.matchesTopic(item, topic)) : catalog.match(item, query)}))
      .filter(({item, score}) => score && item.kind !== 'external');
    return mergeResults(matched.map(({item}) => item)).sort((a, b) =>
      (!topic ? catalog.match(b, query) - catalog.match(a, query) : 0) ||
      (b.votes || 0) - (a.votes || 0) || sourceRank(b) - sourceRank(a));
  }
  function scheduleSearch(value, now) {
    if (state.query !== value) state.searchPage = 0;
    state.query = value.slice(0, 120);
    clearTimeout(state.searchTimer);
    if (state.searchJob) state.searchJob.cancel();
    const query = state.query.trim();
    const available = combinedCatalog().concat(channelsFor('world'));
    const cacheKey = catalog.norm(query);
    const entry = state.searchCache.get(cacheKey);
    const cached = entry && Date.now() - entry.time < 5 * 60 * 1000 ? entry.items : null;
    state.results = mergeSearchResults(available.concat(cached || []), query);
    state.searchBusy = cacheKey.length >= 2 && !cached;
    const topic = catalog.searchTopic(query);
    state.searchStatus = state.searchBusy ? (topic ? 'Checking streams for ' + topic.label.toLowerCase() + '…' : 'Checking free streaming sources…') :
      query.length === 1 ? 'Enter two or more characters.' : '';
    renderResults();
    if (state.searchBusy) state.searchTimer = setTimeout(() => searchOnline(query, cacheKey), now ? 0 : 550);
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
    function publish(items) {
      if (!cancelled && state.searchJob === job && items && items.length) {
        state.results = mergeSearchResults(state.results.concat(items), query);
        renderResults();
      }
    }
    const topic = catalog.searchTopic(query);
    const requests = topic ? [] : [catalog.searchArchive(query, signal), catalog.searchCommons(query, signal), sources.nasaCatalog(query, signal)];
    const metadata = builtInAddons.then(metadataAddons);
    requests.push(metadata.then(listings => cancelled ? [] : addons.find(primaryAddons(), query, signal, listings, publish)));
    requests.push(builtInAddons.then(() => cancelled ? [] : addons.findMovieBox(primaryAddons(), query, signal, publish, androidClient)));
    requests.push(findSupplemental(query, signal, publish));
    if (androidClient) {
      requests.push(addons.findIndexed(query, signal, metadata, publish));
      requests.push(gogoanime.find(query, signal));
    }
    const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(null), 22000); });
    const settled = requests.map(request => Promise.race([request.catch(() => null), timeout]).then(items => {
      publish(items);
      return items;
    }));
    Promise.all(settled).then(sources => {
      clearTimeout(timer);
      if (controller) controller.abort();
      if (cancelled || state.searchJob !== job) return;
      state.searchJob = null;
      state.searchBusy = false;
      const failures = sources.filter(source => source === null).length;
      const remote = mergeSearchResults(sources.reduce((items, source) => items.concat(source || []), []), query);
      if (failures === 0 && remote.length) {
        if (state.searchCache.size >= 32) state.searchCache.delete(state.searchCache.keys().next().value);
        state.searchCache.set(cacheKey, {items: remote, time: Date.now()});
      }
      state.results = mergeSearchResults(state.results.concat(remote), query);
      state.searchStatus = failures === 0 ? '' :
        failures < requests.length ? 'Some sources are unavailable. Showing results from sources that responded.' :
        'Online sources are unavailable. Showing saved catalog results.';
      renderResults();
    });
  }

  function refreshCatalog() {
    const panel = document.getElementById(state.tab === 'home' ? 'home-catalog' : 'category-catalog');
    if (!panel) return;
    if (state.modal) {
      state.refreshOnClose = true;
      return;
    }
    const anchor = panel.contains(document.activeElement) ? focusAnchor() : null;
    const rails = Array.from(panel.querySelectorAll('.rail')).map(rail => rail.scrollLeft);
    panel.innerHTML = state.tab === 'home' ? catalogShelves() : state.tab === 'shows' ? tvCatalog() :
      categoryGrid(browseViews[state.tab], anchor);
    Array.from(panel.querySelectorAll('.rail')).forEach((rail, index) => { rail.scrollLeft = rails[index] || 0; });
    wireImages(panel);
    if (state.tab === 'home') updateFeatured();
    if (anchor) restoreFocus(anchor, false, candidates(), panel.querySelector('.card, [data-action]:not(:disabled)'));
    focusSearchResult();
  }

  function loadLibraries() {
    function publish(key, items) {
      state.automatic[key] = items;
      refreshCatalog();
      if (state.tab === 'search' && !state.modal) {
        const query = state.query.trim();
        state.results = mergeSearchResults(state.results.concat(items), query);
        renderResults();
      }
    }
    sources.publisherCatalog(items => publish('publishers', items)).catch(() => {});
    addons.limited(signal => sources.nasaCatalog('', signal), 9000).then(items => publish('nasa', items)).catch(() => {});
    addons.limited(sources.blenderCatalog, 9000).then(items => publish('blender', items)).catch(() => {});
    loadGogoPreview();
    ['movies', 'cartoons'].forEach(category => {
      addons.limited(signal => catalog.searchArchive('', signal, category), 8500).then(items => {
        state.library[category] = items;
        refreshCatalog();
      }).catch(() => {});
    });
  }

  function loadGogoPreview() {
    if (!androidClient || gogoPreview || state.automatic.gogoanime || navigator.onLine === false) return;
    gogoPreview = addons.limited(signal => gogoanime.browsePage('', '', 'trending', {}, signal), 11000)
      .then(({items}) => {
        if (!items.length) return;
        state.automatic.gogoanime = items;
        if (state.tab === 'home') refreshCatalog();
      }).catch(() => {}).finally(() => { gogoPreview = null; });
  }

  function recoverGogoCatalog() {
    if (document.hidden || navigator.onLine === false) return;
    const view = browseViews[state.tab];
    if (view && view.failed && browseGogoanime(view)) {
      view.retries = 0;
      loadBrowse(view);
    } else if (state.tab === 'home') loadGogoPreview();
  }

  function reloadAddons() {
    const generation = ++state.addonGeneration;
    state.addonCatalog = [];
    state.searchCache.clear();
    clearTimeout(state.searchTimer);
    if (state.searchJob) state.searchJob.cancel();
    state.searchJob = null;
    state.searchBusy = false;
    state.results = [];
    if (state.tab === 'search') scheduleSearch(state.query, true);
    function publish(items) {
      if (generation !== state.addonGeneration) return;
      state.addonCatalog = mergeResults(state.addonCatalog.concat(items));
      refreshCatalog();
      if (state.tab === 'search' && !state.modal) {
        state.results = mergeSearchResults(state.results.concat(items), state.query.trim());
        renderResults();
      }
    }
    builtInAddons.then(metadata => {
      if (generation !== state.addonGeneration) return;
      if (state.tab === 'saved' && !state.modal) render();
      const enabled = primaryAddons();
      const listings = metadataAddons(metadata);
      return addons.limited(signal => {
        const requests = [addons.find(enabled, '', signal, listings, publish),
          addons.findMovieBox(enabled, '', signal, publish, androidClient), findSupplemental('', signal, publish)];
        if (androidClient) requests.push(addons.findIndexed('', signal, Promise.resolve(listings), publish));
        return Promise.all(requests);
      }, 24000);
    }).catch(() => {});
  }

  function addSource() {
    const input = document.getElementById('addon-input');
    if (!input || state.installing) return;
    const value = input.value.trim();
    state.addonInput = value;
    state.installing = true;
    state.addonStatus = 'Checking the manifest…';
    render();
    focus(document.getElementById('addon-input'), false);
    addons.install(value).then(entry => {
      const existing = data.addons.findIndex(addon => addon.id === entry.id || addon.url === entry.url);
      if (existing !== -1) data.addons.splice(existing, 1, entry);
      else if (data.addons.length < 8) data.addons.push(entry);
      else throw new Error('Remove an add-on before adding another.');
      persist();
      reloadAddons();
      state.addonInput = '';
      state.addonStatus = entry.name + ' added. Search can now check its streams.';
    }).catch(error => {
      state.addonStatus = error.message || 'The add-on could not be installed.';
    }).then(() => {
      state.installing = false;
      if (state.tab === 'addons') {
        render();
        focus(document.getElementById('addon-input'), false);
      }
    });
  }

  function removeSource(id) {
    data.addons = data.addons.filter(addon => addon.id !== id);
    persist();
    reloadAddons();
    state.addonStatus = 'Add-on removed.';
    render();
    focus(browse.querySelector('[data-action="remove-addon"]') || document.getElementById('addon-input'), false);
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
      state.keyboard = false;
      keyboardReturn = null;
      resultFocus = null;
      if (!fromHistory) {
        const address = new URL(location.href);
        address.hash = tab === 'home' ? '' : tab;
        history.pushState({zukiboxTab: tab, hasPrevious: true}, '', address);
      }
      state.tab = tab;
      render();
    }
    scrollTop();
    const nav = tabButton();
    if (nav) focus(nav, false);
    else if (tab === 'addons') focus(document.getElementById('addon-input'), false);
    if (tab === 'search' && state.results.length === 0) scheduleSearch(state.query, true);
    if (tab === 'shows') loadChannels();
    if (tab === 'home') loadGogoPreview();
    if (browseViews[tab]) {
      if (browseViews[tab].failed) browseViews[tab].retries = 0;
      loadBrowse(browseViews[tab]);
    }
  }
  function openModal(kind, item, fromHistory) {
    clearTimeout(featured.timer);
    if (!fromHistory) history.pushState({zukiboxTab: state.tab, modal: kind, itemId: item && item.id}, '', location.href);
    if (!state.modal) {
      state.returnFocus = focusAnchor();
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
    reportPlaybackView();
    overlay.hidden = false;
    overlay.scrollTop = 0;
    if (kind === 'detail') showDetail(item);
    else if (kind === 'player') showPlayer(item);
    else if (kind === 'episodes') showEpisodes(item);
    else if (kind === 'countries') showCountries();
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
    reportPlaybackView();
    state.refreshOnClose = false;
    [navbar, browse, footer].forEach(element => element.removeAttribute('inert'));
    document.body.style.overflow = '';
    if (refresh) render(state.returnFocus);
    restoreFocus(state.returnFocus, true);
    state.returnFocus = null;
    scheduleFeatured();
  }
  function actionKey(element) {
    if (!element) return '';
    if (element.dataset.resumeSeries) return 'resume|' + element.dataset.resumeSeries;
    if (!element.dataset.action && element.id) return 'id|' + element.id;
    const keys = ['action', 'id', 'tab', 'filter', 'mode', 'country', 'genre', 'sort', 'audio', 'step', 'position', 'episode', 'track', 'page', 'key'];
    return keys.some(key => element.dataset[key] !== undefined) ? keys.map(key => element.dataset[key]).join('|') : '';
  }
  function closeButton() {
    return '<button class="action close" data-action="close" aria-label="Close">Close</button>';
  }
  function showDetail(item) {
    const saved = data.saved.some(existing => existing.id === item.id);
    const imdbId = playback.externalImdb(item);
    const type = listingType(item);
    const seen = new Set();
    const related = [item, ...(item.alternates || [])];
    function sourceButtons(items) {
      return items.filter(Boolean).map(source => {
        const key = source.addon?.url || source.provider || source.id;
        if (seen.has(key) || source.addon && !installedAddon(source)) return '';
        const embed = embeds.source(source);
        if (embed && !androidClient) return '';
        let option = source;
        if (item.episodeInfo && source !== item && embed?.type === 'tv' && !source.episodeInfo) {
          option = source.vidsrc ? vidsrc.episodeItem(source, {...item.episodeInfo,
            id: embed.id + ':' + item.episodeInfo.season + ':' + item.episodeInfo.number}) :
            embeds.episodeItem(source, item.episodeInfo);
        }
        if (item.episodeInfo && source !== item && (!option.episodeInfo ||
            Number(option.episodeInfo.season) !== Number(item.episodeInfo.season) ||
            Number(option.episodeInfo.number) !== Number(item.episodeInfo.number))) return '';
        seen.add(key);
        if (option !== item) indexed.set(option.id, {...option, imdbId: imdbId || option.imdbId,
          alternates: related.filter(entry => entry.id !== option.id && entry.id !== source.id)
            .map(entry => ({...entry, alternates: undefined}))});
        const episodes = option.kind === 'collection' || !option.episodeInfo && (option.gogoanime || embed?.type === 'tv') ||
          option !== item && !item.episodeInfo && option.addon && option.episodeInfo;
        const label = (option.embed && !episodes ? 'Try ' : '') + option.provider + (episodes ? ' episodes' : '');
        return action(esc(label), episodes ? 'episodes' : 'play',
          source === item ? ' primary' : '', option);
      }).join('');
    }
    const canCheck = imdbId && ['movie', 'series'].includes(type);
    const sourceOptions = sourceButtons([item, ...(item.alternates || []),
      ...(androidClient ? embeds.choices(item, type, imdbId) : [])]);
    overlay.innerHTML = '<section class="dialog detail" role="dialog" aria-modal="true" aria-labelledby="dialog-title">' +
      art(item, true) + '<div class="detail-copy"><div class="dialog-head">' +
      '<div><p class="kicker">' + esc(catalog.sectionNames[item.category]) + '</p><h2 id="dialog-title">' + esc(item.title) + '</h2></div>' + closeButton() + '</div>' +
      metaLine(item, true) + (item.description ? '<p>' + esc(item.description) + '</p>' : '') +
      '<p class="source-label">' + esc(['Source', item.provider, ...trackSummary(item)].filter(Boolean).join(' · ')) +
      (item.credit ? ' · ' + (https(item.license) ? link(esc(item.credit), item.license, 'license') : esc(item.credit)) : '') + '</p>' +
      (resumable(item) ? '<p class="status">Last watched at ' + esc(playerControls.time(resumePoint(item))) + '</p>' : '') +
      '<p class="source-label" id="player-source-heading">Player sources</p>' +
      '<div class="actions" id="title-sources" role="group" aria-labelledby="player-source-heading">' + sourceOptions + '</div>' +
      (canCheck ? '<p class="status" id="title-source-status" role="status">Checking add-ons for this title…</p>' : '') +
      '<div class="actions">' + action(saved ? 'Remove from My List' : 'Add to My List', 'save', '', item) +
      (item.addon && item.episodeInfo && installedAddon(item) ? action('More episodes', 'episodes', '', item) : '') +
      '</div></div></section>';
    wireImages(overlay);
    const group = document.getElementById('title-sources');
    focus(group.querySelector('.primary') || group.querySelector('button') || overlay.querySelector('[data-action="close"]'), false);
    if (canCheck) {
      const status = document.getElementById('title-source-status');
      builtInAddons.catch(() => []).then(() => group.isConnected ?
        addons.limited(signal => addons.matchingSources(enabledAddons().filter(addon => !seen.has(addon.url)),
          item, type, imdbId, signal, choice => {
            if (group.isConnected && !signal?.aborted) group.insertAdjacentHTML('beforeend', sourceButtons([choice]));
          }), 11000) : []).catch(() => []).then(() => {
        if (!group.isConnected) return;
        status.textContent = '';
        status.hidden = true;
      });
    }
  }
  function showHelp() {
    overlay.innerHTML = '<section class="dialog help" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><div class="dialog-head">' +
      '<h2 id="dialog-title">Remote &amp; sources</h2>' + closeButton() + '</div><dl><dt>Directional pad</dt><dd>Move between tabs, titles and player controls.</dd>' +
      '<dt>OK</dt><dd>Open the highlighted title or select a control.</dd><dt>Back</dt><dd>Return to the previous screen.</dd>' +
      '<dt>TV keyboard</dt><dd>Use the directional pad to type a search.</dd></dl>' +
      '<p>Built-in add-ons, publishers, and open film libraries load automatically. Regional availability depends on the source.</p>' +
      action('Manage add-ons', 'manage-addons') + providerLinks() + '</section>';
    focus(overlay.querySelector('[data-action="close"]'), false);
  }

  function showEpisodes(item) {
    const builtIn = item.kind === 'collection' && Array.isArray(item.episodes);
    const indexedSource = androidClient && embeds.source(item);
    const gogo = androidClient && item.gogoanime;
    const provider = installedAddon(item);
    if (!provider && !builtIn && !indexedSource && !gogo) return;
    overlay.innerHTML = '<section class="dialog help' + (gogo ? ' gogo-episodes' : '') +
      '" role="dialog" aria-modal="true" aria-labelledby="dialog-title">' +
      '<div class="dialog-head"><h2 id="dialog-title">' + esc(item.title) + ' episodes</h2>' + closeButton() + '</div>' +
      '<p class="status" role="status">Loading episodes…</p>' + (gogo ?
        '<button class="action" data-retry-episodes hidden>Retry episodes</button>' +
        '<div class="filters" data-episode-audio role="group" aria-label="Audio" hidden></div>' +
        '<div class="filters" data-episode-ranges role="group" aria-label="Episode ranges" hidden></div>' : '') +
      '<div class="episode-list"></div></section>';
    const status = overlay.querySelector('.status');
    const list = overlay.querySelector('.episode-list');
    const retry = overlay.querySelector('[data-retry-episodes]');
    focus(overlay.querySelector('[data-action="close"]'), false);
    const available = () => gogo ? addons.limited(signal => gogoanime.episodeList(item, signal), 11000) : builtIn ?
      Promise.resolve(item.episodes) : indexedSource ? addons.indexedEpisodes(item) : addons.episodes(provider, item);
    function renderEpisodes(result) {
      if (!list.isConnected) return;
      const episodes = gogo ? result.episodes : result;
      status.textContent = episodes.length ? (builtIn || gogo ? '' : 'Select an episode to check its free streams.') :
        'No episodes available.';
      const perPage = gogo ? 48 : episodes.length || 1;
      function showPage(page) {
        const start = page * perPage;
        list.innerHTML = episodes.slice(start, start + perPage).map((episode, index) => {
          const label = gogo ? 'Episode ' + episode.number :
            [episode.season && 'S' + episode.season, episode.number && 'E' + episode.number, episode.name].filter(Boolean).join(' ') ||
            'Episode ' + (start + index + 1);
          const record = (gogo || indexedSource) && data.progress[providerEpisodeItem(item, episode).id];
          return '<button class="action" data-episode="' + (start + index) + '">' + esc(label) +
            (record && record.completed ? ' <span class="episode-state">Watched</span>' : '') + '</button>';
        }).join('');
      }
      const selection = gogo ? gogoEpisodeControls(list.parentElement, episodes, perPage, result.audio, showPage) : null;
      showPage(0);
      function episodeFocus(episode) {
        const index = episodes.indexOf(episode);
        if (!list.isConnected || index < 0) return null;
        const range = list.parentElement.querySelector('[data-episode-ranges] [data-page="' + Math.floor(index / perPage) + '"]');
        if (range && range.getAttribute('aria-pressed') !== 'true') range.click();
        else showPage(Math.floor(index / perPage));
        return focusAnchor(list.querySelector('[data-episode="' + index + '"]'));
      }
      list.addEventListener('click', event => {
        const button = event.target.closest('[data-episode]');
        if (!button || list.dataset.checking) return;
        const episode = episodes[Number(button.dataset.episode)];
        if (!episode) return;
        list.dataset.checking = 'true';
        status.textContent = builtIn || gogo ? 'Loading episode…' : 'Checking free streams…';
        const playback = gogo ? Promise.resolve(gogoanime.watchEpisode(item, episode, selection.audio)) :
          builtIn ? Promise.resolve(collectionVideo(item, Number(button.dataset.episode))) :
          item.embed ? Promise.resolve(embeds.episodeItem(item, episode)) :
          indexedSource ? vidsrc.watchEpisode(item, episode) : addons.watchEpisode(provider, item, episode);
        playback.then(video => {
          if (!list.isConnected) return;
          indexed.set(video.id, video);
          status.textContent = '';
          focus(button, false);
          playItem(video, episodes, episodeFocus);
        }).catch(error => {
          if (list.isConnected) status.textContent = error.message;
        }).then(() => { delete list.dataset.checking; });
      });
    }
    function loadEpisodes() {
      status.textContent = 'Loading episodes…';
      if (retry) retry.hidden = true;
      available().then(renderEpisodes).catch(error => {
        if (!list.isConnected) return;
        status.textContent = error.message || 'Episodes are unavailable.';
        if (retry) retry.hidden = false;
      });
    }
    if (retry) retry.onclick = () => {
      focus(overlay.querySelector('[data-action="close"]'), false);
      loadEpisodes();
    };
    loadEpisodes();
  }

  function gogoEpisodeControls(picker, episodes, perPage, audio, showPage) {
    const selection = {audio: audio[0] || 'sub'};
    if (!episodes.length) return selection;
    if (audio.length > 1) {
      const tracks = picker.querySelector('[data-episode-audio]');
      tracks.hidden = false;
      tracks.innerHTML = audio.map(track => '<button data-track="' + track + '" aria-pressed="' +
        (track === selection.audio) + '">' + (track === 'sub' ? 'Subbed' : 'Dubbed') + '</button>').join('');
      tracks.addEventListener('click', event => {
        const button = event.target.closest('[data-track]');
        if (!button) return;
        selection.audio = button.dataset.track;
        tracks.querySelectorAll('button').forEach(option => option.setAttribute('aria-pressed', String(option === button)));
      });
    }
    if (episodes.length > perPage) {
      const ranges = picker.querySelector('[data-episode-ranges]');
      ranges.hidden = false;
      ranges.innerHTML = Array.from({length: Math.ceil(episodes.length / perPage)}, (_, page) => {
        const first = episodes[page * perPage].number;
        const last = episodes[Math.min((page + 1) * perPage, episodes.length) - 1].number;
        return '<button data-page="' + page + '" aria-pressed="' + (page === 0) + '">' +
          esc(first === last ? first : first + '–' + last) + '</button>';
      }).join('');
      ranges.addEventListener('click', event => {
        const button = event.target.closest('[data-page]');
        if (!button || button.getAttribute('aria-pressed') === 'true') return;
        ranges.querySelectorAll('button').forEach(option => option.setAttribute('aria-pressed', String(option === button)));
        showPage(Number(button.dataset.page));
      });
    }
    return selection;
  }

  function collectionVideo(collection, index) {
    return Object.assign({}, collection.episodes[index].item, {collectionId: collection.id, episodeIndex: index});
  }

  function providerPath(item) {
    return androidClient && (item.gogoanime ? gogoanime.playerPath(item) : embeds.playerPath(item));
  }

  function providerSeries(item) {
    if (!item.episodeInfo) return '';
    if (item.gogoanime) return 'gogoanime:' + item.gogoanime;
    const entry = embeds.source(item);
    return entry?.type === 'tv' ? entry.provider + ':' + entry.id : '';
  }

  function providerEpisodeItem(item, episode) {
    if (item.gogoanime) return gogoanime.watchEpisode(item, episode, item.gogoAudio);
    return item.embed ? embeds.episodeItem(item, episode) : vidsrc.episodeItem(item, episode);
  }

  function continueWatching() {
    const series = new Set();
    const records = Object.values(data.progress).filter(record => record && record.item && record.item.id)
      .sort((a, b) => b.updated - a.updated);
    const items = [];
    for (const record of records) {
      const item = record.item;
      if (item.addon && !installedAddon(item) || !androidClient && (item.gogoanime || embeds.source(item))) continue;
      const key = providerSeries(item);
      if (key && series.has(key)) continue;
      if (key && (record.completed || resumable(item))) series.add(key);
      if (resumable(item)) items.push(item);
      else if (key && record.completed && record.nextEpisode) items.push(providerEpisodeItem(item, record.nextEpisode));
      if (items.length === 12) break;
    }
    return items;
  }

  function playItem(item, episodes, episodeFocus) {
    const embed = embeds.source(item);
    if (!embed && !item.gogoanime) { openModal('player', item); return; }
    if (androidClient && !item.episodeInfo && (item.gogoanime || embed?.type === 'tv')) {
      openModal('episodes', item);
      return;
    }
    const path = providerPath(item);
    if (path) {
      const selection = {item, path, episodes: episodes || (item.episodeInfo ? null : []), episodeFocus, focus: focusAnchor(), completed: false};
      providerSelection = selection;
      if (!episodes && item.episodeInfo) {
        const available = item.gogoanime ? addons.limited(signal => gogoanime.episodeList(item, signal), 11000)
          .then(result => result.episodes) : addons.indexedEpisodes(item);
        available.then(list => {
          selection.episodes = list;
          const record = selection.completed && data.progress[selection.item.id];
          if (record && record.completed) {
            record.nextEpisode = followingProviderEpisode(selection, true);
            persist();
            if (!providerSelection && !state.modal && state.tab === 'home') render();
          }
        }).catch(() => { selection.episodes = []; });
      }
      const resumeAt = embed && Math.floor(resumePoint(item));
      location.assign(path + (resumeAt > 0 && resumeAt <= 9999999 ? '?resumeAt=' + resumeAt : ''));
    }
  }

  function followingProviderEpisode(selection = providerSelection, unwatched = false) {
    const current = selection && selection.item.episodeInfo;
    if (!current || !selection.episodes) return null;
    const index = selection.episodes.findIndex(episode => String(episode.number) === String(current.number) &&
      Number(episode.season || 0) === Number(current.season || 0));
    if (index < 0) return null;
    if (!unwatched) return selection.episodes[index + 1] || null;
    return selection.episodes.slice(index + 1).find(episode => {
      const record = data.progress[providerEpisodeItem(selection.item, episode).id];
      return !record || !record.completed;
    }) || null;
  }

  function providerProgress(time, duration, status, path) {
    const selection = providerSelection;
    if (!selection || path && path !== selection.path) return;
    if (status === 'playing') selection.completed = false;
    if (status === 'completed') {
      selection.completed = true;
      saveProgress(selection.item, time, duration, true, followingProviderEpisode(selection, true));
    } else if (!selection.completed && !data.progress[selection.item.id]?.completed) saveProgress(selection.item, time, duration);
  }

  function showCountries() {
    const options = [{code: 'device', name: 'Device region · ' + tv.nameFor(tv.defaultCountry())},
      {code: 'world', name: 'All countries'}].concat(tv.countries());
    overlay.innerHTML = '<section class="dialog help countries" role="dialog" aria-modal="true" aria-labelledby="dialog-title">' +
      '<div class="dialog-head"><h2 id="dialog-title">TV country</h2>' + closeButton() + '</div><div class="country-list">' +
      options.map(option => '<button class="action" data-action="select-country" data-country="' + esc(option.code) +
        '" aria-pressed="' + (option.code === data.country) + '">' + esc(option.name) + '</button>').join('') + '</div></section>';
    focus(overlay.querySelector('[aria-pressed="true"]') || overlay.querySelector('[data-action="close"]'));
  }

  function showPlayer(item) {
    cleanupPlayer();
    const collection = item.collectionId && indexed.get(item.collectionId);
    const nextEpisode = collection && collection.episodes[item.episodeIndex + 1] || item.episodeInfo && installedAddon(item);
    overlay.innerHTML = '<section class="dialog player-shell" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="dialog-title">' +
      '<div class="dialog-head" data-player-chrome><div><p class="kicker" id="playing-source">' + esc(item.provider) +
      '</p><h2 id="dialog-title">' + esc(item.title) + '</h2></div>' +
      '<button class="action close" data-action="close">Back to ZukiBox</button></div>' +
      '<div id="player-frame" class="player-frame"></div><div class="player-bottom" data-player-chrome>' +
      '<p id="player-message" class="player-message" role="status">Loading video…</p>' +
      (item.kind === 'live' ? '' : '<div class="player-timeline"><time id="playing-time">0:00</time>' +
        '<input id="player-seek" type="range" min="0" max="1" value="0" step="1" aria-label="Video position" disabled>' +
        '<time id="playing-duration">0:00</time></div>') +
      '<div class="actions player-tools">' + action('Play', 'toggle-play', ' primary') +
      (item.kind === 'live' ? '' : action('−10 sec', 'rewind') + action('+10 sec', 'forward')) +
      action('Full screen', 'fullscreen') + (nextEpisode ? action('Next episode', 'next-episode', '', item) : '') +
      (playback.externalImdb(item) && ['movie', 'series'].includes(listingType(item)) ? action('Other sources', 'detail', '', item) : '') +
      (item.kind === 'live' ?
        '<button class="action" data-action="audio" aria-expanded="false" aria-controls="live-track-choices" hidden>Audio</button>' +
        '<button class="action" data-action="captions" aria-expanded="false" aria-controls="live-track-choices" hidden>Captions</button>' :
        '<button class="action" data-action="captions" aria-pressed="false" hidden>English CC</button>') +
      '<button class="action" data-action="subtitle-timing" aria-expanded="false" aria-controls="subtitle-timing" hidden>Subtitle timing</button>' +
      '<button class="action" data-action="quality" aria-expanded="false" aria-controls="quality-choices" hidden>Quality · Auto</button>' +
      '<button class="action" data-action="skip-intro" hidden>Skip intro</button>' +
      '<button class="action" data-action="skip-outro" hidden>Skip outro</button>' +
      '</div><div class="actions quality-choices" id="quality-choices" hidden></div>' +
      '<div class="actions quality-choices" id="live-track-choices" hidden></div>' +
      '<div class="actions quality-choices subtitle-timing" id="subtitle-timing" role="group" aria-label="Subtitle timing" hidden>' +
      '<output aria-live="polite"></output>' + action('Earlier 0.5s', 'subtitle-earlier') + action('Later 0.5s', 'subtitle-later') +
      (item.kind === 'live' ? '' : action('Slower 0.5%', 'subtitle-slower') + action('Faster 0.5%', 'subtitle-faster')) +
      action('Reset', 'subtitle-reset') + '</div></div></section>';
    const frame = document.getElementById('player-frame');
    const player = {
      item, frame, control: null, timer: null, waiting: null, triedYoutube: false, video: null, sourceIndex: 0,
      streams: comparableStreams(item), failedStreams: new Set(), retriedStreams: new Set(), markers: [], qualityHeight: 0,
      captionUrl: '', subtitleDelay: 0, subtitleRate: 1000, seek: document.getElementById('player-seek'), scrubbing: false,
      controller: typeof AbortController === 'function' ? new AbortController() : null
    };
    state.player = player;
    const play = overlay.querySelector('[data-action="toggle-play"]');
    player.chrome = playerControls.mount(overlay.querySelector('.player-shell'), play,
      () => state.player === player && player.playing && !player.scrubbing && document.getElementById('quality-choices').hidden &&
        document.getElementById('live-track-choices').hidden && document.getElementById('subtitle-timing').hidden &&
        !document.getElementById('player-message').textContent);
    if (androidClient) setExpanded(true);
    focus(play, false);
    if (item.kind === 'archive' || item.kind === 'blender') {
      const signal = player.controller && player.controller.signal || undefined;
      let pending = true;
      const resolve = item.kind === 'archive' ? catalog.resolveArchive : sources.resolveBlender;
      resolve(item, signal).then(url => {
        if (state.player === player && pending) openVideo(player, url);
      }).catch(() => {
        if (state.player === player && pending) {
          clearTimeout(player.waiting);
          playerMessage('A compatible stream could not be loaded.');
        }
      });
      player.waiting = setTimeout(() => {
        if (state.player !== player) return;
        pending = false;
        if (player.controller) player.controller.abort();
        playerMessage('This source is taking too long to respond.');
      }, 11000);
    } else if (item.addon) {
      const provider = installedAddon(item);
      if (!provider) {
        playerMessage('This add-on was removed.');
        return;
      }
      addons.refreshStreams(provider, item).catch(() => []).then(streams => {
        if (state.player !== player) return;
        player.streams = comparableStreams(item, streams);
        if (!player.streams.length) {
          playerMessage('This add-on has no compatible stream for this title right now.');
          return;
        }
        openStream(player, 0);
      }).catch(error => {
        if (state.player === player) playerMessage(error.message || 'This add-on could not be reached.');
      });
    } else if (player.streams.length) openStream(player, 0);
    else if (item.vidsrc) recoverProviderPlayback(player);
    else openYoutube(player);
  }

  function recoverProviderPlayback(player) {
    const {item} = player;
    const key = item.vidsrc.id;
    const picked = item.episodeInfo;
    const lookup = {
      addon: {key, type: picked ? 'series' : 'movie'},
      episodeInfo: picked && {...picked, id: key + ':' + picked.season + ':' + picked.number}
    };
    const play = overlay.querySelector('[data-action="toggle-play"]');
    play.disabled = true;
    if (document.activeElement === play) focus(overlay.querySelector('[data-action="close"]'), false);
    playerMessage('Checking other sources for this title…');
    builtInAddons.catch(() => []).then(() => {
      if (state.player !== player) return [];
      return Promise.all(enabledAddons().map(addon => addons.refreshStreams(addon, lookup)
        .then(streams => ({streams, provider: addon.name, imdbId: key, episodeInfo: picked}))
        .catch(() => null)));
    }).then(sources => {
      if (state.player !== player) return;
      player.streams = comparableStreams({...item, alternates: sources.filter(Boolean)});
      if (player.streams.length) {
        play.disabled = false;
        openStream(player, 0);
      } else {
        playerMessage('No other playable source is available for this title.');
      }
    });
  }

  function comparableStreams(item, fresh) {
    const alternate = (item.alternates || []).filter(source => {
      if (item.kind === 'live') return source.kind === 'live';
      const first = item.episodeInfo;
      const second = source.episodeInfo;
      if (!first && !second) return source.kind !== 'collection';
      return first && second && first.season === second.season && first.number === second.number &&
        playback.externalImdb(item) && playback.externalImdb(item) === playback.externalImdb(source);
    });
    const seen = new Set();
    return [item, ...alternate].flatMap((source, index) => {
      const found = index === 0 && fresh && fresh.length ? fresh : source.streams;
      const streams = found && found.length ? found : source.direct ? [{url: source.direct, label: source.format}] : [];
      return streams.filter(stream => stream && https(stream.url)).map(stream => ({...stream, provider: source.provider,
        languages: stream.languages || source.languages}));
    }).filter(stream => {
      if (seen.has(stream.url)) return false;
      seen.add(stream.url);
      return true;
    }).sort((a, b) => (item.kind === 'live' ? tv.audioRank(b) - tv.audioRank(a) : 0) || Number(Boolean(a.native)) - Number(Boolean(b.native)) ||
      (a.native ? nativeRank(b) - nativeRank(a) : playback.height(b) - playback.height(a)));
  }
  function nativeCodec(stream) {
    const details = stream.details || '';
    if (/\b(?:h[. ]?264|x264|avc)\b/i.test(details)) return 'H.264';
    if (/\b(?:h[. ]?265|x265|hevc)\b/i.test(details)) return 'HEVC';
    if (/\bav1\b/i.test(details)) return 'AV1';
    return '';
  }
  function nativeRank(stream) {
    const codec = nativeCodec(stream);
    const height = playback.height(stream);
    return (codec === 'H.264' ? 4000 : codec === 'HEVC' ? 2200 : 0) +
      (height > 1080 ? -1800 : 0) + height;
  }
  function openStream(player, index) {
    const stream = player.streams[index];
    player.sourceIndex = index;
    if (!stream.native) { openVideo(player, stream.url); return; }
    if (!androidClient) { playerMessage('This file needs the Android player.'); return; }
    releaseVideo(player);
    const options = [stream, ...player.streams.filter(source => source.native && source.url !== stream.url &&
      !player.failedStreams.has(source.url))];
    const start = Number.isFinite(player.resumeAt) ? player.resumeAt : resumePoint(player.item);
    player.nativeSources = options;
    player.nativeAttempt = null;
    nativeMetadata = null;
    nativeRequest = {
      title: player.item.title,
      start: Math.round(start * 1000),
      qualityHeight: player.qualityHeight,
      englishCaptions: data.englishCaptions,
      subtitleDelay: player.subtitleDelay,
      subtitleRate: player.subtitleRate,
      sources: options.map(source => ({
        url: source.url, height: playback.height(source), label: [playback.height(source) && playback.height(source) + 'p', nativeCodec(source)]
          .filter(Boolean).join(' · ') || 'Video'
      }))
    };
    playerMessage('Opening Android player…');
    location.assign('/player/matroska');
  }
  function nativePrepared(duration, attempt, sourceIndex) {
    const player = state.player;
    if (!player || !player.nativeSources || !Number.isFinite(duration) || duration <= 0) return;
    player.nativeAttempt = attempt;
    const publish = details => {
      if (state.player !== player || player.nativeAttempt !== attempt) return;
      nativeMetadata = {...nativeMetadata, ...details, attempt};
      location.assign('/player/matroska-metadata');
    };
    const signal = player.controller && player.controller.signal || undefined;
    playback.skipTimes(player.item, duration / 1000, signal).then(markers => {
      publish({markers: markers.map(marker => ({kind: marker.kind,
        start: Math.round(marker.start * 1000), end: Math.round(marker.end * 1000)}))});
    }).catch(() => {});
    const stream = player.nativeSources[sourceIndex] || player.nativeSources[0];
    addons.limited(nextSignal => playback.caption(player.item, stream, subtitleAddons(player.item), nextSignal), 10000)
      .then(subtitles.parse).then(cues => { if (cues.length) publish({cues}); }).catch(() => {});
  }
  function nativeClosed(position, duration, fallback, qualityHeight) {
    const player = state.player;
    if (!player || !player.nativeSources) return;
    const nativeSources = player.nativeSources;
    player.nativeSources = null;
    player.nativeAttempt = null;
    nativeMetadata = nativeRequest = null;
    saveProgress(player.item, position / 1000, duration / 1000);
    if (!fallback) { closeModal(false); return; }
    if (Number.isInteger(qualityHeight)) player.qualityHeight = qualityHeight;
    nativeSources.forEach(source => {
      if (!player.qualityHeight || playback.height(source) === player.qualityHeight) player.failedStreams.add(source.url);
    });
    player.resumeAt = position / 1000;
    recoverStream(player);
  }

  function isHlsStream(url, stream) {
    return Boolean(stream && stream.hls) || /\.m3u8(?:[?#]|$)/i.test(url);
  }

  function availableStream(player) {
    return player.streams.findIndex(stream => !player.failedStreams.has(stream.url) &&
      (!player.qualityHeight || playback.height(stream) === player.qualityHeight || isHlsStream(stream.url, stream)));
  }

  function recoverStream(player) {
    const next = availableStream(player);
    if (next >= 0) {
      playerMessage('Trying the next stream…');
      openStream(player, next);
    } else if (!player.qualityHeight && player.item.videoId && !player.triedYoutube) openYoutube(player);
    else {
      updatePlayButton(false);
      renderQuality(player);
      playerMessage(player.qualityHeight ? player.qualityHeight + 'p is unavailable. Choose another quality or Auto.' :
        'This stream could not play on this device.');
    }
  }
  function playerMessage(message) {
    const field = document.getElementById('player-message');
    if (field && field.textContent !== message) {
      field.textContent = message;
      revealControls();
    }
  }
  function updatePlayButton(isPlaying) {
    const button = overlay.querySelector('[data-action="toggle-play"]');
    if (button) button.textContent = isPlaying ? 'Pause' : 'Play';
    if (state.player) {
      state.player.playing = isPlaying;
      revealControls();
    }
  }
  function startProgress(player) {
    clearInterval(player.timer);
    clearInterval(player.timelineTimer);
    player.timer = setInterval(() => remember(player), 3000);
    player.timelineTimer = setInterval(() => syncTimeline(player), 500);
  }
  function syncTimeline(player) {
    if (state.player !== player || !player.control || !player.seek) return;
    const duration = player.control.duration();
    const current = player.control.time();
    if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(current)) return;
    player.seek.disabled = false;
    player.seek.max = String(Math.ceil(duration));
    if (!player.scrubbing) player.seek.value = String(Math.floor(current));
    const selected = Number(player.seek.value);
    player.seek.setAttribute('aria-valuetext', playback.time(selected) + ' of ' + playback.time(duration));
    document.getElementById('playing-time').textContent = playback.time(selected);
    document.getElementById('playing-duration').textContent = playback.time(duration);
    ['intro', 'outro'].forEach(kind => {
      overlay.querySelector('[data-action="skip-' + kind + '"]').hidden = !activeMarker(player, kind);
    });
  }
  function activeMarker(player, kind) {
    const time = player.control && player.control.time();
    return player.markers.find(marker => marker.kind === kind && time >= Math.max(0, marker.start - 1) && time < marker.end - .5);
  }
  function seekBy(seconds) {
    const player = state.player;
    if (!player || !player.control) return;
    player.control.seek(player.control.time() + seconds);
    syncTimeline(player);
  }

  function advanceEpisode(player, button) {
    if (!player) return;
    const item = player.item;
    const open = next => {
      if (state.player !== player) return;
      indexed.set(next.id, next);
      history.replaceState({zukiboxTab: state.tab, modal: 'player', itemId: next.id}, '', location.href);
      openModal('player', next, true);
    };
    const collection = item.collectionId && indexed.get(item.collectionId);
    const nextIndex = item.episodeIndex + 1;
    if (collection && collection.episodes[nextIndex]) { open(collectionVideo(collection, nextIndex)); return; }
    const provider = installedAddon(item);
    const current = item.episodeInfo;
    if (!provider || !current) return;
    button.disabled = true;
    playerMessage('Checking the next episode…');
    addons.episodes(provider, item).then(list => {
      const index = list.findIndex(episode => episode.id === current.id);
      const next = index >= 0 ? list[index + 1] : list.find(episode =>
        episode.season > current.season || episode.season === current.season && episode.number > current.number);
      if (!next) throw new Error('The next episode is unavailable.');
      return addons.watchEpisode(provider, item, next);
    }).then(open).catch(error => {
      if (state.player === player) {
        button.disabled = false;
        playerMessage(error.message || 'The next episode is unavailable.');
        focus(button, false);
      }
    });
  }
  function remember(player) {
    if (!player || !player.control || player.item.kind === 'live') return;
    let time;
    let duration;
    try {
      time = player.control.time();
      duration = player.control.duration();
    } catch (_) { return; }
    saveProgress(player.item, time, duration);
  }
  function saveProgress(item, time, duration, completed = false, nextEpisode = null) {
    if (item.kind === 'live') return;
    const previous = data.progress[item.id];
    const valid = Number.isFinite(time) && time >= 0 && Number.isFinite(duration) && duration > 0;
    if (!completed && (!valid || time < 3 && !previous)) return;
    if (!valid) duration = previous ? previous.duration : 0;
    time = completed ? duration : Math.min(time, duration);
    if (previous && previous.time === time && previous.duration === duration && Boolean(previous.completed) === completed) return;
    data.progress[item.id] = {time, duration, item, updated: Date.now(), ...(completed ? {completed, nextEpisode} : {})};
    const records = Object.values(data.progress).sort((a, b) => b.updated - a.updated);
    records.slice(100).forEach(record => { delete data.progress[record.item.id]; });
    persist();
  }
  function resumePoint(item) { return resumable(item) ? data.progress[item.id].time : 0; }

  function qualityChoices(player) {
    const choices = [{key: 'auto', label: 'Auto'}];
    const seen = new Set();
    const add = (height, key) => {
      if (!height || seen.has(height)) return;
      seen.add(height);
      choices.push({key, label: height + 'p', height});
    };
    if (player.hls && player.hls.levels) {
      player.hls.levels.forEach((level, index) => add(level.height, 'level-' + index));
    }
    player.streams.forEach((stream, index) => add(playback.height(stream), 'stream-' + index));
    add(player.qualityHeight, 'locked');
    return choices.sort((a, b) => (b.height || Infinity) - (a.height || Infinity));
  }

  function renderQuality(player) {
    if (state.player !== player) return;
    const choices = qualityChoices(player);
    const button = overlay.querySelector('[data-action="quality"]');
    const panel = document.getElementById('quality-choices');
    button.hidden = choices.length < 2;
    if (button.hidden) panel.hidden = true;
    const selected = choices.find(choice => choice.height === player.qualityHeight) || choices[0];
    button.textContent = 'Quality · ' + selected.label;
    button.setAttribute('aria-expanded', String(!panel.hidden));
    panel.innerHTML = choices.map(choice => '<button class="action" data-action="set-quality" data-quality="' + choice.key +
      '" aria-pressed="' + (choice.key === selected.key) + '">' + esc(choice.label) + '</button>').join('');
  }

  function chooseQuality(player, key) {
    const choice = player && qualityChoices(player).find(option => option.key === key);
    if (!choice) return;
    const panel = document.getElementById('quality-choices');
    panel.hidden = true;
    const height = choice.height || 0;
    if (height !== player.qualityHeight) {
      player.qualityHeight = height;
      player.failedStreams.clear();
      player.retriedStreams.clear();
    }
    if (player.hls && (key === 'auto' || key.startsWith('level-'))) {
      player.hls.currentLevel = key === 'auto' ? -1 : Number(key.slice(6));
    } else if (key !== 'locked') {
      const index = key === 'auto' ? availableStream(player) : Number(key.slice(7));
      const stream = player.streams[index];
      if (stream && (index !== player.sourceIndex || !player.control || (height && isHlsStream(stream.url, stream)))) {
        player.resumeAt = player.control ? player.control.time() : player.resumeAt ?? resumePoint(player.item);
        openStream(player, index);
      } else if (key === 'auto' && !player.control && player.lastUrl) openVideo(player, player.lastUrl);
    }
    renderQuality(player);
    focus(overlay.querySelector('[data-action="quality"]'), false);
  }

  function renderCaptions(player) {
    const video = player.video;
    if (state.player !== player || !video) return;
    if (player.item.kind === 'live') { renderLiveTracks(player); return; }
    const choices = liveTracks.captions(video, player.hls);
    const english = choices.filter(option => option.english);
    const preferred = english.find(option => option.prefix === 'playlist') ||
      english.find(option => option.track !== player.captionNode?.track) || english[0];
    const available = Boolean(preferred);
    const enabled = available && data.englishCaptions;
    setPlaybackCaption(player, choices, enabled ? preferred : choices[0], available);
    const button = overlay.querySelector('[data-action="captions"]');
    button.hidden = !available && !player.captionChecked;
    button.disabled = !available;
    button.textContent = available ? 'English CC · ' + (enabled ? 'On' : 'Off') : 'English CC unavailable';
    button.setAttribute('aria-pressed', String(enabled));
  }

  function setPlaybackCaption(player, choices, selected, available) {
    player.subtitleDisplay.select(liveTracks.selectCaption(choices, selected, player.hls));
    const button = overlay.querySelector('[data-action="subtitle-timing"]');
    if (!available && !button.hidden) closeSubtitleTiming(false);
    button.hidden = !available;
  }

  function closeSubtitleTiming(restoreFocus) {
    const panel = document.getElementById('subtitle-timing');
    if (!panel || panel.hidden) return false;
    const button = overlay.querySelector('[data-action="subtitle-timing"]');
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (restoreFocus) focus(button, false);
    return true;
  }

  function syncSubtitleTiming(player) {
    const {subtitleDelay: delay, subtitleRate: rate, item} = player;
    const timing = document.querySelector('#subtitle-timing output');
    const offset = delay > 0 ? '+' : delay < 0 ? '−' : '';
    timing.textContent = offset + (Math.abs(delay) / 1000).toFixed(1) + ' s' + (item.kind === 'live' ? '' : ' · ' + rate / 10 + '%');
    player.subtitleDisplay?.timing(delay / 1000, rate / 1000);
  }

  function adjustSubtitles(player, choice) {
    switch (choice) {
      case 'subtitle-earlier': player.subtitleDelay = Math.max(-60000, player.subtitleDelay - 500); break;
      case 'subtitle-later': player.subtitleDelay = Math.min(60000, player.subtitleDelay + 500); break;
      case 'subtitle-slower': player.subtitleRate = Math.max(900, player.subtitleRate - 5); break;
      case 'subtitle-faster': player.subtitleRate = Math.min(1100, player.subtitleRate + 5); break;
      case 'subtitle-reset': player.subtitleDelay = 0; player.subtitleRate = 1000; break;
    }
    syncSubtitleTiming(player);
  }

  function renderLiveMenu(button, choices, selected) {
    const panel = document.getElementById('live-track-choices');
    if (panel.hidden || panel.dataset.menu !== button.dataset.action) return;
    const active = panel.contains(document.activeElement) && document.activeElement.dataset.track;
    const markup = choices.map(choice => '<button class="action" data-action="select-live-track" data-track="' +
      esc(choice.key) + '" aria-pressed="' + Boolean(selected && choice.key === selected.key) + '">' +
      esc(choice.label) + '</button>').join('');
    if (panel.innerHTML !== markup) {
      panel.innerHTML = markup;
      if (active) focus(Array.from(panel.querySelectorAll('[data-track]')).find(option => option.dataset.track === active) ||
        panel.querySelector('button') || button, false);
    }
  }

  function renderLiveTracks(player) {
    if (state.player !== player || !player.video || player.item.kind !== 'live') return;
    const audio = liveTracks.audio(player.video, player.hls);
    const selectedAudio = audio.choices.find(option => option.key === player.liveAudio) || audio.choices.find(option => option.english);
    liveTracks.selectAudio(audio, selectedAudio, player.hls);
    const audioButton = overlay.querySelector('[data-action="audio"]');
    audioButton.hidden = audio.choices.length < 2;
    const currentAudio = selectedAudio || audio.active;
    audioButton.textContent = 'Audio · ' + (currentAudio ? currentAudio.label : 'Default');
    renderLiveMenu(audioButton, audio.choices, currentAudio);

    const captions = liveTracks.captions(player.video, player.hls);
    const selectedCaption = captions.find(option => option.key === player.liveCaption) ||
      (player.liveCaption === undefined && data.englishCaptions && captions.find(option => option.english)) || captions[0];
    setPlaybackCaption(player, captions, selectedCaption, captions.length > 1);
    const ccButton = overlay.querySelector('[data-action="captions"]');
    ccButton.hidden = captions.length === 1 && !player.captionChecked;
    ccButton.disabled = captions.length === 1;
    ccButton.textContent = captions.length === 1 ? 'Captions unavailable' : 'Captions · ' + selectedCaption.label;
    renderLiveMenu(ccButton, captions, selectedCaption);
  }

  function closeLiveMenu(restoreFocus) {
    const panel = document.getElementById('live-track-choices');
    if (!panel || panel.hidden) return false;
    const button = overlay.querySelector('[data-action="' + panel.dataset.menu + '"]');
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (restoreFocus) focus(button, false);
    return true;
  }

  function toggleLiveMenu(button) {
    closeSubtitleTiming(false);
    const panel = document.getElementById('live-track-choices');
    const alreadyOpen = !panel.hidden && panel.dataset.menu === button.dataset.action;
    closeLiveMenu(false);
    if (alreadyOpen) return;
    const quality = document.getElementById('quality-choices');
    if (!quality.hidden) overlay.querySelector('[data-action="quality"]').click();
    panel.dataset.menu = button.dataset.action;
    panel.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    renderLiveTracks(state.player);
    focus(panel.querySelector('[aria-pressed="true"]') || panel.querySelector('button'), false);
  }

  function loadCaptions(player, video, stream) {
    video.textTracks.addEventListener('addtrack', () => {
      if (player.video === video) renderCaptions(player);
    });
    video.textTracks.addEventListener('removetrack', () => {
      if (player.video === video) renderCaptions(player);
    });
    if (player.item.kind === 'live') {
      if (video.audioTracks) {
        video.audioTracks.addEventListener('addtrack', () => {
          if (player.video === video) renderLiveTracks(player);
        });
      }
      return;
    }
    player.captionChecked = false;
    addons.limited(signal => playback.caption(player.item, stream, subtitleAddons(player.item), signal), 10000).catch(() => '').then(text => {
      if (state.player !== player || player.video !== video) return;
      player.captionChecked = true;
      if (text) {
        const node = document.createElement('track');
        node.kind = 'subtitles';
        node.srclang = 'en';
        node.label = 'English';
        player.captionUrl = URL.createObjectURL(new Blob([text], {type: 'text/vtt'}));
        node.src = player.captionUrl;
        player.captionNode = node;
        video.appendChild(node);
      }
      renderCaptions(player);
    });
  }

  function releaseVideo(player) {
    const video = player.video;
    player.video = null;
    player.control = null;
    if (player.subtitleDisplay) {
      player.subtitleDisplay.release();
      player.subtitleDisplay = null;
    }
    if (player.subtitleLayout) {
      player.subtitleLayout.disconnect();
      player.subtitleLayout = null;
    }
    clearTimeout(player.waiting);
    clearTimeout(player.stall);
    player.stall = null;
    if (player.hls) {
      const hls = player.hls;
      player.hls = null;
      hls.destroy();
    }
    if (player.captionUrl) URL.revokeObjectURL(player.captionUrl);
    player.captionUrl = '';
    player.captionNode = null;
    if (!video) return;
    video.pause();
    video.removeAttribute('src');
    video.load();
    video.remove();
  }

  function loadHls() {
    if (window.Hls) return Promise.resolve(window.Hls);
    if (!hlsApi) {
      hlsApi = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        const fail = () => {
          clearTimeout(timer);
          script.remove();
          reject(new Error('The live player is unavailable.'));
        };
        const timer = setTimeout(fail, 8500);
        script.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.7.4/dist/hls.min.js';
        script.integrity = 'sha384-p9vgU/7IYJWd3I4STrtqxqR/2cAQlhIX7D/HrTnIMEjjcUox165b7se7sxmm3zDg';
        script.crossOrigin = 'anonymous';
        script.onerror = fail;
        script.onload = () => {
          if (!window.Hls) { fail(); return; }
          clearTimeout(timer);
          resolve(window.Hls);
        };
        document.head.appendChild(script);
      }).catch(error => {
        hlsApi = null;
        throw error;
      });
    }
    return hlsApi;
  }

  function openVideo(player, url) {
    const src = https(url);
    if (!src) { playerMessage('This source has no playable video.'); return; }
    releaseVideo(player);
    player.lastUrl = src;
    player.markers = [];
    player.captionChecked = false;
    const selectedStream = player.streams[player.sourceIndex];
    const activeStream = selectedStream && https(selectedStream.url) === src ? selectedStream : null;
    const sourceKey = activeStream ? activeStream.url : src;
    document.getElementById('playing-source').textContent = activeStream && activeStream.provider || player.item.provider;
    const video = document.createElement('video');
    video.setAttribute('playsinline', '');
    video.setAttribute('tabindex', '-1');
    video.preload = 'metadata';
    const hlsStream = isHlsStream(src, activeStream);
    player.video = video;
    const layer = document.createElement('span');
    layer.className = 'player-subtitles';
    layer.hidden = true;
    layer.setAttribute('aria-hidden', 'true');
    player.frame.replaceChildren(video, layer);
    player.subtitleDisplay = subtitles.mount(video, layer);
    syncSubtitleTiming(player);
    closeSubtitleTiming(false);
    const timingButton = overlay.querySelector('[data-action="subtitle-timing"]');
    timingButton.hidden = true;
    const bottom = overlay.querySelector('.player-bottom');
    function placeSubtitles() {
      if (!video.videoWidth || !video.videoHeight) return;
      const frameHeight = player.frame.clientHeight;
      const pictureHeight = Math.min(frameHeight, player.frame.clientWidth * video.videoHeight / video.videoWidth);
      const spaceUnderPicture = (frameHeight - pictureHeight) / 2;
      layer.style.setProperty('--subtitle-bottom', (spaceUnderPicture + pictureHeight * .055) + 'px');
      layer.style.setProperty('--subtitle-size', Math.max(14, Math.min(44, pictureHeight * .043)) + 'px');
      const clearance = player.frame.getBoundingClientRect().bottom - bottom.getBoundingClientRect().top + 6;
      layer.style.setProperty('--subtitle-clearance', Math.min(clearance, frameHeight * .42) + 'px');
    }
    if (typeof ResizeObserver === 'function') {
      player.subtitleLayout = new ResizeObserver(placeSubtitles);
      player.subtitleLayout.observe(player.frame);
      player.subtitleLayout.observe(bottom);
    }
    video.addEventListener('resize', placeSubtitles);
    if (player.item.kind === 'live') {
      closeLiveMenu(false);
      renderLiveTracks(player);
    }
    player.control = {
      toggle: () => video.paused ? video.play().catch(() => playerMessage('Press Play to start the video.')) : video.pause(),
      play: () => video.play().catch(() => playerMessage('Press Play to start the video.')),
      pause: () => video.pause(),
      time: () => video.currentTime, duration: () => video.duration,
      seek: seconds => { if (Number.isFinite(seconds) && Number.isFinite(video.duration)) video.currentTime = Math.max(0, Math.min(video.duration, seconds)); }
    };
    video.addEventListener('loadedmetadata', () => {
      if (state.player !== player || player.video !== video) return;
      placeSubtitles();
      if (player.item.kind !== 'live') player.control.seek(player.resumeAt ?? resumePoint(player.item));
      else {
        player.captionChecked = true;
        renderLiveTracks(player);
      }
      player.resumeAt = null;
      syncTimeline(player);
      const signal = player.controller && player.controller.signal || undefined;
      playback.skipTimes(player.item, video.duration, signal).then(markers => {
        if (state.player === player && player.video === video) {
          player.markers = markers;
          syncTimeline(player);
        }
      }).catch(() => {});
      updatePlayButton(false);
      playerMessage('');
      video.play().catch(() => {
        if (state.player === player && player.video === video && video.paused) {
          clearTimeout(player.waiting);
          playerMessage('Press Play to start the video.');
        }
      });
    });
    video.addEventListener('playing', () => {
      if (state.player !== player || player.video !== video) return;
      clearTimeout(player.waiting);
      clearTimeout(player.stall);
      player.stall = null;
      updatePlayButton(true);
      playerMessage('');
    });
    const stopped = () => {
      if (state.player !== player || player.video !== video) return;
      clearTimeout(player.stall);
      player.stall = null;
      updatePlayButton(false);
      syncTimeline(player);
      remember(player);
    };
    video.addEventListener('pause', stopped);
    video.addEventListener('ended', stopped);
    const failed = (retry = true) => {
      if (state.player !== player || player.video !== video) return;
      if (video.currentTime > 0) player.resumeAt = video.currentTime;
      remember(player);
      releaseVideo(player);
      if (retry && !player.retriedStreams.has(sourceKey)) {
        player.retriedStreams.add(sourceKey);
        playerMessage('Reconnecting…');
        player.waiting = setTimeout(() => { if (state.player === player) openVideo(player, src); }, 1000);
        return;
      }
      player.failedStreams.add(sourceKey);
      recoverStream(player);
    };
    video.addEventListener('waiting', () => {
      if (video.paused || player.video !== video || player.stall) return;
      player.stall = setTimeout(failed, 14000);
    });
    video.addEventListener('error', failed);
    player.waiting = setTimeout(failed, hlsStream ? 20000 : 11000);
    loadCaptions(player, video, activeStream);
    renderQuality(player);
    if (hlsStream) {
      let nativeAttempted = false;
      const tryNative = () => {
        if (state.player !== player || player.video !== video) return;
        if (player.qualityHeight || nativeAttempted || !video.canPlayType('application/vnd.apple.mpegurl')) {
          failed();
          return;
        }
        nativeAttempted = true;
        if (player.hls) {
          const current = player.hls;
          player.hls = null;
          current.destroy();
        }
        video.src = src;
      };
      loadHls().then(Hls => {
        if (state.player !== player || player.video !== video) return;
        if (!Hls.isSupported()) { tryNative(); return; }
        const hls = new Hls({
          ...(player.item.kind === 'live' ? liveTracks.hlsConfig : {}),
          autoStartLoad: false, preserveManualLevelOnError: true
        });
        player.hls = hls;
        const levelHeight = level => level.height || (hls.levels.length === 1 ? playback.height(activeStream) : 0);
        hls.on(Hls.Events.ERROR, (_, event) => { if (event.fatal && player.hls === hls) tryNative(); });
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (player.hls !== hls) return;
          if (player.qualityHeight) {
            const level = hls.levels.findIndex(option => levelHeight(option) === player.qualityHeight);
            if (level < 0) { failed(false); return; }
            hls.loadLevel = level;
          }
          hls.startLoad();
          renderQuality(player);
          renderLiveTracks(player);
        });
        hls.on(Hls.Events.LEVEL_SWITCHING, (_, level) => {
          if (player.hls !== hls || !player.qualityHeight || levelHeight(level) === player.qualityHeight) return;
          hls.stopLoad();
          // Let the level switch finish unwinding before disposing its HLS instance.
          Promise.resolve().then(() => { if (player.hls === hls) failed(); });
        });
        hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => renderLiveTracks(player));
        hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, () => renderLiveTracks(player));
        hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => renderCaptions(player));
        hls.attachMedia(video);
        hls.loadSource(src);
      }).catch(tryNative);
    } else video.src = src;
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
    closeSubtitleTiming(false);
    ['[data-action="captions"]', '[data-action="subtitle-timing"]', '[data-action="quality"]', '#quality-choices'].forEach(selector => {
      overlay.querySelector(selector).hidden = true;
    });
    playerMessage('Loading YouTube…');
    const element = document.createElement('iframe');
    const params = new URLSearchParams({
      enablejsapi: '1', autoplay: '1', playsinline: '1', rel: '0',
      cc_lang_pref: 'en', cc_load_policy: data.englishCaptions ? '1' : '0',
      origin: location.origin, start: String(Math.floor(resumePoint(player.item)))
    });
    element.src = 'https://www.youtube.com/embed/' + player.item.videoId + '?' + params;
    element.referrerPolicy = 'strict-origin-when-cross-origin';
    element.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    element.allowFullscreen = true;
    element.tabIndex = -1;
    element.title = player.item.title + ' on YouTube';
    player.frame.appendChild(element);
    loadYoutube().then(api => {
      if (state.player !== player) return;
      let ytPlayer;
      const showFallback = () => {
        if (state.player !== player) return;
        clearTimeout(player.waiting);
        updatePlayButton(false);
        playerMessage('The publisher’s embedded stream is unavailable on this device or in this region.');
      };
      ytPlayer = new api.Player(element, {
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
        playerMessage('The embedded player could not load.');
      }
    });
  }

  function cleanupPlayer() {
    const player = state.player;
    if (!player) return;
    remember(player);
    nativeMetadata = nativeRequest = null;
    state.player = null;
    if (overlay.classList.contains('expanded')) collapsePlayer();
    clearInterval(player.timer);
    clearInterval(player.timelineTimer);
    player.chrome.dispose();
    if (player.controller) player.controller.abort();
    releaseVideo(player);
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

  function tabButton() {
    return tabButtons.find(button => button.dataset.tab === state.tab);
  }

  function focusAnchor(element = document.activeElement) {
    return {element, key: actionKey(element), item: element?.matches('.card') ? indexed.get(element.dataset.id) : null,
      top: element ? element.getBoundingClientRect().top : 0};
  }

  function restoreFocus(anchor, scroll = false, options = candidates(), fallback) {
    let target = anchor && anchor.element;
    if (!options.includes(target)) {
      target = anchor && anchor.key && options.filter(element => actionKey(element) === anchor.key)
        .sort((a, b) => Math.abs(a.getBoundingClientRect().top - anchor.top) - Math.abs(b.getBoundingClientRect().top - anchor.top))[0];
    }
    if (!target && anchor && anchor.item) {
      target = options.find(element => element.matches('.card') && sameListing(indexed.get(element.dataset.id), anchor.item));
    }
    target = target || fallback || (state.modal ? options[0] : tabButton() || document.getElementById('addon-input'));
    if (!options.includes(target)) return null;
    focus(target, scroll);
    return target;
  }

  function move(direction) {
    const keyboard = state.keyboard && document.getElementById('keyboard');
    const inside = keyboard && keyboard.contains(document.activeElement);
    const options = inside ? candidates().filter(element => keyboard.contains(element)) : candidates();
    const active = options.includes(document.activeElement) ? document.activeElement : restoreFocus(lastFocus, false, options);
    if (!active) return;
    const tabIndex = tabButtons.indexOf(active);
    if (tabIndex >= 0 && (direction === 'left' || direction === 'right')) {
      focus(tabButtons[tabIndex + (direction === 'right' ? 1 : -1)]);
      return;
    }
    const featuredAction = direction === 'down' && state.tab === 'home' && !state.modal && navbar.contains(active) &&
      browse.querySelector('.hero .primary');
    if (featuredAction) {
      focus(featuredAction);
      return;
    }
    if (direction === 'down' && navbar.contains(active) && !state.modal) {
      const navBottom = navbar.getBoundingClientRect().bottom;
      if (active.getBoundingClientRect().bottom > navBottom - 30 || window.innerWidth > 760) {
        focus(browse.querySelector('#search-input, #keyboard-toggle, .hero .primary, .card, .action'));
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
      const rail = element.closest('.rail, .genre-rail');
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

  function setKeyboard(open, returnFocus) {
    const keys = document.getElementById('keyboard');
    const toggle = document.getElementById('keyboard-toggle');
    if (!keys) return;
    if (open && !state.keyboard) keyboardReturn = focusAnchor();
    state.keyboard = open;
    keys.hidden = !open;
    toggle.setAttribute('aria-pressed', String(open));
    if (open) focus(keys.querySelector('button'));
    else {
      if (returnFocus) focus(returnFocus);
      else restoreFocus(keyboardReturn, true, candidates(), toggle);
      keyboardReturn = null;
    }
  }

  function focusSearchResult() {
    if (!resultFocus || document.activeElement !== resultFocus || state.keyboard || state.modal) return;
    const card = browse.querySelector('#results .card, #category-catalog .card');
    if (card) {
      resultFocus = null;
      focus(card);
    }
  }
  function typeKey(key) {
    const input = document.getElementById(state.tab === 'addons' ? 'addon-input' : 'search-input');
    if (!input) return;
    const next = (key === 'delete' ? input.value.slice(0, -1) : input.value + (key === 'space' ? ' ' : key)).slice(0, input.maxLength);
    input.value = next;
    if (state.tab === 'addons') state.addonInput = next;
    else setTitleQuery(next, false);
  }
  function setTitleQuery(value, now) {
    const view = browseViews[state.tab];
    if (!view) { scheduleSearch(value, now); return; }
    if (view.query !== value) {
      view.query = value;
      resetBrowse(view, now ? 0 : 500);
    } else if (now && !view.loaded) {
      clearTimeout(view.timer);
      loadBrowse(view);
    }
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
    revealControls();
  }
  function revealControls() {
    return Boolean(state.player && state.player.chrome.show());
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
    if (androidClient) return;
    const request = player.requestFullscreen || player.webkitRequestFullscreen;
    if (request) {
      try { Promise.resolve(request.call(player)).catch(() => {}); } catch (_) { /* Keep the viewport fallback. */ }
    }
  }

  function goBack() {
    const keyboard = document.getElementById('keyboard');
    if (!state.modal && keyboard && !keyboard.hidden) {
      setKeyboard(false);
      return true;
    }
    if (state.player && closeSubtitleTiming(true)) { revealControls(); return true; }
    if (state.player && closeLiveMenu(true)) { revealControls(); return true; }
    const quality = state.player && document.getElementById('quality-choices');
    if (quality && !quality.hidden) {
      overlay.querySelector('[data-action="quality"]').click();
      focus(overlay.querySelector('[data-action="quality"]'), false);
    } else if (!androidClient && overlay.classList.contains('expanded')) {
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

  function playerKey(key, repeat) {
    const player = state.player;
    if (!player) return false;
    if (key === 'Menu' || key === 'ContextMenu') return true;
    if (key === 'Captions') {
      const button = overlay.querySelector('[data-action="captions"]');
      if (!repeat && !button.hidden) button.click();
      return true;
    }
    if (!player.control) return false;
    switch (key) {
      case 'MediaFastForward': seekBy(10); return true;
      case 'MediaRewind': seekBy(-10); return true;
      case 'MediaPlayPause': if (!repeat) player.control.toggle(); return true;
      case 'MediaPlay': player.control.play(); return true;
      case 'MediaPause': player.control.pause(); return true;
      default: return false;
    }
  }

  window.ZukiBoxRemote = {
    back: goBack,
    wake: revealControls,
    resumeCatalog: recoverGogoCatalog,
    restoreFocus: () => restoreFocus(lastFocus),
    hasNextProviderEpisode: () => providerSelection && providerSelection.episodes === null ? null : Boolean(followingProviderEpisode()),
    takeNextProviderEpisode() {
      const episode = followingProviderEpisode();
      if (!episode) return null;
      const selection = providerSelection;
      const item = providerEpisodeItem(selection.item, episode);
      const path = providerPath(item);
      if (!path) return null;
      selection.item = item;
      selection.path = path;
      selection.completed = false;
      indexed.set(item.id, item);
      if (selection.episodeFocus) selection.focus = selection.episodeFocus(episode) || selection.focus;
      return {path, resumeAt: embeds.source(item) ? Math.floor(resumePoint(item)) : 0};
    },
    providerProgress,
    providerClosed(useAlternate, position, duration) {
      const selection = providerSelection;
      providerProgress(position, duration, 'progress');
      providerSelection = null;
      const episode = selection?.episodeFocus?.(selection.item.episodeInfo);
      restoreFocus(episode || selection?.focus || lastFocus, true);
      if (useAlternate && selection) {
        openModal('detail', selection.item);
        const options = document.getElementById('title-sources');
        focus(options.querySelector('button:not(.primary)') || options.querySelector('button'), false);
      } else if (state.tab === 'home' && !state.modal) render();
      else if (state.modal) state.refreshOnClose = true;
      if (useAlternate && !selection) reportPlaybackView();
    },
    takeNativeRequest() {
      const request = nativeRequest;
      nativeRequest = null;
      return request;
    },
    takeNativeMetadata() {
      const metadata = nativeMetadata;
      nativeMetadata = null;
      return metadata;
    },
    nativePrepared,
    nativeClosed,
    key(key, repeat) {
      const hidden = revealControls();
      if (playerKey(key, repeat) || hidden && (arrows[key] || key === 'Enter')) return;
      const active = document.activeElement;
      const input = active && active.tagName === 'INPUT';
      const range = input && active.type === 'range';
      if (arrows[key]) {
        if (range && (key === 'ArrowLeft' || key === 'ArrowRight')) {
          seekBy(key === 'ArrowLeft' ? -10 : 10);
        } else if (input && !range && !tvClient && (key === 'ArrowLeft' || key === 'ArrowRight')) {
          const offset = key === 'ArrowLeft' ? -1 : 1;
          const position = Math.max(0, Math.min(active.value.length, active.selectionStart + offset));
          active.setSelectionRange(position, position);
        } else move(arrows[key]);
      } else if (key === 'Enter' && !repeat) {
        if (range && state.player && state.player.control) state.player.control.toggle();
        else if (input && active.id === 'addon-input') addSource();
        else if (input && active.id === 'search-input') setKeyboard(true);
        else if (active && (active.tagName === 'BUTTON' || active.tagName === 'A')) active.click();
        else restoreFocus(lastFocus);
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
    if (tvClient && event.target.id === 'search-input') {
      setKeyboard(true);
      return;
    }
    const button = event.target.closest('[data-action]');
    if (!button) {
      if (event.target === overlay) closeModal(false);
      return;
    }
    const item = button.dataset.id && indexed.get(button.dataset.id);
    switch (button.dataset.action) {
      case 'tab': go(button.dataset.tab); break;
      case 'featured-prev': updateFeatured(-1); break;
      case 'featured-next': updateFeatured(1); break;
      case 'featured-pause':
        featured.paused = !featured.paused;
        button.textContent = featured.paused ? '▶' : 'Ⅱ';
        button.setAttribute('aria-label', featured.paused ? 'Start featured rotation' : 'Pause featured rotation');
        scheduleFeatured();
        break;
      case 'manage-addons': closeModal(true); go('addons'); break;
      case 'home': go('home'); break;
      case 'detail': if (item) openModal('detail', item); break;
      case 'play': if (item) playItem(item); break;
      case 'episodes': if (item && (item.kind === 'collection' || androidClient && (embeds.source(item) || item.gogoanime) || installedAddon(item))) openModal('episodes', item); break;
      case 'next-episode': advanceEpisode(state.player, button); break;
      case 'save': if (item) toggleSave(item); break;
      case 'close': closeModal(false); break;
      case 'help': openModal('help'); break;
      case 'keyboard': setKeyboard(!state.keyboard); break;
      case 'key': typeKey(button.dataset.key); break;
      case 'shift':
        state.keyboardUppercase = !state.keyboardUppercase;
        document.getElementById('keyboard').innerHTML = keyboardKeys(true);
        focus(document.querySelector('[data-action="shift"]'));
        break;
      case 'remove-addon': removeSource(button.dataset.id); break;
      case 'countries': openModal('countries'); break;
      case 'select-country':
        data.country = button.dataset.country;
        state.tvPage = 0;
        persist();
        state.refreshOnClose = true;
        closeModal(false);
        loadChannels();
        break;
      case 'tv-mode':
        if (state.tvMode !== button.dataset.mode) state.tvPage = 0;
        state.tvMode = button.dataset.mode;
        refreshCatalog();
        loadChannels();
        break;
      case 'tv-audio':
        data.tvEnglishOnly = button.dataset.audio === 'only';
        state.tvPage = 0;
        persist();
        refreshCatalog();
        break;
      case 'tv-page':
        state.tvPage += Number(button.dataset.step);
        refreshCatalog();
        focusPage('tv-page', Number(button.dataset.step));
        break;
      case 'filter':
        state.filter = button.dataset.filter;
        state.searchPage = 0;
        renderResults();
        focus(browse.querySelector('[data-filter="' + state.filter + '"]'), false);
        break;
      case 'catalog-genre': {
        const genre = button.dataset.genre;
        browse.querySelectorAll('[data-genre]').forEach(option => option.setAttribute('aria-pressed', String(option === button)));
        const view = browseViews[state.tab];
        if (view && view.genre !== genre) {
          view.genre = genre;
          resetBrowse(view, 0);
        } else if (!view) {
          state.searchGenre = genre;
          state.searchPage = 0;
          renderResults();
        }
        break;
      }
      case 'catalog-sort': {
        const view = browseViews[state.tab];
        if (view.sort === button.dataset.sort) break;
        view.sort = button.dataset.sort;
        view.page = 0;
        browse.querySelectorAll('[data-sort]').forEach(option => option.setAttribute('aria-pressed', String(option === button)));
        if (browseGogoanime(view)) resetBrowse(view, 0);
        else refreshCatalog();
        break;
      }
      case 'catalog-page': turnCatalogPage(Number(button.dataset.step)); break;
      case 'catalog-retry': recoverGogoCatalog(); break;
      case 'search-page':
        state.searchPage += Number(button.dataset.step);
        renderResults();
        focusPage('search-page', Number(button.dataset.step));
        break;
      case 'toggle-play':
        if (state.player && state.player.control) state.player.control.toggle();
        break;
      case 'rewind':
      case 'forward':
        seekBy(button.dataset.action === 'forward' ? 10 : -10);
        break;
      case 'captions':
        if (state.player && state.player.video) {
          if (state.player.item.kind === 'live') toggleLiveMenu(button);
          else {
            data.englishCaptions = !data.englishCaptions;
            persist();
            renderCaptions(state.player);
          }
        }
        break;
      case 'audio': toggleLiveMenu(button); break;
      case 'select-live-track': {
        const menu = document.getElementById('live-track-choices').dataset.menu;
        state.player[menu === 'audio' ? 'liveAudio' : 'liveCaption'] = button.dataset.track;
        closeLiveMenu(true);
        renderLiveTracks(state.player);
        break;
      }
      case 'quality': {
        closeSubtitleTiming(false);
        closeLiveMenu(false);
        const panel = document.getElementById('quality-choices');
        panel.hidden = !panel.hidden;
        button.setAttribute('aria-expanded', String(!panel.hidden));
        if (!panel.hidden) focus(panel.querySelector('[aria-pressed="true"]') || panel.querySelector('button'), false);
        break;
      }
      case 'subtitle-timing': {
        if (closeSubtitleTiming(false)) break;
        closeLiveMenu(false);
        if (!document.getElementById('quality-choices').hidden) overlay.querySelector('[data-action="quality"]').click();
        const panel = document.getElementById('subtitle-timing');
        panel.hidden = false;
        button.setAttribute('aria-expanded', 'true');
        focus(panel.querySelector('[data-action="subtitle-later"]'), false);
        break;
      }
      case 'subtitle-earlier':
      case 'subtitle-later':
      case 'subtitle-slower':
      case 'subtitle-faster':
      case 'subtitle-reset':
        if (state.player) adjustSubtitles(state.player, button.dataset.action);
        break;
      case 'set-quality': chooseQuality(state.player, button.dataset.quality); break;
      case 'skip-intro':
      case 'skip-outro': {
        const player = state.player;
        const marker = player && activeMarker(player, button.dataset.action.slice(5));
        if (marker) {
          player.control.seek(marker.end);
          syncTimeline(player);
          focus(overlay.querySelector('[data-action="toggle-play"]'), false);
        }
        break;
      }
      case 'fullscreen': toggleFullscreen(); break;
    }
    if (state.player) revealControls();
  });
  browse.addEventListener('input', event => {
    if (event.target.id === 'search-input') setTitleQuery(event.target.value, false);
    else if (event.target.id === 'addon-input') state.addonInput = event.target.value;
  });
  browse.addEventListener('submit', event => {
    if (event.target.id === 'addon-form') {
      event.preventDefault();
      addSource();
      return;
    }
    if (event.target.id !== 'search-form') return;
    event.preventDefault();
    if (state.keyboard) setKeyboard(false, event.target.querySelector('button[type="submit"]'));
    if (tvClient && document.activeElement === event.target.querySelector('button[type="submit"]')) resultFocus = document.activeElement;
    setTitleQuery(document.getElementById('search-input').value, true);
    focusSearchResult();
  });
  overlay.addEventListener('pointerdown', event => {
    const player = state.player;
    if (player && event.target === player.seek) player.scrubbing = true;
    if (player) revealControls();
  });
  overlay.addEventListener('input', event => {
    const player = state.player;
    if (!player || !player.control || event.target !== player.seek) return;
    if (player.scrubbing) syncTimeline(player);
    else player.control.seek(Number(player.seek.value));
  });
  function finishScrub() {
    const player = state.player;
    if (!player || !player.control || !player.scrubbing) return;
    player.scrubbing = false;
    player.control.seek(Number(player.seek.value));
    syncTimeline(player);
    revealControls();
  }
  document.addEventListener('pointerup', finishScrub);
  document.addEventListener('pointercancel', finishScrub);
  overlay.addEventListener('pointermove', () => revealControls());
  document.addEventListener('keydown', event => {
    const key = event.key;
    const code = event.keyCode;
    const select = key === 'Enter' || key === 'Accept' || key === 'Select' || code === 13 || code === 23;
    const hidden = revealControls();
    if (playerKey(code === 179 ? 'MediaPlayPause' : key, event.repeat) ||
        hidden && (arrows[key] || arrows[code] || select)) {
      event.preventDefault();
      return;
    }
    const active = document.activeElement;
    const input = active && active.tagName === 'INPUT';
    const range = input && active.type === 'range';
    if (arrows[key] || arrows[code]) {
      const direction = arrows[key] || arrows[code];
      if (input && (range || !tvClient) && (direction === 'left' || direction === 'right')) {
        if (!range) return;
        event.preventDefault();
        seekBy(direction === 'left' ? -10 : 10);
        return;
      }
      event.preventDefault();
      move(direction);
    } else if (key === 'Escape' || key === 'Backspace' && !input || key === 'BrowserBack' || key === 'GoBack' || code === 461 || code === 10009) {
      if (goBack()) event.preventDefault();
    } else if (select) {
      if (tvClient && active && active.id === 'search-input') {
        event.preventDefault();
        if (!event.repeat) setKeyboard(true);
      } else if (range && state.player && state.player.control) {
        event.preventDefault();
        if (!event.repeat) state.player.control.toggle();
      } else if (!input && active && (active.tagName === 'BUTTON' || active.tagName === 'A')) {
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
      if (item || route.modal === 'help' || route.modal === 'countries') openModal(route.modal, item, true);
      return;
    }
    if (state.modal) closeModal(true);
    if (route.zukiboxTab !== state.tab) go(route.zukiboxTab, true);
  });
  window.addEventListener('pagehide', () => remember(state.player));
  document.addEventListener('focusin', event => {
    if (event.target.matches(navQuery) && (!state.modal || overlay.contains(event.target))) lastFocus = focusAnchor(event.target);
  });
  document.addEventListener('visibilitychange', scheduleFeatured);
  document.addEventListener('visibilitychange', recoverGogoCatalog);
  window.addEventListener('online', recoverGogoCatalog);
  browse.addEventListener('focusin', scheduleFeatured);
  browse.addEventListener('focusout', () => setTimeout(scheduleFeatured, 0));

  data.saved.forEach(item => indexed.set(item.id, item));
  const requestedTab = location.hash.slice(1);
  if (savedTabs.includes(requestedTab)) state.tab = requestedTab;
  history.replaceState({zukiboxTab: state.tab}, '', location.href);
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  render();
  if (browseViews[state.tab]) loadBrowse(browseViews[state.tab]);
  else if (state.tab === 'search') scheduleSearch(state.query, true);
  loadFeatured();
  loadLibraries();
  reloadAddons();
  tv.loadRegions().then(() => {
    if (state.tab === 'shows' && !state.modal) {
      render();
      loadChannels();
    }
  });
  const androidApp = location.hostname === 'appassets.androidplatform.net';
  if (androidApp || matchMedia('(min-width: 800px)').matches) {
    restoreFocus();
  }
  if (!androidApp && !window.ZukiBoxBundle && 'serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
