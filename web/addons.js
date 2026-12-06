(function () {
  'use strict';

  const catalog = window.ZukiBoxCatalog;
  const vidsrc = window.ZukiBoxVidSrc;
  const embeds = window.ZukiBoxEmbedSources;
  const cinema = 'https://v3-cinemeta.strem.io';
  const imdbTypes = ['movie', 'series'];
  const movieBoxHome = 'https://h5-api.aoneroom.com/wefeed-h5api-bff/home?host=moviebox.ph';
  const addonTypes = ['movie', 'series', 'anime', 'tv', 'channel'];
  const builtinManifests = [
    {url: 'https://hd.plavio.site/manifest.json', id: 'community.plaviohd'},
    {url: 'https://animee.stravo.site/local:org/manifest.json', id: 'org.fayallc.animee.1',
      catalogs: ['country_Japan', 'country_Korea', 'country_China', 'sort_Hottest']},
    {url: 'https://stremio-animepahe.tsz1da2a.workers.dev/manifest.json', id: 'org.stremio.animepahe'},
    {url: 'https://catalog.nuvio.tv/manifest.json', id: 'com.nuvio.tmdb.catalogs',
      metadata: true, catalogs: ['popular-movies', 'popular-series', 'international-cinema', 'international-series',
        'movies-by-language', 'series-by-language', 'netflix-movies', 'netflix-series']}
  ];
  const hdhub = {
    url: 'https://hdhub.thevolecitor.qzz.io/eyJ0b3Jib3giOiJ1bnNldCIsInF1YWxpdGllcyI6IjIxNjBwLDEwODBwLDcyMHAiLCJzb3J0IjoiZGVzYyJ9/manifest.json',
    id: 'com.stremio.HdHub', name: 'HdHub', catalogs: [],
    resources: [{name: 'stream', types: imdbTypes, prefixes: ['tt', 'tmdb:', 'kitsu:']}]
  };
  const supplementalManifests = [
    {url: 'https://7a82163c306e-stremio-netflix-catalog-addon.baby-beamup.club/manifest.json',
      id: 'pw.ers.netflix-catalog', metadata: true, catalogs: ['nfx', 'dnp', 'hbm', 'amp', 'atp']},
    {url: 'https://uss.ezerche.com/manifest.json', subtitlesOnly: true}
  ];
  const serviceIds = {nfx: 'netflix', dnp: 'disney-plus', hbm: 'hbo-max', amp: 'prime-video', atp: 'apple-tv-plus'};
  const describe = (value, length) => String(value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, length);
  const values = list => Array.isArray(list) ? list : [];
  const segment = value => encodeURIComponent(value).replace(/%3A/g, ':');
  const has = (values, value) => !values.length || values.includes(value);
  let movieBoxCatalog;
  let movieBoxExpires = 0;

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
  function install(input, metadata, timeout) {
    return Promise.resolve().then(() => {
      const url = manifestAddress(input);
      return limited(signal => getJson(url, signal), timeout || 8500).catch(error => {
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
        }).filter(resource => ['catalog', 'meta', 'stream', 'subtitles'].includes(resource.name) && resource.types.length);
        if (manifest.behaviorHints && manifest.behaviorHints.configurationRequired) {
          throw new Error('Configure this add-on with its provider first, then use the configured URL.');
        }
        const catalogs = values(manifest.catalogs).filter(entry => entry && addonTypes.includes(entry.type) &&
          typeof entry.id === 'string' && entry.id.length > 0 && entry.id.length <= 140).slice(0, metadata ? 32 : 12).map(entry => ({
          type: entry.type, id: entry.id,
          extra: values(entry.extra).filter(value => value && typeof value.name === 'string').map(value => ({
            name: value.name, required: value.isRequired === true,
            options: values(value.options).filter(option => typeof option === 'string' && option.length <= 90).slice(0, 80)
          }))
        }));
        const streams = resources.some(resource => resource.name === 'stream');
        if (!streams && !catalogs.length && !resources.some(resource => resource.name === 'subtitles')) {
          throw new Error('This add-on has no usable catalogs, streams, or subtitles.');
        }
        return {url, id: describe(manifest.id, 160), name: describe(manifest.name, 120),
          description: describe(manifest.description, 210), catalogs, resources, metadataOnly: !streams && Boolean(catalogs.length)};
      });
    });
  }

  function loadManifests(manifests, timeout) {
    return Promise.all(manifests.map(spec => install(spec.url, spec.metadata, timeout).then(addon => {
      if (spec.id && addon.id !== spec.id) return null;
      if (spec.subtitlesOnly && !offers(addon, 'subtitles')) return null;
      if (spec.subtitlesOnly) addon.resources = addon.resources.filter(resource => resource.name === 'subtitles');
      if (spec.catalogs) addon.catalogs = spec.catalogs.flatMap(id => addon.catalogs.filter(entry => entry.id === id));
      return addon;
    }).catch(() => null))).then(loaded => {
      const ready = loaded.filter(Boolean);
      return {
        sources: ready.filter(addon => offers(addon, 'stream')),
        metadata: ready.filter(addon => addon.metadataOnly),
        subtitles: ready.filter(addon => offers(addon, 'subtitles'))
      };
    });
  }
  const loadBuiltIns = () => loadManifests(builtinManifests);
  const loadSupplemental = () => loadManifests(supplementalManifests, 6000);
  const offers = (addon, name) => addon && addon.resources.some(resource => resource.name === name);

  function supports(addon, resource, type, id) {
    return addon.resources.some(entry => entry.name === resource && has(entry.types, type) &&
      (!entry.prefixes.length || entry.prefixes.some(prefix => id.startsWith(prefix))));
  }
  function categoryFor(type, item, addon) {
    const genres = values(item.genres).join(' ') + ' ' + String(item.genre || '');
    if (type === 'anime' || addon && addon.id === 'org.stremio.animepahe' ||
        /^(?:kitsu|mal|anilist):/i.test(item.id) || /\banime\b/i.test(genres) ||
        /\b(jp|japan|japanese)\b/i.test(genres + ' ' + (item.country || '')) && /\banim(?:ation|ated)\b/i.test(genres)) return 'anime';
    if (/\banimation\b|\bcartoon\b/i.test(genres)) return 'cartoons';
    return type === 'movie' ? 'movies' : 'shows';
  }
  function asTitle(item, type, addon) {
    if (!item || typeof item.id !== 'string' || !item.id || item.id.length > 160 || !describe(item.name, 150)) return null;
    if (addonTypes.includes(item.type)) type = item.type;
    const year = String(item.releaseInfo || item.year || '').match(/\b\d{4}\b/);
    const title = describe(item.name, 150);
    if (!catalog.isFeatureTitle(title)) return null;
    const searchTitles = [item.originalTitle, item.originalName, item.original_title, item.original_name]
      .concat(values(item.alternativeTitles), values(item.alternative_titles))
      .filter(name => typeof name === 'string' && name.length <= 150).slice(0, 12);
    const genres = (Array.isArray(item.genres) ? item.genres : Array.isArray(item.genre) ? item.genre : String(item.genre || '').split(','))
      .slice(0, 12).map(value => describe(value, 40)).filter(Boolean);
    const ratings = item.app_extras && item.app_extras.ratings;
    const votes = Number(ratings && ratings.imdb && ratings.imdb.votes);
    return {
      key: item.id, type, title, searchTitles, year: year ? year[0] : '',
      category: categoryFor(type, item, addon), country: describe(item.country, 100), image: item.poster || item.background,
      background: item.background,
      description: describe(item.description, 520), genres, genre: genres.slice(0, 3).join(' · '),
      votes: Number.isFinite(votes) && votes > 0 ? votes : 0, videos: values(item.videos).slice(0, 600)
    };
  }
  function nativeFile(url) {
    return url && url.origin === 'https://pixeldrain.dev' && /^\/api\/file\/[A-Za-z0-9]{8,32}$/.test(url.pathname) &&
      /^(?:|\?download(?:=(?:1|true))?)$/.test(url.search) && !url.hash;
  }
  function directStreams(data, hdhub) {
    return values(data && data.streams).reduce((items, stream) => {
      if (!stream || !stream.url || stream.behaviorHints && stream.behaviorHints.proxyHeaders) return items;
      const url = https(stream.url);
      const hints = stream.behaviorHints || {};
      const filename = hints.filename || '';
      const text = [stream.name, stream.title, stream.description].join(' ');
      const native = Boolean(hdhub && typeof location !== 'undefined' && location.hostname === 'appassets.androidplatform.net' && nativeFile(url));
      const probe = Boolean(hdhub && url && url.hostname === 'hdhub.thevolecitor.qzz.io' && /\.m3u8$/i.test(url.pathname));
      if (!url || !native && !probe && (hints.notWebReady || hdhub ||
          /\.(?:html?|php|torrent|zip|rar|mkv|avi|mpd)$/i.test(url.pathname) || /\.mkv$/i.test(filename)) ||
          /\b(?:you must sign in|sign in to continue|go premium|upgrade to premium|configure this add-on|no streams found)\b/i.test(text)) return items;
      if (items.some(item => item.url === url.href)) return items;
      const audioLanguages = values(stream.audioLanguages).concat(stream.audioLanguage || [])
        .filter(language => typeof language === 'string' && language.trim().length > 0 && language.length <= 30).slice(0, 5);
      items.push({url: url.href, label: describe(stream.title || stream.name || stream.description, 80),
        audioLanguages, native, details: hdhub ? describe(text, 250) : '', filename: describe(filename, 250),
        priority: /\.(?:m3u8|mp4|webm)$/i.test(url.pathname) ? 1 : 0,
        subtitles: values(stream.subtitles).slice(0, 30).filter(item => item && typeof item.url === 'string').map(item =>
          ({url: item.url, lang: item.lang || item.language, label: item.label,
            subtitleFileName: describe(item.subtitleFileName, 250), releaseFormat: describe(item.releaseFormat, 100)}))});
      return items;
    }, []).sort((a, b) => b.priority - a.priority).map(({priority, ...item}) => item);
  }
  function verifyHdhub(streams, signal) {
    return Promise.all(streams.map(source => fetch(source.url, {
      signal, credentials: 'omit', redirect: 'error', headers: source.native ? {Range: 'bytes=0-63'} : {}
    }).then(async response => {
      if (source.native) {
        const type = (response.headers.get('Content-Type') || '').toLowerCase();
        const length = Number(response.headers.get('Content-Length'));
        if (response.status !== 206 || length < 4 || length > 1024 || !/^video\/(?:x-)?matroska\b/.test(type)) {
          if (response.body) await response.body.cancel();
          return null;
        }
        const bytes = new Uint8Array(await response.arrayBuffer());
        return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3 ? source : null;
      }
      const type = (response.headers.get('Content-Type') || '').toLowerCase();
      if (!response.ok || !/(?:mpegurl|vnd\.apple\.mpegurl)/.test(type)) {
        if (response.body) await response.body.cancel();
        return null;
      }
      return (await response.text()).startsWith('#EXTM3U') ? {...source, hls: true} : null;
    }).catch(() => null))).then(items => items.filter(Boolean));
  }
  function verifyPlavioMedia(streams, signal, includeFallbacks) {
    const typed = streams.filter(source => /\.(?:m3u8|mp4|m4v|webm)$/i.test(new URL(source.url).pathname));
    if (typed.length && !includeFallbacks) return Promise.resolve(typed);
    const opaque = streams.filter(source => !typed.includes(source)).slice(0, 4);
    return Promise.all(opaque.map(source => fetch(source.url, {
      signal, credentials: 'omit', headers: {Range: 'bytes=0-31'}
    }).then(response => {
      const mime = (response.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
      if (response.body) response.body.cancel().catch(() => {});
      if (!response.ok) return null;
      if (/^(?:application|audio)\/(?:vnd\.apple\.mpegurl|x-mpegurl|mpegurl)$/.test(mime)) return Object.assign({}, source, {hls: true});
      return /^video\/(?:mp4|webm)$/.test(mime) ? source : null;
    }).catch(() => null))).then(checked => typed.concat(checked.filter(Boolean)));
  }
  function stream(addon, type, id, signal, includeFallbacks) {
    if (!supports(addon, 'stream', type, id)) return Promise.resolve([]);
    const hdhub = addon.id === 'com.stremio.HdHub' && new URL(addon.url).hostname === 'hdhub.thevolecitor.qzz.io';
    return getJson(endpoint(addon, 'stream', type, id), signal).then(data => directStreams(data, hdhub))
      .then(streams => hdhub ? verifyHdhub(streams, signal) :
        addon.id === 'community.plaviohd' ? verifyPlavioMedia(streams, signal, includeFallbacks) : streams).catch(() => []);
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
    const live = source.type === 'tv' || source.type === 'channel';
    const format = episodeInfo && episodeInfo.season && episodeInfo.number ? 'S' + episodeInfo.season + ' E' + episodeInfo.number :
      live ? 'Live' : source.type === 'movie' ? 'Movie' : source.type === 'series' ? 'Episode' : 'Video';
    return {
      id: 'addon-' + addon.id + '-' + source.key + suffix, kind: live ? 'live' : 'file', title: source.title, year: source.year,
      searchTitles: source.searchTitles,
      category: source.category, country: source.country, description: source.description, genre: source.genre, image: source.image,
      background: source.background,
      genres: source.genres, dramaSeries: source.dramaSeries, votes: source.votes, service: source.service,
      imdbId: source.imdbId || (/^tt\d+$/.test(source.key) ? source.key : ''),
      provider: addon.name, format, direct: streams[0].url, streams, addon: {url: addon.url, type: source.type, key: source.key},
      episodeInfo: episodeInfo || null
    };
  }
  function resolveEntry(addon, entry, signal) {
    const series = entry.type === 'series' || entry.type === 'anime';
    const videos = values(entry.videos).map(episode).filter(Boolean);
    const first = videos.find(video => video.season > 0 && video.number > 0) || videos[0];
    const probe = first || (series && /^(?:tt\d+|kitsu:\d+|tmdb:\d+|oa:[\w:-]+)$/.test(entry.key) ? {
      id: entry.key + (/^kitsu:/.test(entry.key) ? ':1' : ':1:1'), season: 1, number: 1
    } : null);
    function fromEpisodes() {
      return loadEpisodes(addon, entry, signal).then(episodes => {
        const remaining = episodes.filter(video => !probe || video.id !== probe.id);
        const regular = remaining.filter(video => video.season > 0 && video.number > 0);
        const picks = regular.concat(remaining.filter(video => !regular.includes(video))).slice(0, 2);
        if (!picks.length && !episodes.length && probe) {
          return stream(addon, entry.type, entry.key, signal)
            .then(found => found.length ? watchItem(addon, entry, null, found) : null);
        }
        return Promise.all(picks.map(picked => stream(addon, entry.type, picked.id, signal)
          .then(found => found.length ? watchItem(addon, entry, picked, found) : null)))
          .then(found => found.find(Boolean) || null);
      });
    }
    return stream(addon, entry.type, probe ? probe.id : entry.key, signal).then(streams => {
      if (streams.length) return watchItem(addon, entry, probe, streams);
      if (!series) return null;
      return fromEpisodes();
    });
  }

  function topicCatalogs(addon, topic) {
    const catalogs = addon.catalogs.filter(entry => {
      if (topic.service && catalogService(addon, entry) !== topic.service) return false;
      if (topic.category === 'shows') return entry.type === 'series';
      if (topic.category === 'movies') return entry.type === 'movie';
      return true;
    });
    const relevant = [];
    const fallback = [];
    catalogs.forEach(entry => {
      const isLanguage = /-by-language$/.test(entry.id);
      const genre = entry.extra.find(extra => extra.name === 'genre');
      const country = entry.extra.find(extra => extra.name === 'country');
      const origin = topic.origin || (topic.category === 'anime' ? catalog.searchTopic('Japanese').origin : null);
      const wantedGenre = topic.category === 'cartoons' ? 'Animation' : topic.genre;
      const option = isLanguage && origin ? values(genre && genre.options).find(name => name === origin.language) :
        !isLanguage && !origin && wantedGenre ? values(genre && genre.options).find(name => catalog.genreMatches(name, wantedGenre)) : '';
      const countryOption = topic.origin && values(country && country.options)
        .find(name => topic.origin.names.includes(catalog.norm(name)));
      const byCountry = topic.origin && entry.id.startsWith('country_') &&
        topic.origin.names.includes(catalog.norm(entry.id.slice('country_'.length)));
      const key = option ? 'genre' : countryOption ? 'country' : '';
      if (entry.extra.some(extra => extra.required && extra.name !== key)) return;
      const request = {entry, extra: key ? key + '=' + encodeURIComponent(option || countryOption) : '',
        origin: (option && isLanguage || countryOption || byCountry) ? origin : null};
      if (request.extra || byCountry) relevant.push(request);
      else if (!isLanguage && !entry.id.startsWith('country_')) fallback.push(request);
    });
    const selected = relevant.length ? relevant : fallback;
    if ((!relevant.length && !topic.service) || !addon.metadataOnly) return selected;
    const pageable = selected.filter(({entry}) => entry.extra.some(extra => extra.name === 'skip'));
    return selected.concat([20, 40].flatMap(skip => pageable.map(request => Object.assign({}, request, {
      extra: request.extra + (request.extra ? '&' : '') + 'skip=' + skip
    }))));
  }

  function catalogService(addon, entry) {
    if (addon.id === 'pw.ers.netflix-catalog') return serviceIds[entry.id] || '';
    return /^(netflix|disney-plus|hbo-max|prime-video|apple-tv-plus)-/.exec(entry.id)?.[1] || '';
  }

  const discoveryTerm = query => query.replace(/\s+\(?(?:18|19|20)\d{2}\)?\s*$/, '').trim() || query;

  function catalogEntries(addon, query, signal, topic) {
    if ((!query || topic) && addon.id === 'org.stremio.animepahe') return Promise.resolve([]);
    const preferred = addon.catalogs.filter(entry =>
      entry.extra.some(extra => extra.name === 'search') && !entry.extra.some(extra => extra.required && extra.name !== 'search'));
    const browseable = addon.catalogs.filter(entry => !entry.extra.some(extra => extra.required));
    const fallback = browseable.filter(entry => !preferred.includes(entry));
    const specs = query ? preferred.concat(addon.metadataOnly && preferred.length ? [] : fallback) : browseable;
    const requests = topic ? topicCatalogs(addon, topic) : specs.map(entry => ({
      entry, extra: query && preferred.includes(entry) ? 'search=' + encodeURIComponent(discoveryTerm(query)) : ''
    }));
    return Promise.all(requests.slice(0, addon.metadataOnly ? 6 : 4).map(({entry, extra, origin}) =>
      getJson(endpoint(addon, 'catalog', entry.type, entry.id, extra), signal)
        .then(data => values(data && data.metas).map(item => {
          if (item && origin && !item.country) item = Object.assign({}, item, {country: origin.code});
          const title = asTitle(item, entry.type, addon);
          if (title) title.service = catalogService(addon, entry);
          return title;
        }).filter(Boolean))
        .catch(() => [])
    )).then(batches => {
      const items = [];
      const longest = Math.max(0, ...batches.map(batch => batch.length));
      for (let index = 0; index < longest; index++) {
        batches.forEach(batch => { if (batch[index]) items.push(batch[index]); });
      }
      return items.filter(item => topic ? catalog.matchesTopic(item, topic) : !query || catalog.match(item, query));
    });
  }

  function searchMetadata(kinds, query, signal) {
    return Promise.all(kinds.map(type =>
      getJson(cinema + '/catalog/' + type + '/top/search=' + encodeURIComponent(discoveryTerm(query)) + '.json', signal)
        .then(data => values(data && data.metas).map(item => asTitle(item, type))
          .filter(item => item && item.year && catalog.match(item, query)).slice(0, 24))
        .catch(() => [])
    )).then(pages => pages.flat());
  }

  function popular(signal) {
    return Promise.all(imdbTypes.map(type => getJson(cinema + '/catalog/' + type + '/top.json', signal)
      .then(data => values(data && data.metas).slice(0, 18).map(item => asTitle(item, type)).filter(Boolean))
      .catch(() => []))).then(([movies, series]) =>
      Array.from({length: Math.max(movies.length, series.length)}, (_, index) => [movies[index], series[index]])
        .flat().filter(Boolean));
  }

  async function browsePage(category, genre, query, cursor, providers, indexAvailable, signal) {
    const animated = category === 'anime' || category === 'cartoons';
    const types = animated ? imdbTypes : [category === 'movies' ? 'movie' : 'series'];
    const next = {...cursor};
    const filter = animated ? 'Animation' : genre === 'Science Fiction' ? 'Sci-Fi' : genre;
    const responses = await Promise.allSettled(types.filter(type => cursor[type] !== null).map(async type => {
      const previous = cursor[type];
      const extra = new URLSearchParams();
      if (filter) extra.set('genre', filter);
      if (query) extra.set('search', discoveryTerm(query));
      if (previous) extra.set('skip', String(previous.skip));
      const suffix = extra.toString().replace(/\+/g, '%20');
      const data = await getJson(cinema + '/catalog/' + type + '/top' + (suffix ? '/' + suffix : '') + '.json', signal);
      const metas = values(data && data.metas);
      const first = metas.find(Boolean);
      if (!first || previous && first.id === previous.first) {
        next[type] = null;
        return [];
      }
      next[type] = {skip: (previous ? previous.skip : 0) + metas.length, first: first.id};
      return metas.map(meta => asTitle(meta, type))
        .filter(item => item && item.category === category && catalog.hasGenre(item, genre));
    }));
    const batches = responses.map(result => result.status === 'fulfilled' ? result.value : []);
    const rankings = Array.from({length: Math.max(0, ...batches.map(batch => batch.length))}, (_, index) =>
      batches.map(batch => batch[index]).filter(Boolean)).flat();
    const checks = providers.slice(0, 4).map(addon => resolved(addon, rankings, signal, 8, null, new Set()));
    if (indexAvailable && rankings.length) checks.push(indexedPlayers(rankings, signal));
    const streams = await Promise.all(checks.map(check => check.catch(() => [])));
    return {rankings, items: streams.flat(), cursor: next, more: types.some(type => next[type] !== null),
      partial: responses.some(result => result.status === 'rejected')};
  }

  function referenceTitle(type, id, signal) {
    return getJson(cinema + '/meta/' + type + '/' + id + '.json', signal)
      .then(data => asTitle(data && data.meta, type)).catch(() => null);
  }

  function embedChoices(entries, signal) {
    return signal && signal.aborted ? [] : entries.flatMap(entry => embeds.choices(entry, entry.type, entry.key));
  }

  function indexedPlayers(entries, signal, publish) {
    const choices = embedChoices(entries, signal);
    if (publish && choices.length) publish(choices);
    return limited(() => vidsrc.match(entries, signal), 6500).catch(() => []).then(items =>
      signal && signal.aborted ? [] : items.concat(choices));
  }

  function findIndexed(query, signal, metadata, onPage) {
    const topic = catalog.searchTopic(query);
    const publish = items => {
      if (items.length && !(signal && signal.aborted)) onPage(items);
      return items;
    };
    const sections = query ? [topic] : [null, catalog.searchTopic('anime'), catalog.searchTopic('cartoons'), catalog.searchTopic('K-drama')];
    const feeds = sections.map(section => metadata.then(listings => Promise.all(listings.map(addon =>
      catalogEntries(addon, query, signal, section).then(entries => indexedPlayers(entries, signal, publish)).then(publish)))));
    if (query && !topic) {
      feeds.push(searchMetadata(imdbTypes, query, signal).then(entries => indexedPlayers(entries, signal, publish)).then(publish).then(items => {
        const sorted = items.filter(item => item.vidsrc).sort((a, b) => catalog.match(b, query) - catalog.match(a, query));
        return Promise.all(sorted.map((item, index) => {
          if (index >= 12 || signal && signal.aborted) return item;
          const type = item.vidsrc.type === 'tv' ? 'series' : 'movie';
          return limited(nextSignal => referenceTitle(type, item.vidsrc.id, nextSignal), 8000).catch(() => null).then(reference => {
            const enriched = reference && Object.assign({}, item, {
              category: reference.category, country: reference.country, description: reference.description,
              genre: reference.genre, genres: reference.genres
            });
            if (enriched) publish([enriched]);
            return enriched || item;
          });
        }));
      }));
    }
    return Promise.all(feeds).then(pages => pages.flat(2));
  }

  function indexedEpisodes(item) {
    const source = embeds.source(item);
    if (!source || source.type !== 'tv') return Promise.resolve([]);
    const metadata = limited(signal => referenceTitle('series', source.id, signal), 6000)
      .then(entry => entry ? entry.videos.map(episode).filter(picked => picked && picked.season > 0 && picked.number > 0)
        .sort((a, b) => a.season - b.season || a.number - b.number) : []).catch(() => []);
    return item.vidsrc ? vidsrc.episodes(item, metadata) : metadata;
  }

  function matchingSources(available, item, type, id, signal, publish) {
    const entry = {...item, key: id, type};
    const selected = item.episodeInfo;
    const usable = available.filter(addon => supports(addon, 'stream', type, id));
    return Promise.all(usable.map(async addon => {
      let found;
      if (selected) {
        const picked = {...selected, id: id + ':' + selected.season + ':' + selected.number};
        const streams = await stream(addon, type, picked.id, signal);
        if (streams.length) found = watchItem(addon, entry, picked, streams);
      } else found = await resolveEntry(addon, entry, signal).catch(() => null);
      if (found && !signal?.aborted) publish(found);
    }));
  }
  function movieBoxListings() {
    if (movieBoxCatalog && movieBoxExpires > Date.now()) return movieBoxCatalog;
    movieBoxExpires = Date.now() + 10 * 60 * 1000;
    movieBoxCatalog = limited(signal => getJson(movieBoxHome, signal), 8000).then(payload => {
      const sections = payload && payload.data && payload.data.operatingList;
      if (!Array.isArray(sections)) throw new Error('MovieBox catalog unavailable');
      const titles = new Map();
      sections.filter(section => section && section.type === 'SUBJECTS_MOVIE').forEach(section => {
        values(section.subjects).forEach(subject => {
          if (!subject || subject.hasResource !== true || subject.isPornographic ||
              subject.subjectType !== 1 && subject.subjectType !== 2) return;
          const title = describe(subject.title, 150).replace(/\s*\[(?:English|Japanese|Korean|Mandarin|Hindi|Tagalog|Spanish|French)(?: Dubbed)?\]$/i, '').trim();
          const year = String(subject.releaseDate || '').slice(0, 4);
          if (!title || !/^\d{4}$/.test(year) || !catalog.isFeatureTitle(title)) return;
          const type = subject.subjectType === 1 ? 'movie' : 'series';
          const genre = String(subject.genre || '').split(',').slice(0, 6);
          const country = describe(subject.countryName, 90);
          const key = [type, catalog.norm(title), year].join('|');
          const dramaSeries = type === 'series' && /^[kcj] dramas?$/i.test(catalog.norm(section.title));
          const existing = titles.get(key);
          if (existing && dramaSeries) existing.dramaSeries = true;
          if (!existing) {
            titles.set(key, {title, year, type, genre, genres: genre, country, dramaSeries,
              category: categoryFor(type, {id: '', genres: genre, country}),
              description: describe(subject.description, 520), image: subject.cover && subject.cover.url,
              searchTitles: [describe(subject.postTitle, 150)].filter(Boolean)});
          }
        });
      });
      return Array.from(titles.values());
    }).catch(() => {
      movieBoxExpires = Date.now() + 30000;
      return [];
    });
    return movieBoxCatalog;
  }

  function findMovieBox(addons, query, signal, publish, indexedPlayback) {
    const providers = addons.filter(addon =>
      supports(addon, 'stream', 'movie', 'tt0000000') || supports(addon, 'stream', 'series', 'tt0000000'));
    if (!providers.length && !indexedPlayback) return Promise.resolve([]);
    return movieBoxListings().then(entries => {
      if (signal && signal.aborted) return [];
      const topic = catalog.searchTopic(query);
      const picks = topic ? entries.filter(item => catalog.matchesTopic(item, topic))
        .sort((a, b) => Number(b.dramaSeries) - Number(a.dramaSeries)).slice(0, 16) :
        query ? entries.map(item => ({item, score: catalog.match(item, query)}))
        .filter(({score}) => score >= 69).sort((a, b) => b.score - a.score).slice(0, 3).map(({item}) => item) :
        ['movies', 'shows', 'anime', 'cartoons'].map(category => entries.find(item => item.category === category)).filter(Boolean);
      return Promise.all(picks.map(item =>
        getJson(cinema + '/catalog/' + item.type + '/top/search=' + encodeURIComponent(item.title) + '.json', signal).then(data => {
          const match = values(data && data.metas).map(meta => asTitle(meta, item.type)).find(meta => meta &&
            meta.type === item.type && meta.year === item.year && /^tt\d+$/.test(meta.key) &&
            catalog.norm(meta.title) === catalog.norm(item.title));
          if (!match) return [];
          const entry = Object.assign({}, match, item, {image: match.image || item.image, genre: item.genre.join(' · ')});
          const checks = providers.filter(addon => supports(addon, 'stream', entry.type, entry.key))
            .map(addon => resolveEntry(addon, entry, signal).catch(() => null).then(ready => ready ? [ready] : []));
          if (indexedPlayback) checks.push(indexedPlayers([entry], signal, publish));
          return Promise.all(checks.map(check => check.then(ready => {
            if (publish && ready.length && !(signal && signal.aborted)) publish(ready);
            return ready;
          }))).then(pages => pages.flat());
        }).catch(() => [])
      )).then(pages => pages.reduce((all, page) => all.concat(page), []));
    });
  }
  function resolved(addon, candidates, signal, limit, onPage, seen) {
    const picks = [];
    for (const entry of candidates) {
      const key = entry.type + '/' + entry.key;
      if (seen.has(key) || !supports(addon, 'stream', entry.type, entry.key)) continue;
      seen.add(key);
      picks.push(entry);
      if (picks.length === limit) break;
    }
    const groups = [];
    for (let index = 0; index < picks.length; index += 4) groups.push(picks.slice(index, index + 4));
    return groups.reduce((ongoing, group) => ongoing.then(items => {
      if (signal && signal.aborted) return items;
      return Promise.all(group.map(entry => resolveEntry(addon, entry, signal).then(item => {
        if (onPage && item && !(signal && signal.aborted)) onPage([item]);
        return item;
      }).catch(() => null))).then(page => items.concat(page.filter(Boolean)));
    }), Promise.resolve([]));
  }

  function find(addons, query, signal, metadata, onPage) {
    const topic = catalog.searchTopic(query);
    const kinds = imdbTypes.filter(type => addons.some(addon => supports(addon, 'stream', type, 'tt0000000')));
    const reference = query && !topic ? searchMetadata(kinds, query, signal) : Promise.resolve([]);
    const listings = Promise.all(values(metadata).map(addon => catalogEntries(addon, query, signal, topic)))
      .then(pages => pages.reduce((all, page) => all.concat(page), []));
    return Promise.all(addons.map(addon => {
      const seen = new Set();
      const candidates = [catalogEntries(addon, query, signal, topic)];
      if (imdbTypes.some(type => supports(addon, 'stream', type, 'tt0000000'))) {
        candidates.push(listings);
        if (query && !topic) candidates.push(reference);
      }
      return Promise.all(candidates.map(page => page.then(entries => {
        const sorted = !topic && query ? entries.slice().sort((a, b) =>
          catalog.match(b, query) - catalog.match(a, query) || b.votes - a.votes) : entries;
        return resolved(addon, sorted, signal, topic ? 16 : query ? 12 : 8, onPage, seen);
      })));
    })).then(pages => pages.flat(2));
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
    return limited(signal => stream(addon, item.addon.type, id, signal, true), 12000);
  }
  function subtitles(addon, item, imdb, signal) {
    if (!offers(addon, 'subtitles')) return Promise.resolve([]);
    const episode = item.episodeInfo;
    const canonical = imdb && (!episode || episode.season > 0 && episode.number > 0) ?
      [episode ? 'series' : 'movie', imdb + (episode ? ':' + episode.season + ':' + episode.number : '')] : null;
    const original = item.addon && [item.addon.type, episode ? episode.id : item.addon.key];
    const chosen = [original, canonical].find(identity => identity && supports(addon, 'subtitles', ...identity));
    if (!chosen) return Promise.resolve([]);
    return getJson(endpoint(addon, 'subtitles', ...chosen), signal).then(data => values(data && data.subtitles)).catch(() => []);
  }
  window.ZukiBoxAddons = {install, loadBuiltIns, loadSupplemental, hdhub, offers, find, findMovieBox, findIndexed, indexedEpisodes, popular, browsePage,
    episodes, watchEpisode, refreshStreams, subtitles, limited, embedChoices, indexedPlayers, matchingSources};
})();
