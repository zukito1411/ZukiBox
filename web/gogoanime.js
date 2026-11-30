(function () {
  'use strict';

  const catalog = window.ZukiBoxCatalog;
  const origin = '/gogo-catalog/';
  const slugPattern = /^[a-z0-9-]{1,200}-([1-9][0-9]{0,8})$/;
  const episodePattern = /^(?:0|[1-9][0-9]{0,4})(?:\.[0-9]{1,4})?$/;
  const genres = new Map([
    ['Action', 'action'], ['Adventure', 'adventure'], ['Comedy', 'comedy'], ['Drama', 'drama'],
    ['Fantasy', 'fantasy'], ['Horror', 'horror'], ['Mystery', 'mystery'], ['Romance', 'romance'],
    ['Science Fiction', 'sci-fi'], ['Sport', 'sports'], ['Thriller', 'thriller']
  ]);
  let index;
  let indexRequest;
  let indexExpires = 0;

  function titleText(value) {
    return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 220) : '';
  }

  function title(slug, name, movie, names, genre) {
    const key = typeof slug === 'string' && slugPattern.exec(slug);
    const heading = titleText(name);
    if (!key || !heading || !catalog.isFeatureTitle(heading)) return null;
    return {
      id: 'gogoanime-' + key[1], gogoanime: slug, title: heading, kind: 'gogoanime', category: 'anime',
      provider: 'Gogoanime', format: movie ? 'Anime movie' : 'Anime',
      mediaType: movie ? 'movie' : 'series',
      genres: genre ? ['Animation', genre] : ['Animation'],
      searchTitles: names.map(titleText).filter(Boolean),
      image: 'https://img.gogoanimes.org/poster-sm/w_200/h_267/' + slug + '.webp'
    };
  }

  function loadIndex() {
    if (index && indexExpires > Date.now()) return Promise.resolve(index);
    if (indexRequest) return indexRequest;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    indexRequest = fetch(origin + 'index', {signal: controller.signal}).then(response => {
      if (!response.ok) throw new Error('Gogoanime is unavailable.');
      return response.json();
    }).then(data => {
      if (!Array.isArray(data)) throw new Error('Gogoanime returned an invalid catalog.');
      const items = data.map(row => row && Number.isInteger(row.i) && row.i > 0 && Number.isInteger(row.e) && row.e > 0 &&
        typeof row.s === 'string' && row.s.endsWith('-' + row.i) ?
        title(row.s, row.n, row.m === 1, [row.j].concat(Array.isArray(row.an) ? row.an.slice(0, 12) : [])) : null).filter(Boolean);
      if (!items.length) throw new Error('Gogoanime returned an empty catalog.');
      index = items;
      indexExpires = Date.now() + 15 * 60 * 1000;
      return items;
    }).catch(error => {
      if (!index) throw error;
      indexExpires = Date.now() + 30000;
      return index;
    }).finally(() => {
      clearTimeout(timer);
      indexRequest = null;
    });
    return indexRequest;
  }

  function matching(items, query) {
    if (!query) return items;
    return items.map(item => ({item, score: catalog.match(item, query)})).filter(entry => entry.score)
      .sort((a, b) => b.score - a.score).map(entry => entry.item);
  }

  function canBrowse(genre, query) {
    return !genre || genre === 'Animation' || !query && genres.has(genre);
  }

  function pageOf(items, page, more) {
    return {items, rankings: items.map(item => ({...item, key: item.id})), cursor: {page: page + 1}, more};
  }

  function parsePage(text) {
    const template = document.createElement('template');
    template.innerHTML = text;
    return template.content;
  }

  async function browsePage(genre, query, sort, cursor, signal) {
    const page = cursor.page || 1;
    if (query || sort === 'title' && !genres.has(genre)) {
      const matches = matching(await loadIndex(), query);
      return pageOf(matches.slice((page - 1) * 48, page * 48), page, matches.length > page * 48);
    }
    const section = genres.has(genre) ? 'genre/' + genres.get(genre) : sort === 'newest' ? 'new-season' : 'popular';
    const response = await fetch(origin + section + '/' + page, {signal});
    if (response.status === 404 && page > 1) return pageOf([], page, false);
    if (!response.ok) throw new Error('Gogoanime is unavailable.');

    const list = parsePage(await response.text()).querySelector('main > div > section');
    if (!list) throw new Error('Gogoanime returned an invalid listing.');
    const items = Array.from(list.querySelectorAll('ul > li > a[href^="/watch/"]')).map(link => {
      const path = /^\/watch\/([^/]+)\/$/.exec(link.getAttribute('href'));
      const poster = link.querySelector('img[alt]');
      return path && poster && title(path[1], poster.getAttribute('alt'), /\bMovie\b/.test(link.textContent), [], genre);
    }).filter(Boolean);
    if (!items.length && page === 1) throw new Error('Gogoanime returned an empty listing.');
    const next = list.querySelector('a[href="/' + section + '/page/' + (page + 1) + '/"]');
    return pageOf(items, page, Boolean(next));
  }

  async function find(query, signal) {
    const topic = catalog.searchTopic(query);
    if (topic) {
      if ((topic.category && topic.category !== 'anime') || topic.origin || topic.service || !canBrowse(topic.genre, '')) return [];
      return (await browsePage(topic.genre, '', 'trending', {}, signal)).items;
    }
    const items = await loadIndex();
    return signal && signal.aborted ? [] : matching(items, query).slice(0, 48);
  }

  async function episodeList(item, signal) {
    if (typeof item.gogoanime !== 'string' || !slugPattern.test(item.gogoanime)) throw new Error('This anime could not be found.');
    const response = await fetch(origin + 'episodes/' + item.gogoanime, {signal});
    if (!response.ok) throw new Error('Gogoanime episodes are unavailable right now.');
    const page = parsePage(await response.text());
    const list = page.querySelector('#w-episodes');
    if (!list) throw new Error('Gogoanime episodes are unavailable right now.');
    const numbers = Array.from(list.querySelectorAll('button[data-n]:not(:disabled)'), button => button.dataset.n)
      .filter(number => episodePattern.test(number));
    const episodes = Array.from(new Set(numbers)).sort((a, b) => Number(a) - Number(b)).map(number => ({number}));
    const audio = ['sub', 'dub'].filter(track => page.querySelector('.w-lang[data-lang="' + track + '"]'));
    return {episodes, audio};
  }

  function watchEpisode(item, episode, audio) {
    return {...item, id: item.id.split('-episode-')[0] + '-episode-' + episode.number,
      format: 'Episode ' + episode.number, episodeInfo: episode, gogoAudio: audio};
  }

  function playerPath(item) {
    const number = item.episodeInfo && item.episodeInfo.number;
    if (typeof item.gogoanime !== 'string' || !slugPattern.test(item.gogoanime) || !episodePattern.test(number)) return '';
    return '/player/gogoanime/' + item.gogoanime + '/' + number + '/' + (item.gogoAudio === 'dub' ? 'dub' : 'sub');
  }

  window.ZukiBoxGogoanime = {browsePage, canBrowse, find, episodeList, watchEpisode, playerPath};
})();
