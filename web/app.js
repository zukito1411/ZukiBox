(function () {
  'use strict';

  const catalog = window.ZukiBoxCatalog;
  const addons = window.ZukiBoxAddons;
  const vidsrc = window.ZukiBoxVidSrc;
  const tv = window.ZukiBoxTV;
  const sources = window.ZukiBoxSources;
  const androidClient = location.hostname === 'appassets.androidplatform.net';
  if (androidClient) vidsrc.warmup();
  const browse = document.getElementById('browse');
  const overlay = document.getElementById('overlay');
  const navbar = document.querySelector('.topbar');
  const footer = document.getElementById('footer');
  const announcement = document.getElementById('announcement');
  const storageKey = 'zukibox-tv-v1';
  const savedTabs = ['home', 'movies', 'anime', 'cartoons', 'series', 'shows', 'search', 'saved', 'addons'];
  const indexed = new Map(catalog.titles.map(item => [item.id, item]));
  const colors = [['#31646d','#15282d'],['#78594a','#392324'],['#58577c','#20213a'],['#31683c','#182b23']];
  const navQuery = 'button:not(:disabled), a[href], input:not(:disabled), [tabindex="0"]';
  const data = load();
  const state = {
    tab: 'home', query: '', filter: 'all', results: [], keyboard: false, searchStatus: '', searchBusy: false,
    searchJob: null, searchTimer: null, player: null, returnFocus: null, modal: '', refreshOnClose: false,
    searchCache: new Map(), library: {}, automatic: {}, addonCatalog: [], addonGeneration: 0, addonInput: '',
    builtInSources: [],
    keyboardUppercase: false, installing: false, addonStatus: '',
    tvMode: 'live', tvChannels: {}, tvLoading: new Set()
  };
  const builtInAddons = addons.loadBuiltIns().then(loaded => {
    state.builtInSources = loaded.sources;
    return loaded.metadata;
  });
  let youtubeApi;
  let hlsApi;

  function load() {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || '{}');
      return {
        saved: Array.isArray(stored.saved) ? stored.saved.filter(item => item && item.id && item.title) : [],
        progress: stored.progress && typeof stored.progress === 'object' ? stored.progress : {},
        addons: Array.isArray(stored.addons) ? stored.addons.filter(addon => addon && addon.url && Array.isArray(addon.resources)).slice(0, 8) : [],
        country: /^(?:[A-Z]{2}|device|world)$/.test(stored.country || '') ? stored.country : 'device'
      };
    } catch (_) {
      return {saved: [], progress: {}, addons: [], country: 'device'};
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
    const metadata = [item.year, item.format, item.provider].filter(Boolean).join(' · ');
    return '<button class="card" data-action="detail" data-id="' + esc(item.id) + '" aria-label="' + esc(item.title + ' · ' + metadata) + '">' +
      art(item, false) + '<span class="card-text"><span class="card-title">' + esc(item.title) + '</span><span class="card-meta">' + esc(metadata) + '</span></span></button>';
  }
  function shelf(title, items, tab) {
    if (!items.length) return '';
    return '<section class="shelf"><div class="shelf-head"><h2>' + esc(title) + '</h2>' +
      (tab ? '<button class="text-button" data-action="tab" data-tab="' + esc(tab) + '">View all ' +
        esc(tab === 'series' ? 'series' : catalog.sectionNames[tab].toLowerCase()) + '</button>' : '') +
      '</div><div class="rail">' + items.map(card).join('') + '</div></section>';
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
    return record && record.duration > 0 && record.time > 5 && record.time / record.duration < .96;
  }
  function playButton(item) {
    const playIcon = '<span class="play-icon" aria-hidden="true"></span>';
    if (item.kind === 'collection' || item.vidsrc && item.vidsrc.type === 'tv' && !item.episodeInfo) {
      return action('Episodes', 'episodes', ' primary', item);
    }
    return action(playIcon + (item.kind === 'live' ? 'Watch live' : resumable(item) ? 'Resume' : 'Watch now'), 'play', ' primary', item);
  }
  function installedAddon(item) {
    return item.addon && enabledAddons().find(addon => addon.url === item.addon.url);
  }
  function enabledAddons() {
    return state.builtInSources.concat(data.addons.filter(addon => !state.builtInSources.some(source => source.url === addon.url)));
  }
  function categoryItems(tab) {
    return combinedCatalog().filter(item => item.category === tab);
  }
  function combinedCatalog() {
    const automatic = Object.values(state.automatic).reduce((all, items) => all.concat(items), []);
    const all = state.addonCatalog.concat(automatic, catalog.titles, state.library.movies || [], state.library.cartoons || []);
    return mergeResults(all.filter(item => item.kind !== 'external'));
  }
  function catalogShelves() {
    return shelf('Free movies', categoryItems('movies').slice(0, 18), 'movies') +
      shelf('Free anime', categoryItems('anime').slice(0, 18), 'anime') +
      shelf('Free cartoons', categoryItems('cartoons').slice(0, 18), 'cartoons') +
      shelf('Free TV series', categoryItems('shows').slice(0, 18), 'series');
  }
  function renderHome() {
    const hero = catalog.titles[0];
    const watching = Object.values(data.progress).filter(record => record && record.item && resumable(record.item) && (!record.item.addon || installedAddon(record.item)))
      .sort((a, b) => b.updated - a.updated).map(record => record.item);
    return '<section class="hero"><div class="hero-image"></div><div class="hero-copy">' +
      '<p class="kicker">Featured open film</p><h1>' + esc(hero.title) + '</h1>' +
      metaLine(hero, true) + '<p class="hero-description">' + esc(hero.description) + '</p><div class="actions">' +
      playButton(hero) + action('Details', 'detail', '', hero) + '</div></div></section>' +
      '<div class="shelves">' + shelf('Continue watching', watching.slice(0, 12)) +
      shelf('Open movie library', catalog.titles.filter(item => item.kind === 'archive' || item.kind === 'file').slice(0, 12)) +
      '<div id="home-catalog" class="shelves">' + catalogShelves() + '</div></div>';
  }
  function renderCategory(tab) {
    const category = tab === 'series' ? 'shows' : tab;
    const descriptions = {
      movies: 'Free full-length films from international sources and open movie archives.',
      anime: 'Japanese animation, movies and episodes.',
      cartoons: 'Animated shorts, TV episodes and family favorites.',
      shows: 'Free series, documentaries, and full episodes from around the world.'
    };
    return '<div class="page"><h1 class="page-title">' + (tab === 'series' ? 'TV Series' : catalog.sectionNames[category]) +
      '</h1><p class="page-copy">' + descriptions[category] + '</p><div id="category-catalog">' + categoryGrid(category) + '</div></div>';
  }
  function categoryGrid(tab) {
    const items = categoryItems(tab);
    return items.length ? '<div class="grid">' + items.map(card).join('') + '</div>' :
      '<p class="empty">No free videos are listed for this category right now.</p>';
  }
  function selectedCountry() {
    return data.country === 'device' ? tv.defaultCountry() : data.country;
  }
  function channelsFor(country) {
    const channels = country === 'world' ? Object.values(state.tvChannels).reduce((all, items) => all.concat(items), tv.known(country)) :
      state.tvChannels[country] || tv.known(country);
    return mergeResults(channels.filter(item => item.kind === 'live'));
  }
  function tvCatalog() {
    const country = selectedCountry();
    const live = state.tvMode === 'live';
    const sources = live ? channelsFor(country) : categoryItems('shows').filter(item => tv.showMatches(item, country));
    return '<div class="filters" aria-label="TV views">' +
      '<button data-action="tv-mode" data-mode="live" aria-pressed="' + live + '">Live channels</button>' +
      '<button data-action="tv-mode" data-mode="shows" aria-pressed="' + !live + '">TV shows</button></div>' +
      '<section class="section tv-list"><h2>' + (live ? 'Live channels' : 'Free TV shows') + '</h2>' +
      (sources.length ? '<div class="grid">' + sources.map(card).join('') + '</div>' :
        '<p class="empty">' + (live ? 'No public live channels found for this country.' : 'No free shows listed for this country.') + '</p>') +
      (live && state.tvLoading.has(country) ? '<p class="status" role="status">Checking public live channels…</p>' : '') +
      '</section>';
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
    if (state.tvMode !== 'live' || state.tvChannels[country] || state.tvLoading.has(country)) return;
    state.tvLoading.add(country);
    refreshCatalog();
    addons.limited(signal => tv.load(country, signal), 8000).then(result => {
      state.tvChannels[country] = result;
    }).catch(() => {}).then(() => {
      state.tvLoading.delete(country);
      refreshCatalog();
    });
  }
  function renderSaved() {
    const available = data.saved.filter(item => item.kind !== 'external' && (!item.addon || installedAddon(item)));
    return '<div class="page"><h1 class="page-title">My List</h1><p class="page-copy">Titles saved on this TV or browser.</p>' +
      (available.length ? '<div class="grid">' + available.map(card).join('') + '</div>' :
        '<p class="empty">Open a title and choose Add to My List.</p>' + action('Browse titles', 'home')) + '</div>';
  }
  function keyboardKeys(url) {
    const alphabet = url && !state.keyboardUppercase ? 'abcdefghijklmnopqrstuvwxyz' : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    return (alphabet + '0123456789' + (url ? ':/.-_?&=%+~@#' : '')).split('').map(key =>
      '<button type="button" data-action="key" data-key="' + esc(key) + '">' + esc(key) + '</button>').join('') +
      (url ? '<button class="wide" type="button" data-action="shift">Shift</button>' : '<button class="wide" type="button" data-action="key" data-key="space">Space</button>') +
      '<button class="wide" type="button" data-action="key" data-key="delete">Delete</button>';
  }
  function renderSearch() {
    return '<div class="page"><h1 class="page-title">Search</h1><p class="page-copy">Find free movies, series, anime, cartoons, and live channels.</p>' +
      '<form id="search-form" class="search-box" role="search"><input id="search-input" type="search" maxlength="120" aria-label="Search titles" placeholder="Try Inception, K-drama or horror movies" value="' + esc(state.query) + '" autocomplete="off">' +
      '<button id="keyboard-toggle" class="action" type="button" data-action="keyboard" aria-controls="keyboard" aria-pressed="' + state.keyboard + '">TV keyboard</button>' +
      '<button type="submit" class="action primary">Search</button></form>' +
      '<div id="keyboard" class="keyboard"' + (state.keyboard ? '' : ' hidden') + '>' + keyboardKeys() + '</div>' +
      '<div id="results"></div></div>';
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
  function render() {
    const tabs = navbar.querySelectorAll('.tabs button, .tools button');
    Array.from(tabs).forEach(button => {
      if (button.dataset.tab === state.tab) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    if (state.tab === 'home') browse.innerHTML = renderHome();
    else if (state.tab === 'saved') browse.innerHTML = renderSaved();
    else if (state.tab === 'addons') browse.innerHTML = renderAddons();
    else if (state.tab === 'shows') browse.innerHTML = renderTV();
    else if (state.tab === 'search') {
      browse.innerHTML = renderSearch();
      renderResults();
    } else browse.innerHTML = renderCategory(state.tab);
    wireImages(browse);
  }

  function sourceRank(item) {
    if (item.kind === 'collection') return 4;
    if (item.direct || item.kind === 'archive' || item.kind === 'blender') return 3;
    return item.vidsrc ? 2 : 1;
  }
  function mergeResults(items) {
    const groups = [];
    const titles = new Map();
    const imdb = new Map();
    const sources = items.flatMap(item => item.alternates ? [{...item, alternates: undefined}, ...item.alternates] : [item]);
    sources.forEach(item => {
      const live = item.kind === 'live' || item.kind === 'external' && item.id.startsWith('live-');
      const id = item.vidsrc && item.vidsrc.id || item.addon && item.addon.key;
      const externalId = /^tt\d+$/.test(id) ? id : '';
      const suffix = item.title.match(/\s*\(\s*((?:18|19|20)\d{2})\s*\)\s*$/);
      const title = suffix ? item.title.slice(0, suffix.index) : item.title;
      const year = item.year || (suffix ? suffix[1] : '');
      const key = [catalog.norm(title), item.category, live ? item.country : ''].join('|');
      const matches = titles.get(key) || [];
      let group = imdb.get(externalId) || matches.find(match => (!match.year || !year || match.year === year) &&
        (!match.externalId || !externalId || match.externalId === externalId));
      if (!group) {
        group = {year, externalId, votes: 0, sources: new Map()};
        groups.push(group);
      }
      if (!matches.includes(group)) {
        matches.push(group);
        titles.set(key, matches);
      }
      group.year = group.year || year;
      group.votes = Math.max(group.votes, item.votes || 0);
      if (externalId) {
        group.externalId = externalId;
        imdb.set(externalId, group);
      }
      const source = item.addon ? item.addon.url : item.provider || item.id;
      const current = group.sources.get(source);
      const moreMetadata = item.vidsrc && (!current || !current.country && item.country || !current.genre && item.genre);
      if (!current || sourceRank(item) > sourceRank(current) || moreMetadata) group.sources.set(source, item);
    });
    return groups.map(group => {
      const [first, ...alternates] = Array.from(group.sources.values()).sort((a, b) => sourceRank(b) - sourceRank(a));
      if (!alternates.length || first.kind === 'live' || first.kind === 'external') {
        return group.votes > (first.votes || 0) ? {...first, votes: group.votes} : first;
      }
      const classified = alternates.find(item => item.country && (item.category === 'anime' ||
        item.category === 'cartoons' && (first.category === 'movies' || first.category === 'shows')));
      return Object.assign({}, first, classified && {category: classified.category, country: classified.country},
        {alternates: alternates.slice(0, 4), votes: group.votes});
    });
  }
  function renderResults() {
    const panel = document.getElementById('results');
    if (!panel) return;
    const selected = document.activeElement;
    const focusKey = panel.contains(selected) ? actionKey(selected) : '';
    const category = state.filter;
    const results = state.results.filter(item => category === 'all' || item.category === category);
    const query = state.query.trim();
    const topic = catalog.searchTopic(query);
    const filters = Object.assign({all: 'All'}, catalog.sectionNames);
    const count = results.length;
    panel.innerHTML = '<div class="filters" aria-label="Search categories">' + Object.entries(filters).map(entry =>
      '<button data-action="filter" data-filter="' + esc(entry[0]) + '" aria-pressed="' + (category === entry[0]) + '">' + esc(entry[1]) + '</button>').join('') + '</div>' +
      '<p class="status" role="status">' + esc(state.searchStatus || (topic ? topic.label : query ? '' : 'Search by title, genre, or country.')) + '</p>' +
      (count ? '<div class="grid">' + results.map(card).join('') + '</div>' : (query && !state.searchBusy ?
        '<p class="empty">No free in-app stream found for this search.</p><button class="action" data-action="home">Browse free titles</button>' : ''));
    wireImages(panel);
    if (focusKey) {
      const target = Array.from(panel.querySelectorAll('[data-action]')).find(button => actionKey(button) === focusKey);
      if (target) focus(target, false);
    }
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
    requests.push(builtInAddons.then(metadata => cancelled ? [] : addons.find(enabledAddons(), query, signal, metadata, publish)));
    requests.push(builtInAddons.then(() => cancelled ? [] : addons.findMovieBox(enabledAddons(), query, signal, publish, androidClient)));
    if (androidClient) requests.push(addons.findIndexed(query, signal, builtInAddons, publish));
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
    if (!panel || state.modal) return;
    const current = document.activeElement;
    const key = panel.contains(current) ? actionKey(current) : '';
    const rails = Array.from(panel.querySelectorAll('.rail')).map(rail => rail.scrollLeft);
    panel.innerHTML = state.tab === 'home' ? catalogShelves() : state.tab === 'shows' ? tvCatalog() :
      categoryGrid(state.tab === 'series' ? 'shows' : state.tab);
    Array.from(panel.querySelectorAll('.rail')).forEach((rail, index) => { rail.scrollLeft = rails[index] || 0; });
    wireImages(panel);
    if (key) focus(Array.from(panel.querySelectorAll('[data-action]')).find(node => actionKey(node) === key), false);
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
    ['movies', 'cartoons'].forEach(category => {
      addons.limited(signal => catalog.searchArchive('', signal, category), 8500).then(items => {
        state.library[category] = items;
        refreshCatalog();
      }).catch(() => {});
    });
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
      const enabled = enabledAddons();
      return addons.limited(signal => {
        const requests = [addons.find(enabled, '', signal, metadata, publish),
          addons.findMovieBox(enabled, '', signal, publish, androidClient)];
        if (androidClient) requests.push(addons.findIndexed('', signal, builtInAddons, publish));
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
    else if (tab === 'addons') focus(document.getElementById('addon-input'), false);
    if (tab === 'search' && state.results.length === 0) scheduleSearch(state.query, true);
    if (tab === 'shows') loadChannels();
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
    return [element.dataset.action, element.dataset.id, element.dataset.tab, element.dataset.filter, element.dataset.mode, element.dataset.country].join('|');
  }
  function closeButton() {
    return '<button class="action close" data-action="close" aria-label="Close">Close</button>';
  }
  function showDetail(item) {
    const saved = data.saved.some(existing => existing.id === item.id);
    const alternates = (item.alternates || []).filter(source => !source.addon || installedAddon(source));
    const otherSources = alternates.map(source => {
      indexed.set(source.id, source);
      const episodes = source.kind === 'collection' || source.addon && source.episodeInfo ||
        source.vidsrc && source.vidsrc.type === 'tv';
      return action(esc(source.provider) + (episodes ? ' episodes' : ''), episodes ? 'episodes' : 'play', '', source);
    }).join('');
    overlay.innerHTML = '<section class="dialog detail" role="dialog" aria-modal="true" aria-labelledby="dialog-title">' +
      art(item, true) + '<div class="detail-copy"><div class="dialog-head">' +
      '<div><p class="kicker">' + esc(catalog.sectionNames[item.category]) + '</p><h2 id="dialog-title">' + esc(item.title) + '</h2></div>' + closeButton() + '</div>' +
      metaLine(item, true) + (item.description ? '<p>' + esc(item.description) + '</p>' : '') +
      '<p class="source-label">Source · ' + esc(item.provider) +
      (item.credit ? ' · ' + (https(item.license) ? link(esc(item.credit), item.license, 'license') : esc(item.credit)) : '') + '</p>' +
      '<div class="actions">' + playButton(item) + action(saved ? 'Remove from My List' : 'Add to My List', 'save', '', item) +
      (item.addon && item.episodeInfo && installedAddon(item) ? action('More episodes', 'episodes', '', item) : '') +
      '</div>' + (otherSources ? '<div class="actions" aria-label="Other sources">' + otherSources + '</div>' : '') + '</div></section>';
    wireImages(overlay);
    focus(overlay.querySelector('.actions .primary'), false);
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
    const indexedSource = androidClient && item.vidsrc;
    const provider = installedAddon(item);
    if (!provider && !builtIn && !indexedSource) return;
    overlay.innerHTML = '<section class="dialog help" role="dialog" aria-modal="true" aria-labelledby="dialog-title">' +
      '<div class="dialog-head"><h2 id="dialog-title">' + esc(item.title) + ' episodes</h2>' + closeButton() + '</div>' +
      '<p class="status" role="status">Loading episodes…</p><div class="episode-list"></div></section>';
    const status = overlay.querySelector('.status');
    const list = overlay.querySelector('.episode-list');
    focus(overlay.querySelector('[data-action="close"]'), false);
    const available = builtIn ? Promise.resolve(item.episodes) : indexedSource ? addons.indexedEpisodes(item) : addons.episodes(provider, item);
    available.then(episodes => {
      if (!list.isConnected) return;
      status.textContent = episodes.length ? (builtIn ? '' : 'Select an episode to check its free streams.') :
        'No episodes available.';
      list.innerHTML = episodes.map((episode, index) => '<button class="action" data-episode="' + index + '">' +
        esc([episode.season && 'S' + episode.season, episode.number && 'E' + episode.number, episode.name].filter(Boolean).join(' ') ||
          'Episode ' + (index + 1)) + '</button>').join('');
      list.addEventListener('click', event => {
        const button = event.target.closest('[data-episode]');
        if (!button || list.dataset.checking) return;
        const episode = episodes[Number(button.dataset.episode)];
        list.dataset.checking = 'true';
        status.textContent = builtIn ? 'Loading episode…' : 'Checking free streams…';
        const playback = builtIn ? Promise.resolve(collectionVideo(item, Number(button.dataset.episode))) :
          indexedSource ? vidsrc.watchEpisode(item, episode) : addons.watchEpisode(provider, item, episode);
        playback.then(video => {
          if (!list.isConnected) return;
          indexed.set(video.id, video);
          playItem(video);
        }).catch(error => {
          if (list.isConnected) status.textContent = error.message;
        }).then(() => { delete list.dataset.checking; });
      });
    }).catch(error => { if (list.isConnected) status.textContent = error.message || 'Episodes are unavailable.'; });
  }

  function collectionVideo(collection, index) {
    return Object.assign({}, collection.episodes[index].item, {collectionId: collection.id, episodeIndex: index});
  }

  function playItem(item) {
    if (!item.vidsrc) { openModal('player', item); return; }
    const path = androidClient && vidsrc.playerPath(item);
    if (path) location.assign(path);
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
    const nextEpisode = collection && collection.episodes[item.episodeIndex + 1];
    overlay.innerHTML = '<section class="dialog player-shell" role="dialog" aria-modal="true" aria-labelledby="dialog-title">' +
      '<div class="dialog-head"><div><p class="kicker">' + esc(item.provider) + '</p><h2 id="dialog-title">' + esc(item.title) + '</h2></div>' +
      closeButton() + '</div><div id="player-frame" class="player-frame"></div>' +
      '<div class="actions player-tools">' + action('Play', 'toggle-play', ' primary') +
      (item.kind === 'live' ? '' : action('−10 sec', 'rewind') + action('+10 sec', 'forward')) +
      action('Full screen', 'fullscreen') + (nextEpisode ? action('Next episode', 'next-episode', '', item) : '') +
      '</div><p id="player-message" class="player-message" role="status">Loading video…</p></section>';
    const frame = document.getElementById('player-frame');
    const player = {
      item, frame, control: null, timer: null, waiting: null, triedYoutube: false, video: null, sourceIndex: 0,
      controller: typeof AbortController === 'function' ? new AbortController() : null
    };
    state.player = player;
    focus(overlay.querySelector('[data-action="toggle-play"]'), false);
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
        if (!streams.length && item.streams) streams = item.streams;
        if (!streams.length) {
          playerMessage('This add-on has no compatible stream for this title right now.');
          return;
        }
        player.item = Object.assign({}, item, {streams});
        openVideo(player, streams[0].url);
      }).catch(error => {
        if (state.player === player) playerMessage(error.message || 'This add-on could not be reached.');
      });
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
    if (!player || !player.control || player.item.kind === 'live') return;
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
        script.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.7.4/dist/hls.light.min.js';
        script.integrity = 'sha384-vpNtFjJmrPAaL9LfqByx3MxTVjqrtQ6Ue6UVNnFeghNrhE0uvpydDr3tkTVcBgDz';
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
    clearTimeout(player.waiting);
    const src = https(url);
    if (!src) { playerMessage('This source has no playable video.'); return; }
    const video = document.createElement('video');
    video.setAttribute('playsinline', '');
    video.setAttribute('tabindex', '-1');
    video.preload = 'metadata';
    const activeStream = player.item.streams && player.item.streams[player.sourceIndex];
    const hlsStream = activeStream && activeStream.hls || /\.m3u8(?:[?#]|$)/i.test(src);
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
      if (player.item.kind !== 'live') player.control.seek(resumePoint(player.item));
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
      if (player.hls) {
        player.hls.destroy();
        player.hls = null;
      }
      const sources = player.item.streams;
      if (sources && player.sourceIndex + 1 < sources.length) {
        player.sourceIndex++;
        playerMessage('Trying the next stream…');
        openVideo(player, sources[player.sourceIndex].url);
      } else if (player.item.videoId && !player.triedYoutube) openYoutube(player);
      else {
        updatePlayButton(false);
        playerMessage('This stream could not play on this device.');
      }
    };
    video.addEventListener('error', failed);
    player.waiting = setTimeout(failed, hlsStream ? 20000 : 11000);
    if (hlsStream) {
      let nativeAttempted = false;
      const tryNative = () => {
        if (state.player !== player || player.video !== video) return;
        if (nativeAttempted || !video.canPlayType('application/vnd.apple.mpegurl')) { failed(); return; }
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
        const hls = new Hls();
        player.hls = hls;
        hls.on(Hls.Events.ERROR, (_, event) => { if (event.fatal && player.hls === hls) tryNative(); });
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
    playerMessage('Loading YouTube…');
    const element = document.createElement('iframe');
    const params = new URLSearchParams({
      enablejsapi: '1', autoplay: '1', playsinline: '1', rel: '0',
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
    state.player = null;
    if (overlay.classList.contains('expanded')) collapsePlayer();
    clearInterval(player.timer);
    clearTimeout(player.waiting);
    remember(player);
    if (player.controller) player.controller.abort();
    if (player.hls) player.hls.destroy();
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
      if (active.getBoundingClientRect().bottom > navBottom - 30 || window.innerWidth > 760) {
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
    const input = document.getElementById(state.tab === 'addons' ? 'addon-input' : 'search-input');
    if (!input) return;
    const next = (key === 'delete' ? input.value.slice(0, -1) : input.value + (key === 'space' ? ' ' : key)).slice(0, input.maxLength);
    input.value = next;
    if (state.tab === 'addons') state.addonInput = next;
    else scheduleSearch(next, false);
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
      const input = active && active.tagName === 'INPUT';
      if (arrows[key]) {
        if (input && (key === 'ArrowLeft' || key === 'ArrowRight')) {
          const offset = key === 'ArrowLeft' ? -1 : 1;
          const position = Math.max(0, Math.min(active.value.length, active.selectionStart + offset));
          active.setSelectionRange(position, position);
        } else move(arrows[key]);
      } else if (key === 'Enter' && !repeat) {
        if (input && active.id === 'addon-input') addSource();
        else if (input) scheduleSearch(active.value, true);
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
      case 'manage-addons': closeModal(true); go('addons'); break;
      case 'home': go('home'); break;
      case 'detail': if (item) openModal('detail', item); break;
      case 'play': if (item) playItem(item); break;
      case 'episodes': if (item && (item.kind === 'collection' || androidClient && item.vidsrc || installedAddon(item))) openModal('episodes', item); break;
      case 'next-episode': {
        const playing = state.player && state.player.item;
        const collection = playing && indexed.get(playing.collectionId);
        const position = playing && playing.episodeIndex + 1;
        if (!collection || !collection.episodes[position]) break;
        const next = collectionVideo(collection, position);
        indexed.set(next.id, next);
        history.replaceState({zukiboxTab: state.tab, modal: 'player', itemId: next.id}, '', location.href);
        openModal('player', next, true);
        break;
      }
      case 'save': if (item) toggleSave(item); break;
      case 'close': closeModal(false); break;
      case 'help': openModal('help'); break;
      case 'keyboard': toggleKeyboard(); break;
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
        persist();
        state.refreshOnClose = true;
        closeModal(false);
        loadChannels();
        break;
      case 'tv-mode':
        state.tvMode = button.dataset.mode;
        refreshCatalog();
        loadChannels();
        break;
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
      if (item || route.modal === 'help' || route.modal === 'countries') openModal(route.modal, item, true);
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
    focus(browse.querySelector('.hero .primary') || navbar.querySelector('[aria-current]'), false);
  }
  if (!androidApp && 'serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
