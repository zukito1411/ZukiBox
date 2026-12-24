(function () {
  'use strict';

  const catalog = window.ZukiBoxCatalog;
  const nasa = 'https://plus.nasa.gov/wp-json/wp/v2/';
  const blender = 'https://video.blender.org';
  const atom = 'http://www.w3.org/2005/Atom';
  const youtube = 'http://www.youtube.com/xml/schemas/2015';
  const episodePattern = /\b(?:full\s+)?(?:episodes?|ep\.?)[\s#]*0*(\d{1,4})(?:\s*[-–—]\s*0*(\d{1,4}))?\b|\s#(\d{1,4})\s*[-–—]\s*(\d{1,4})\b/i;
  let nasaSeries;

  function plain(value) {
    const document = new DOMParser().parseFromString(String(value || ''), 'text/html');
    return document.body.textContent.replace(/\s+/g, ' ').trim();
  }
  function getJson(url, signal) {
    if (window.ZukiBoxBundle?.[url]) return Promise.resolve(window.ZukiBoxBundle[url]);
    return fetch(url, {signal}).then(response => {
      if (!response.ok) throw new Error('Catalog unavailable');
      return response.json();
    });
  }
  function media(value, host, extension) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && url.hostname === host && extension.test(url.pathname) ? url.href : '';
    } catch (_) { return ''; }
  }

  function allowedTitle(title, rule) {
    if (/\b(?:trailer|teaser|premiere countdown|recap|highlights?|sneak peek|reaction|behind the scenes|shorts|ultra|members?[- ]only)\b/i.test(title)) return false;
    if (rule === 'movie') return /\bfull (?:movie|film)\b/i.test(title) && !/\b(?:part|pt\.?)\s*\d/i.test(title);
    if (rule === 'anime') return /\b(?:complete series|full episodes?)\b/i.test(title) || episodePattern.test(title);
    return /\b(?:full episodes?|episodes?\s*\d+|ep\.?\s*\d+)\b/i.test(title);
  }
  function titleFromFeed(raw, feed) {
    let title = raw.replace(/^\s*[【\[〖](?:complete series|full movie|eng sub|english dub|eng dub|subtitled|english sub)[】\]〗]\s*/ig, '').trim();
    if (feed.rule === 'movie') {
      title = title.replace(/\s*[|:·–—-]?\s*full (?:movie|film)\b.*$/i, '');
      title = title.replace(/^['‘’"]+|['‘’"]+$/g, '').trim();
    }
    return title || raw;
  }
  function feedItems(feed, raw) {
    const items = [];
    const groups = new Map();
    raw.forEach(entry => {
      if (!entry || !/^[A-Za-z0-9_-]{11}$/.test(entry.id) || typeof entry.title !== 'string' ||
          !allowedTitle(entry.title, feed.rule)) return;
      const title = titleFromFeed(entry.title, feed);
      const match = title.match(episodePattern);
      const firstEpisode = match ? Number(match[1] || match[3]) : 0;
      const lastEpisode = match ? Number(match[2] || match[4]) : 0;
      let group = feed.series || '';
      if (!group && match && (feed.rule === 'episode' || feed.groupAnime)) {
        group = title.slice(0, match.index).replace(/[\s:|–—-]+$/g, '').replace(/\s*\|\s*/g, ' ')
          .replace(/\s+:/g, ':').trim();
      }
      const item = {
        id: 'yt-' + entry.id, videoId: entry.id, kind: 'youtube', title, category: feed.category, country: feed.country,
        genre: feed.rule === 'movie' ? 'Filipino cinema' : '', aliases: entry.title,
        format: feed.rule === 'movie' ? 'Full movie' : /complete series/i.test(entry.title) ? 'Complete series' :
          lastEpisode > firstEpisode ? 'Full episodes' : 'Full episode',
        provider: feed.name, image: 'https://i.ytimg.com/vi/' + entry.id + '/hqdefault.jpg'
      };
      if (group) {
        const videos = groups.get(group) || [];
        const part = title.match(/\((\d{1,2})\/(\d{1,2})\)/);
        const name = lastEpisode > firstEpisode ? 'Episodes ' + firstEpisode + '–' + lastEpisode :
          match ? 'Episode ' + firstEpisode + (part ? ' · Part ' + part[1] + ' of ' + part[2] : '') : title;
        videos.push({position: firstEpisode, part: part ? Number(part[1]) : 0, name, item});
        groups.set(group, videos);
      } else items.push(item);
    });
    groups.forEach((videos, title) => {
      const order = videos.sort((a, b) => a.position - b.position || a.part - b.part);
      items.push(collection('publisher-' + feed.channel + '-' + catalog.norm(title).replace(/\s+/g, '-'), title,
        feed.category, feed.country, feed.name, order.map(episode => ({name: episode.name, item: episode.item}))));
    });
    return items;
  }
  function collection(id, title, category, country, provider, episodes) {
    return {
      id, title, category, country, provider, episodes, kind: 'collection', image: episodes[0].item.image,
      aliases: episodes.map(episode => episode.item.title).join(' '),
      format: episodes.length === 1 ? '1 video' : episodes.length + ' videos'
    };
  }

  function featuredSeries() {
    const title = 'Maria Clara at Ibarra';
    const episodes = ['idHECT5ECz4', 'UH2N0Ii0up8', 'xCQrL9HREnU', 'W1k5H8MPqEc'].map((videoId, index) => ({
      name: 'Episode ' + (index + 1),
      item: {
        id: 'yt-' + videoId, title: title + ' · Episode ' + (index + 1), kind: 'youtube', videoId, year: '2022',
        provider: 'GMA Network', category: 'shows', country: 'PH', image: 'https://i.ytimg.com/vi/' + videoId + '/hqdefault.jpg'
      }
    }));
    return [collection('maria-clara-at-ibarra', title, 'shows', 'PH', 'GMA Network', episodes)];
  }

  function parseFeed(xml, channel) {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('Invalid publisher feed');
    const get = (node, namespace, key) => {
      const element = node.getElementsByTagNameNS(namespace, key)[0];
      return element && element.textContent;
    };
    return Array.from(doc.getElementsByTagNameNS(atom, 'entry')).filter(entry =>
      get(entry, youtube, 'channelId') === channel).map(entry =>
      ({id: get(entry, youtube, 'videoId'), title: get(entry, atom, 'title')}));
  }
  function publisherCatalog(onItems) {
    const isAndroid = location.hostname === 'appassets.androidplatform.net';
    return Promise.all([getJson('official-feeds.json'), getJson('official-cache.json')]).then(([feeds, snapshot]) => {
      const all = new Map(feeds.map(feed => [feed.channel, feedItems(feed, snapshot[feed.channel] || [])]));
      const publish = () => onItems(Array.from(all.values()).reduce((items, current) => items.concat(current), featuredSeries()));
      publish();
      if (!isAndroid) return;
      const incoming = feeds.map(feed => fetch('catalog-feeds/' + feed.channel + '.xml').then(response => {
        if (!response.ok) throw new Error('Publisher feed unavailable');
        return response.text();
      }).then(xml => {
        const entries = parseFeed(xml, feed.channel);
        if (feed.groupAnime) {
          const fresh = new Set(entries.map(entry => entry.id));
          (snapshot[feed.channel] || []).forEach(entry => { if (!fresh.has(entry.id)) entries.push(entry); });
        }
        const items = feedItems(feed, entries);
        if (items.length) all.set(feed.channel, items);
      }).catch(() => {}));
      return Promise.all(incoming).then(publish);
    });
  }

  function loadNasaSeries(signal) {
    if (nasaSeries) return Promise.resolve(nasaSeries);
    return getJson(nasa + 'series?per_page=100&_fields=id,name', signal).then(rows => {
      nasaSeries = new Map(rows.map(row => [row.id, plain(row.name)]));
      return nasaSeries;
    }).catch(() => new Map());
  }
  function nasaCatalog(query, signal) {
    const params = new URLSearchParams({
      per_page: query ? '50' : '70', _fields: 'id,date,title,featured_image,meta,series'
    });
    if (query) params.set('search', query);
    return Promise.all([getJson(nasa + 'video?' + params, signal), loadNasaSeries(signal)]).then(([rows, series]) => {
      const items = [];
      const groups = new Map();
      rows.forEach(row => {
        const title = plain(row.title && row.title.rendered);
        const direct = media(row.meta && row.meta['video-url'], 'nasaplus.akamaized.net', /\.m3u8$/i);
        if (!title || !direct || /\b(?:trailer|teaser)\b/i.test(title)) return;
        const seriesId = Array.isArray(row.series) && row.series.find(id => series.has(id));
        const seriesTitle = seriesId && series.get(seriesId);
        const runtime = Math.round(Number(row.meta.runtime) / 60);
        const image = row.featured_image;
        const item = {id: 'nasa-' + row.id, kind: 'file', title, category: 'shows', country: 'US', direct,
          image: typeof image === 'string' ? image : image && image.source_url,
          aliases: 'nasa space astronomy documentary ' + (seriesTitle || ''), genre: 'Science',
          provider: 'NASA+', format: runtime ? runtime + ' min' : 'Science', year: String(row.date || '').slice(0, 4)};
        if (!seriesTitle) {
          items.push(item);
          return;
        }
        const episodes = groups.get(seriesId) || [];
        episodes.push({name: title, item});
        groups.set(seriesId, episodes);
      });
      groups.forEach((episodes, id) => items.push(collection('nasa-series-' + id, series.get(id), 'shows', 'US', 'NASA+', episodes)));
      return query ? items.filter(item => catalog.match(item, query)) : items;
    });
  }

  function blenderCatalog(signal) {
    return getJson(blender + '/api/v1/video-channels/blender_open_movies/videos?count=60', signal).then(data =>
      data.data.filter(video => video.isLocal && video.duration > 45 && /^(?:[A-Za-z0-9-]+)$/.test(video.uuid) &&
        !/\b(?:trailers?|teasers?|clips?|wip|behind the scenes|making.of|breakdown|timelapse|talks?)\b/i.test(video.name)
      ).map(video => {
        const title = plain(video.name).replace(/\s*[-–|:]\s*(?:the (?:new|first|second|third) )?(?:blender|.*open movie).*$/i, '').trim();
        return {
          id: 'blender-film-' + video.uuid, uuid: video.uuid, title, kind: 'blender',
          category: /^tears of steel/i.test(title) ? 'movies' : 'cartoons',
          image: new URL(video.thumbnailPath, blender).href, provider: 'Blender Studio',
          format: Math.max(1, Math.round(video.duration / 60)) + ' min', aliases: video.name
        };
      }).filter(item => item.title));
  }
  function resolveBlender(item, signal) {
    return getJson(blender + '/api/v1/videos/' + encodeURIComponent(item.uuid), signal).then(data => {
      if (!data.isLocal || !data.channel || data.channel.name !== 'blender_open_movies') throw new Error('The film is unavailable.');
      const files = (data.files || []).slice().sort((a, b) =>
        Math.abs(a.resolution.id - 480) - Math.abs(b.resolution.id - 480));
      for (const file of files) {
        const url = media(file.fileUrl, 'video.blender.org', /\.mp4$/i);
        if (url && file.hasVideo) return url;
      }
      for (const playlist of data.streamingPlaylists || []) {
        const url = media(playlist.playlistUrl, 'video.blender.org', /\.m3u8$/i);
        if (url) return url;
      }
      throw new Error('The film has no compatible stream.');
    });
  }

  window.ZukiBoxSources = {publisherCatalog, nasaCatalog, blenderCatalog, resolveBlender};
})();
