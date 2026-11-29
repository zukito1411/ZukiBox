(function () {
  'use strict';

  const origin = 'https://vidsrc.sh';
  const validId = value => /^tt\d{7,12}$/.test(value);
  const positive = value => Number.isInteger(value) && value > 0 && value <= 99999;
  const ids = new Map();
  const infoCache = new Map();
  const lifetime = 30 * 60 * 1000;

  function request(path, parse, signal) {
    return fetch(origin + path, {signal, credentials: 'omit'}).then(response => {
      if (response.status === 404) return null;
      if (!response.ok) throw new Error('VidSrc is unavailable right now.');
      return response[parse]();
    });
  }

  function timed(task) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    return task(controller.signal).finally(() => clearTimeout(timer));
  }

  function cached(cache, key, load, maxSize) {
    const existing = cache.get(key);
    if (existing && existing.expires > Date.now()) return existing.promise;
    if (!existing && cache.size >= maxSize) cache.delete(cache.keys().next().value);
    const record = {expires: Date.now() + lifetime};
    record.promise = load().catch(error => {
      if (cache.get(key) === record) cache.delete(key);
      throw error;
    });
    cache.set(key, record);
    return record.promise;
  }

  function index(type) {
    return cached(ids, type, () => timed(signal => request('/ids/' + type + '_imdb.txt', 'text', signal))
      .then(body => {
        const entries = (body || '').split(/\s+/).filter(validId);
        if (!entries.length) throw new Error('VidSrc catalog is unavailable.');
        return new Set(entries);
      }), 3);
  }

  function warmup() {
    ['movie', 'tv'].forEach(type => index(type).catch(() => {}));
  }

  function episodeKeys(id) {
    return cached(ids, 'episode', () => timed(signal => request('/ids/eps_imdb.txt', 'text', signal)), 3).then(body => {
      if (!body) return null;
      const pattern = new RegExp('^' + id + '_(\\d+)x(\\d+)$', 'gm');
      const keys = new Set(Array.from(body.matchAll(pattern), match => match[1] + ':' + match[2]));
      return keys.size ? keys : null;
    }).catch(() => null);
  }

  function info(type, id, picked) {
    const path = '/' + type + '/' + id + (picked ? '/' + picked.season + '/' + picked.number : '');
    return cached(infoCache, path, () => timed(signal => request('/info' + path + '.json', 'json', signal)).then(body =>
      body && body.imdb_id === id && Number(body.status_code) === 200 && (!picked ||
        Number(body.season) === picked.season && Number(body.episode) === picked.number) ? body : null), 150);
  }

  function itemFor(title) {
    const series = title.type === 'series';
    return {
      id: 'vidsrc-' + title.key, kind: 'vidsrc', title: title.title, year: title.year,
      searchTitles: title.searchTitles, category: title.category, country: title.country,
      description: title.description, genre: title.genre, genres: title.genres, image: title.image, background: title.background,
      dramaSeries: title.dramaSeries, votes: title.votes, service: title.service,
      provider: 'VidSrc', format: series ? 'Series' : 'Movie',
      vidsrc: {id: title.key, type: series ? 'tv' : 'movie'}
    };
  }

  function match(entries, signal) {
    const checked = new Set();
    const picks = entries.filter(entry => {
      if (!validId(entry.key) || !['movie', 'series'].includes(entry.type) || checked.has(entry.key)) return false;
      checked.add(entry.key);
      return true;
    });
    return Promise.all(['movie', 'series'].map(type => {
      const group = picks.filter(entry => entry.type === type);
      if (!group.length || signal && signal.aborted) return [];
      const providerType = type === 'series' ? 'tv' : 'movie';
      return index(providerType).then(set => group.filter(entry => set.has(entry.key))).catch(() =>
        Promise.all(group.slice(0, 8).map(entry => info(providerType, entry.key)
          .then(data => data ? entry : null).catch(() => null))).then(found => found.filter(Boolean)));
    })).then(batches => signal && signal.aborted ? [] : batches.flat().map(itemFor));
  }

  function episodes(item, metadata) {
    if (!item.vidsrc || item.vidsrc.type !== 'tv' || !validId(item.vidsrc.id)) return Promise.resolve([]);
    const id = item.vidsrc.id;
    return Promise.all([info('tv', id), metadata]).then(([data, names]) => {
      if (!data || !Array.isArray(data.seasons)) return [];
      const episodeNames = new Map(names.map(picked => [picked.season + ':' + picked.number, picked]));
      const seasons = data.seasons.slice(0, 100).filter(Boolean).filter(({season, first_episode, last_episode}) =>
        positive(season) && positive(first_episode) && positive(last_episode) && last_episode >= first_episode &&
        last_episode - first_episode < 2000);
      const complete = season => season.episodes === season.last_episode - season.first_episode + 1;
      const exact = seasons.every(complete) ? Promise.resolve(null) : episodeKeys(id);
      return exact.then(keys => seasons.flatMap(record => {
        const {season, first_episode, last_episode} = record;
        const verified = complete(record) || !keys;
        const range = [];
        for (let number = first_episode; number <= last_episode; number++) {
          const key = season + ':' + number;
          if (verified || keys.has(key)) {
            range.push({id: id + ':' + key, season, number, name: (episodeNames.get(key) || {}).name});
          }
        }
        return range;
      }).sort((a, b) => a.season - b.season || a.number - b.number));
    });
  }

  function episodeItem(item, picked) {
    return {...item, id: 'vidsrc-' + picked.id, format: 'S' + picked.season + ' E' + picked.number, episodeInfo: picked};
  }

  function watchEpisode(item, picked) {
    const id = item.vidsrc.id;
    if (!validId(id) || !positive(picked.season) || !positive(picked.number)) {
      return Promise.reject(new Error('This episode has an invalid ID.'));
    }
    return info('tv', id, picked).then(data => {
      if (!data) throw new Error('VidSrc doesn’t have this episode. Try another episode or source.');
      return episodeItem(item, picked);
    });
  }

  function playerPath(item) {
    const source = item.vidsrc;
    if (!source || !validId(source.id)) return '';
    if (source.type === 'movie') return '/player/movie/' + source.id;
    const picked = item.episodeInfo;
    if (source.type === 'tv' && picked && positive(picked.season) && positive(picked.number)) {
      return '/player/tv/' + source.id + '/' + picked.season + '/' + picked.number;
    }
    return '';
  }

  window.ZukiBoxVidSrc = {warmup, match, episodes, watchEpisode, episodeItem, playerPath};
})();
