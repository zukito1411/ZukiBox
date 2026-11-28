(function () {
  'use strict';

  const catalog = window.ZukiBoxCatalog;
  const cinema = 'https://v3-cinemeta.strem.io';
  const addonTypes = ['movie', 'series', 'anime', 'tv', 'channel'];
  const describe = (value, length) => String(value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, length);
  const values = list => Array.isArray(list) ? list : [];
  const segment = value => encodeURIComponent(value).replace(/%3A/g, ':');
  const has = (values, value) => !values.length || values.includes(value);

  function https(raw) {
    try {
      const url = new URL(raw);
      return url.protocol === 'https:' && !url.username && !url.password ? url : null;
    } catch (_) { return null; }
  }
  function manifestAddress(input) {
    const url = https(input.trim().replace(/^stremio:\/\//i, 'https://'));
    if (!url) throw new Error('Enter an HTTPS manifest URL.');
    url.hash = '';
    if (!/\/manifest\.json$/i.test(url.pathname)) {
      if (/\.json$/i.test(url.pathname)) throw new Error('Use the add-on’s manifest.json URL.');
      url.pathname = url.pathname.replace(/\/+$/, '') + '/manifest.json';
    }
    return url.href;
  }
  function endpoint(addon, resource, type, id, extra) {
    const url = new URL(addon.url);
    const path = [resource, segment(type), segment(id)];
    if (extra) path.push(extra);
    url.pathname = url.pathname.replace(/manifest\.json$/i, '') + path.join('/') + '.json';
    return url.href;
  }
  function getJson(url, signal) {
    return fetch(url, {signal, credentials: 'omit', headers: {Accept: 'application/json'}}).then(response => {
      if (!response.ok) throw new Error('Source responded with HTTP ' + response.status + '.');
      return response.json();
    });
  }
  function limited(load, milliseconds) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        if (controller) controller.abort();
        reject(new Error('The source took too long to respond.'));
      }, milliseconds);
    });
    return Promise.race([load(controller && controller.signal || undefined), timeout]).then(value => {
      clearTimeout(timer);
      return value;
    }, error => {
      clearTimeout(timer);
      throw error;
    });
  }
  function install(input) {
    return Promise.resolve().then(() => {
      const url = manifestAddress(input);
      return limited(signal => getJson(url, signal), 8500).catch(error => {
        if (error instanceof TypeError) throw new Error('The manifest could not be reached. Check HTTPS and cross-origin access.');
        throw error;
      }).then(manifest => {
        if (!manifest || !describe(manifest.id, 160) || !describe(manifest.name, 120)) {
          throw new Error('This URL did not return a Stremio add-on manifest.');
        }
        const types = values(manifest.types).filter(type => addonTypes.includes(type));
        const prefixes = values(manifest.idPrefixes).filter(prefix => typeof prefix === 'string');
        const resources = values(manifest.resources).map(resource => {
          if (typeof resource === 'string') return {name: resource, types, prefixes};
          if (!resource || typeof resource !== 'object') return {};
          return {
            name: resource.name,
            types: Array.isArray(resource.types) ? resource.types.filter(type => addonTypes.includes(type)) : types,
            prefixes: Array.isArray(resource.idPrefixes) ? resource.idPrefixes.filter(prefix => typeof prefix === 'string') : prefixes
          };
        }).filter(resource => ['catalog', 'meta', 'stream'].includes(resource.name) && resource.types.length);
        if (manifest.behaviorHints && manifest.behaviorHints.configurationRequired) {
          throw new Error('Configure this add-on with its provider first, then use the configured URL.');
        }
        if (!resources.some(resource => resource.name === 'stream')) {
          throw new Error('This add-on does not offer a video stream resource.');
        }
        const catalogs = values(manifest.catalogs).filter(entry => entry && addonTypes.includes(entry.type) &&
          typeof entry.id === 'string' && entry.id.length > 0 && entry.id.length <= 140).slice(0, 12).map(entry => ({
          type: entry.type, id: entry.id,
          extra: values(entry.extra).filter(value => value && typeof value.name === 'string').map(value => ({name: value.name, required: value.isRequired === true}))
        }));
        return {url, id: describe(manifest.id, 160), name: describe(manifest.name, 120),
          description: describe(manifest.description, 210), catalogs, resources};
      });
    });
  }

  function supports(addon, resource, type, id) {
    return addon.resources.some(entry => entry.name === resource && has(entry.types, type) &&
      (!entry.prefixes.length || entry.prefixes.some(prefix => id.startsWith(prefix))));
  }
  function categoryFor(type, item) {
    const genres = values(item.genres).join(' ') + ' ' + String(item.genre || '');
    if (type === 'anime' || /^kitsu:/i.test(item.id) || /\banime\b|\b(japan|japanese)\b/i.test(genres + ' ' + (item.country || '')) &&
        /\banim(?:e|ation|ated)\b/i.test(genres)) return 'anime';
    if (/\banimation\b|\bcartoon\b/i.test(genres)) return 'cartoons';
    return type === 'movie' ? 'movies' : 'shows';
  }
  function asTitle(item, type) {
    if (!item || typeof item.id !== 'string' || !item.id || item.id.length > 160 || !describe(item.name, 150)) return null;
    const year = String(item.releaseInfo || item.year || '').match(/\b\d{4}\b/);
    return {
      key: item.id, type, title: describe(item.name, 150), year: year ? year[0] : '',
      category: categoryFor(type, item), country: describe(item.country, 100), image: item.poster || item.background,
      description: describe(item.description, 520), genre: values(item.genres || item.genre).slice(0, 3).map(value => describe(value, 35)).join(' · '),
      videos: values(item.videos).slice(0, 600)
    };
  }
  function directStreams(data) {
    return values(data && data.streams).reduce((items, stream) => {
      if (!stream || !stream.url || stream.behaviorHints && (stream.behaviorHints.notWebReady || stream.behaviorHints.proxyHeaders)) return items;
      const url = https(stream.url);
      if (!url || /\.(?:html?|php|torrent|zip|rar|mkv|avi|mpd)$/i.test(url.pathname)) return items;
      if (items.some(item => item.url === url.href)) return items;
      items.push({url: url.href, label: describe(stream.name || stream.title || stream.description, 80)});
      return items;
    }, []).slice(0, 5);
  }
  function stream(addon, type, id, signal) {
    if (!supports(addon, 'stream', type, id)) return Promise.resolve([]);
    return getJson(endpoint(addon, 'stream', type, id), signal).then(directStreams).catch(() => []);
  }
  function episode(video) {
    if (!video || typeof video.id !== 'string' || !video.id) return null;
    if (video.available === false || video.released && Date.parse(video.released) > Date.now()) return null;
    return {id: video.id, season: Number(video.season || 0), number: Number(video.episode || 0),
      name: describe(video.title || video.name, 115)};
  }
  function loadEpisodes(addon, item, signal) {
    const fromVideos = videos => values(videos).map(episode).filter(Boolean);
    if (item.videos && item.videos.length) return Promise.resolve(fromVideos(item.videos));
    const fetches = [];
    if (supports(addon, 'meta', item.type, item.key)) fetches.push(endpoint(addon, 'meta', item.type, item.key));
    if (/^tt\d+$/.test(item.key) && item.type === 'series') fetches.push(cinema + '/meta/series/' + item.key + '.json');
    function next(index) {
      if (index >= fetches.length) return Promise.resolve([]);
      return getJson(fetches[index], signal).then(data => fromVideos(data && data.meta && data.meta.videos)).catch(() => [])
        .then(videos => videos.length ? videos : next(index + 1));
    }
    return next(0);
  }
  function watchItem(addon, source, episodeInfo, streams) {
    const suffix = episodeInfo ? ':' + episodeInfo.id : '';
    const format = episodeInfo && episodeInfo.season && episodeInfo.number ? 'S' + episodeInfo.season + ' E' + episodeInfo.number :
      source.type === 'movie' ? 'Movie' : source.type === 'series' ? 'Episode' : 'Video';
    return {
      id: 'addon-' + addon.id + '-' + source.key + suffix, kind: 'file', title: source.title, year: source.year,
      category: source.category, country: source.country, description: source.description, genre: source.genre, image: source.image,
      provider: addon.name, format, direct: streams[0].url, streams, addon: {url: addon.url, type: source.type, key: source.key},
      episodeInfo: episodeInfo || null
    };
  }
  function resolveEntry(addon, entry, signal) {
    const series = entry.type === 'series' || entry.type === 'anime';
    const videos = values(entry.videos).map(episode).filter(Boolean);
    const first = videos.find(video => video.season > 0 && video.number > 0) || videos[0];
    const probe = first || (series && /^(?:tt\d+|kitsu:\d+)$/.test(entry.key) ? {
      id: entry.key + (/^kitsu:/.test(entry.key) ? ':1' : ':1:1'), season: 1, number: 1
    } : null);
    function fromEpisodes() {
      if (first) return Promise.resolve(null);
      return loadEpisodes(addon, entry, signal).then(episodes => {
        const picked = episodes.find(video => video.season > 0 && video.number > 0 && (!probe || video.id !== probe.id)) ||
          episodes.find(video => !probe || video.id !== probe.id);
        return picked ? stream(addon, entry.type, picked.id, signal)
          .then(found => found.length ? watchItem(addon, entry, picked, found) : null) : null;
      });
    }
    return stream(addon, entry.type, probe ? probe.id : entry.key, signal).then(streams => {
      if (streams.length) return watchItem(addon, entry, probe, streams);
      if (!series) return null;
      if (probe) {
        return stream(addon, entry.type, entry.key, signal).then(direct => direct.length ? watchItem(addon, entry, null, direct) : fromEpisodes());
      }
      return fromEpisodes();
    });
  }

  function catalogEntries(addon, query, signal) {
    const preferred = addon.catalogs.filter(entry =>
      entry.extra.some(extra => extra.name === 'search') && !entry.extra.some(extra => extra.required && extra.name !== 'search'));
    const browseable = addon.catalogs.filter(entry => !entry.extra.some(extra => extra.required));
    const specs = query ? preferred.concat(browseable.filter(entry => !preferred.includes(entry))) : browseable;
    return Promise.all(specs.slice(0, 3).map(entry =>
      getJson(endpoint(addon, 'catalog', entry.type, entry.id, query && preferred.includes(entry) ? 'search=' + encodeURIComponent(query) : ''), signal)
        .then(data => values(data && data.metas).map(item => asTitle(item, entry.type)).filter(Boolean))
        .catch(() => [])
    )).then(batches => batches.reduce((all, items) => all.concat(items), []).filter(item => !query || catalog.match(item, query)));
  }

  function searchMetadata(addons, query, signal) {
    const kinds = ['movie', 'series'].filter(type => addons.some(addon => supports(addon, 'stream', type, 'tt0000000')));
    return Promise.all(kinds.map(type =>
      getJson(cinema + '/catalog/' + type + '/top/search=' + encodeURIComponent(query) + '.json', signal)
        .then(data => values(data && data.metas).slice(0, 10).map(item => asTitle(item, type)).filter(item => item && catalog.match(item, query)))
        .catch(() => [])
    )).then(pages => pages.reduce((all, page) => all.concat(page), []));
  }
  function resolved(addon, candidates, signal, limit) {
    const seen = new Set();
    const picks = candidates.filter(item => {
      const key = item.type + '/' + item.key;
      if (seen.has(key) || !supports(addon, 'stream', item.type, item.key)) return false;
      seen.add(key);
      return true;
    }).slice(0, limit);
    const groups = [];
    for (let index = 0; index < picks.length; index += 3) groups.push(picks.slice(index, index + 3));
    return groups.reduce((ongoing, group) => ongoing.then(items => {
      if (signal && signal.aborted) return items;
      return Promise.all(group.map(entry => resolveEntry(addon, entry, signal).catch(() => null)))
        .then(page => items.concat(page.filter(Boolean)));
    }), Promise.resolve([]));
  }

  function find(addons, query, signal) {
    const reference = query ? searchMetadata(addons, query, signal) : Promise.resolve([]);
    return Promise.all(addons.map(addon => Promise.all([catalogEntries(addon, query, signal), reference])
      .then(([entries, fallback]) => {
        const candidates = entries.concat(fallback).sort((a, b) => catalog.match(b, query) - catalog.match(a, query));
        return resolved(addon, candidates, signal, query ? 9 : 7);
      })
    )).then(pages => pages.reduce((all, page) => all.concat(page), []));
  }
  function episodes(addon, item) {
    return limited(signal => loadEpisodes(addon, item.addon, signal), 8500);
  }
  function watchEpisode(addon, item, picked) {
    return limited(signal => stream(addon, item.addon.type, picked.id, signal), 8500).then(streams => {
      if (!streams.length) throw new Error('This add-on has no compatible free stream for this episode.');
      return watchItem(addon, Object.assign({key: item.addon.key, type: item.addon.type}, item), picked, streams);
    });
  }
  function refreshStreams(addon, item) {
    const id = item.episodeInfo ? item.episodeInfo.id : item.addon.key;
    return limited(signal => stream(addon, item.addon.type, id, signal), 7000);
  }
  window.ZukiBoxAddons = {install, find, episodes, watchEpisode, refreshStreams, limited};
})();
