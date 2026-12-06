(function () {
  'use strict';

  const subtitleHost = 'https://opensubtitles-v3.strem.io';
  const animeList = 'https://raw.githubusercontent.com/Fribb/anime-lists/master/anime-list-full.json';
  const skipApi = 'https://api.aniskip.com/v2/skip-times/';
  const skipDb = 'https://skipdb.tv/api/segments';
  const addons = window.ZukiBoxAddons;
  const values = list => Array.isArray(list) ? list : [];
  const english = value => /^(?:en|eng|english)(?:\b|[-_])/i.test(String(value || '').trim());
  let animeIds;

  function identifyingKey(item) {
    return item.addon && item.addon.key || item.vidsrc && item.vidsrc.id || item.embed && item.embed.id || item.imdbId || '';
  }

  function externalImdb(item) {
    const ids = [item, ...values(item.alternates)].flatMap(source => [source.imdbId, identifyingKey(source)]);
    return ids.find(id => /^tt\d{7,12}$/.test(id)) || '';
  }

  function get(url, signal, format) {
    return fetch(url, {signal, credentials: 'omit'}).then(response => {
      if (!response.ok) return null;
      return response[format]();
    });
  }

  function releaseName(value) {
    return String(value || '').replace(/\.(?:mkv|mp4|webm|srt|vtt)$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function subtitleScore(entry, source) {
    const name = releaseName([entry.subtitleFileName || entry.filename, entry.releaseFormat, entry.label].filter(Boolean).join(' '));
    const release = /\b(?:web ?dl|web ?rip|blu ?ray|brrip|bdrip|hdtv|dvd ?rip)\b/i;
    const canonical = family => (family || '').replace(/ /g, '');
    const sourceFamily = canonical(source.match(release)?.[0]);
    const captionFamily = canonical(name.match(release)?.[0]);
    const file = releaseName(entry.subtitleFileName || entry.filename);
    if (/\b(cam|telesync|telecine|forced)\b/.test(name)) return -10;
    if (file.length >= 15 && source.includes(file)) return 20;
    if (sourceFamily && captionFamily) return sourceFamily === captionFamily ? 8 : -3;
    return captionFamily ? 2 : 0;
  }

  function subtitleUrls(entries, source) {
    const seen = new Set();
    return values(entries).filter(entry => entry && english(entry.lang || entry.language || entry.label))
      .sort((a, b) => subtitleScore(b, source) - subtitleScore(a, source)).flatMap(entry => {
        try {
          const url = new URL(entry.url);
          if (url.protocol !== 'https:' || url.username || url.password || seen.has(url.href)) return [];
          seen.add(url.href);
          return [url.href];
        } catch (_) { return []; }
      });
  }

  function webvtt(text) {
    if (typeof text !== 'string' || text.length > 2500000) return '';
    const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
    if (!/\d{2}:\d{2}[.,]\d{3}\s+-->\s+\d{2}:\d{2}/.test(normalized)) return '';
    if (/^WEBVTT\b/.test(normalized)) return normalized;
    return 'WEBVTT\n\n' + normalized.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  }

  async function caption(item, stream, providers, signal) {
    if (item.kind === 'live') return '';
    const imdb = externalImdb(item);
    const candidates = await Promise.all([
      ...values(providers).map(provider => addons.limited(nextSignal =>
        addons.subtitles(provider, item, imdb, nextSignal), 3500).catch(() => [])),
      Promise.resolve().then(() => {
        const episode = item.episodeInfo;
        const id = episode && episode.season > 0 && episode.number > 0 ? imdb + ':' + episode.season + ':' + episode.number : imdb;
        if (!imdb || episode && id === imdb) return [];
        return get(subtitleHost + '/subtitles/' + (episode ? 'series/' : 'movie/') + id + '.json', signal, 'json')
          .then(data => values(data && data.subtitles)).catch(() => []);
      })
    ]);
    const source = releaseName(stream && [stream.filename, stream.details, stream.label].filter(Boolean).join(' '));
    const urls = [...new Set(subtitleUrls(stream && stream.subtitles, source).concat(subtitleUrls(candidates.flat(), source)))].slice(0, 8);
    const batches = [];
    for (let index = 0; index < urls.length; index += 3) batches.push(urls.slice(index, index + 3));
    for (const batch of batches) {
      if (signal && signal.aborted) break;
      const files = await Promise.all(batch.map(url => get(url, signal, 'text').then(webvtt).catch(() => '')));
      const first = files.find(Boolean);
      if (first) return first;
    }
    return '';
  }

  function listAnime() {
    if (!animeIds) animeIds = addons.limited(signal => get(animeList, signal, 'json'), 10000).then(values).catch(() => {
      animeIds = null;
      return [];
    });
    return animeIds;
  }

  async function malId(item) {
    const key = identifyingKey(item);
    const direct = key.match(/^(?:mal|myanimelist):([1-9]\d{0,7})$/i);
    if (direct) return direct[1];
    const kitsu = key.match(/^kitsu:(\d+)$/);
    const imdb = externalImdb(item);
    if (!kitsu && (!imdb || item.episodeInfo.season !== 1)) return '';
    const references = await listAnime();
    const matches = references.filter(row => row && row.mal_id &&
      (kitsu ? String(row.kitsu_id) === kitsu[1] : (row.imdb_id === imdb || values(row.imdb_id).includes(imdb)) &&
        (!row.season || row.season.tvdb === item.episodeInfo.season)));
    const ids = [...new Set(matches.map(row => String(row.mal_id)))];
    return ids.length === 1 && /^[1-9]\d{0,7}$/.test(ids[0]) ? ids[0] : '';
  }

  function segment(kind, start, end, duration) {
    return Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end <= duration && end > start ?
      [{kind, start, end}] : [];
  }

  async function animeTimes(item, duration, signal) {
    const episode = item.episodeInfo;
    if (item.category !== 'anime' || !episode || !Number.isInteger(episode.number) || episode.number < 1 ||
        !Number.isFinite(duration)) return [];
    const id = await malId(item);
    if (!id || signal && signal.aborted) return [];
    const url = skipApi + id + '/' + episode.number + '?types=op&types=ed&types=mixed-op&types=mixed-ed&episodeLength=' + Math.round(duration);
    const metadata = await get(url, signal, 'json').catch(() => null);
    return values(metadata && metadata.results).flatMap(record => {
      const interval = record && record.interval;
      const kind = /^op$|^mixed-op$/.test(record && record.skipType) ? 'intro' :
        /^ed$|^mixed-ed$/.test(record && record.skipType) ? 'outro' : '';
      if (!kind || !interval ||
          record.episodeLength > 0 && Math.abs(record.episodeLength - duration) > Math.max(40, duration * .04)) return [];
      return segment(kind, interval.startTime, interval.endTime, duration);
    });
  }

  async function filmAndSeriesTimes(item, duration, signal) {
    const imdb = externalImdb(item);
    const episode = item.episodeInfo;
    if (!imdb || episode && (!episode.season || !episode.number)) return [];
    const params = new URLSearchParams({imdb_id: imdb, duration: String(Math.round(duration))});
    if (episode) {
      params.set('season', String(episode.season));
      params.set('episode', String(episode.number));
    } else if (item.format !== 'Movie' && (!item.addon || item.addon.type !== 'movie')) return [];
    const data = await get(skipDb + '?' + params, signal, 'json').catch(() => null);
    if (!data || data.imdb_id !== imdb || !data.segments) return [];
    return ['intro', 'outro'].flatMap(kind => {
      const marker = data.segments[kind];
      if (!marker || marker.match !== 'exact' && marker.match !== 'adjusted') return [];
      const start = marker.start_ms / 1000;
      const end = marker.end_ms / 1000;
      if (kind === 'outro' && start < duration * .7) return [];
      return segment(kind, start, end, duration);
    });
  }

  async function skipTimes(item, duration, signal) {
    if (item.kind === 'live' || !Number.isFinite(duration) || duration <= 0) return [];
    const [anime, general] = await Promise.all([animeTimes(item, duration, signal), filmAndSeriesTimes(item, duration, signal)]);
    return anime.concat(general.filter(marker => !anime.some(match => match.kind === marker.kind)));
  }

  function height(entry) {
    const match = String(entry && entry.label || '').match(/\b(2160|1440|1080|900|720|576|540|480|360|240)p?\b/i);
    if (match) return Number(match[1]);
    return /\b(?:4k|uhd)\b/i.test(entry && entry.label) ? 2160 : 0;
  }

  function time(seconds) {
    const total = Math.max(0, Math.floor(seconds || 0));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor(total / 60) % 60;
    const rest = String(total % 60).padStart(2, '0');
    return hours ? hours + ':' + String(minutes).padStart(2, '0') + ':' + rest : minutes + ':' + rest;
  }

  window.ZukiBoxPlayback = {caption, english, externalImdb, height, skipTimes, time};
})();
