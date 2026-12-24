(function () {
  'use strict';

  const playlistRoot = 'https://iptv-org.github.io/iptv/countries/';
  const apiRoot = 'https://iptv-org.github.io/api/';
  const {english} = window.ZukiBoxPlayback;
  let directory;
  const trustedHosts = [
    'abscbn.com', 'abs-cbn.com', 'gmanetwork.com', 'net25.com', 'ptni.gov.ph', 'untvweb.com', 'cltv36.tv',
    'nhk.or.jp', 'france24.com', 'dw.com', 'tv5monde.com', 'arirang.com', 'cna.asia', 'channelnewsasia.com', 'mediacorp.sg',
    'abc.net.au', 'cbc.ca', 'radio-canada.ca', 'citynews.ca', 'cbsnews.com', 'lineup.cbsivideo.com',
    'bbc.co.uk', 'bbci.co.uk', 'pbs.org', 'pbskids.org', 'nasa.gov', 'radiotelevisionmarti.com', 'telesurenglish.net',
    'rtve.es', 'zdf.de', 'ard.de', 'orf.at', 'svt.se', 'nrk.no', 'yle.fi', 'dr.dk', 'rte.ie',
    'rai.it', 'rtp.pt', 'tvn.cl', 'tvpublica.com.ar', 'sbt.com.br', 'ebc.com.br',
    'trt.net.tr', 'trtworld.com', 'alarabiya.net', 'aljazeera.com', 'kbs.co.kr', 'tvri.go.id', 'prasarbharati.gov.in'
  ];
  const trustedCdns = {
    'abcnews-livestreams.akamaized.net': /^ABC News Live\b/i,
    'abcnews-streams.akamaized.net': /^ABC News Live\b/i,
    'abc-news-dmd-streams-1.akamaized.net': /^ABC News\s*\(Australia\)/i,
    'citynewsregional.akamaized.net': /^CityNews\b/i,
    'amdlive-ch01.ctnd.com.edgesuite.net': /^Arirang TV\b/i,
    'amg00793-amg00793c6-xumo-us-2669.playouts.now.amagi.tv': /^BBC Earth\b/i,
    'r.eu.cdn-redge.media': /^(?:Nickelodeon|Nicktoons)\b/i,
    's6.hopslan.com': /^Disney Channel\b/i,
    'vodzong.mjunoon.tv': /^Cartoon Network\b/i
  };
  const cableName = /\b(nick(?:elodeon|toons|jr\.?|online)|disney channel|disney junior|cartoon network|national geographic|nat geo|sky (?:sports|cinema)|hbo|cinemax|star movies|showtime|premier sports)\b/i;
  const cableCategories = new Set(['animation', 'documentary', 'entertainment', 'family', 'kids', 'lifestyle',
    'movies', 'science', 'series', 'sports', 'travel']);
  const pinned = [
    {name: 'France 24 English', country: 'FR', languages: ['eng'], direct: 'https://live.france24.com/hls/live/2037218/F24_EN_HI_HLS/master_5000.m3u8', url: 'https://www.france24.com/en/live'},
    {name: 'DW English', country: 'DE', languages: ['eng'], direct: 'https://dwamdstream103.akamaized.net/hls/live/2015526/dwstream103/index.m3u8', url: 'https://www.dw.com/en/live-tv/channel-english'},
    {name: 'NASA+ Live', country: 'US', languages: ['eng'], url: 'https://plus.nasa.gov/live/', description: 'NASA mission coverage, launches, and space programming.'},
    {name: 'NHK WORLD-JAPAN', country: 'JP', languages: ['eng'], url: 'https://www3.nhk.or.jp/nhkworld/en/live/', description: 'News, documentaries, and culture from NHK’s international public service.'},
    {name: 'Abante TV', country: 'PH', direct: 'https://amg19223-amg19223c12-amgplt0352.playout.now3.amagi.tv/playlist/amg19223-amg19223c12-amgplt0352/playlist.m3u8'},
    {name: 'Living Asia Channel', country: 'PH', direct: 'https://cdn.vegasplus.us/vegas/lac/playlist.m3u8'},
    {name: 'Mindanow Network TV', country: 'PH', direct: 'https://cdn.vegasplus.us/vegas/mmn01/playlist.m3u8'},
    {name: 'ABS-CBN News Live', country: 'PH', url: 'https://www.youtube.com/@abscbnnews/live'},
    {name: 'GMA Integrated News Live', country: 'PH', url: 'https://www.youtube.com/@gmanews/live'}
  ];
  const cable = [
    {name: 'Nickelodeon', country: 'FR', languages: ['fra'], direct: 'https://r.eu.cdn-redge.media/livehls/oeu/mt/live/nickelodeon/live.livx/playlist.m3u8'},
    {name: 'Nickelodeon Junior', country: 'FR', languages: ['fra'], direct: 'https://r.eu.cdn-redge.media/livehls/oeu/mt/live/nickelodeon_junior/live.livx/playlist.m3u8'},
    {name: 'Nicktoons', country: 'FR', languages: ['fra'], direct: 'https://r.eu.cdn-redge.media/livehls/oeu/mt/live/nicktoons/live.livx/playlist.m3u8'},
    {name: 'Disney Channel', country: 'DE', languages: ['deu'], direct: 'https://s6.hopslan.com/disneyX/index.m3u8'},
    {name: 'Cartoon Network', country: 'PK', direct: 'https://vodzong.mjunoon.tv:8087/streamtest/cartoon-network-87/live/87H/chunks.m3u8'},
    {name: 'PBS KIDS', country: 'US', languages: ['eng'],
      direct: 'https://livestream.pbskids.org/out/v1/14507d931bbe48a69287e4850e53443c/est.m3u8',
      description: 'PBS KIDS’ English-language 24/7 children’s channel. Regional access applies.'},
    {name: 'BBC Earth', country: 'US', languages: ['eng'],
      direct: 'https://amg00793-amg00793c6-xumo-us-2669.playouts.now.amagi.tv/BBCStudios-BBCEarthA-hls/playlist.m3u8',
      description: 'BBC Studios’ English-language wildlife and nature channel on Xumo.'},
    {name: 'Premier Sports', country: 'PH', direct: 'https://amg19223-amg19223c3-amgplt0351.playout.now3.amagi.tv/playlist/amg19223-amg19223c3-amgplt0351/playlist.m3u8'},
    {name: 'Premier Sports 2', country: 'PH', direct: 'https://amg19223-amg19223c4-amgplt0351.playout.now3.amagi.tv/playlist/amg19223-amg19223c4-amgplt0351/playlist.m3u8'}
  ].map(entry => ({...entry, cable: true}));
  const broadcasterOptions = [
    {name: 'National Geographic', country: 'US', languages: ['eng'],
      url: 'https://www.nationalgeographic.com/tv/watch-live',
      description: 'Official Nat Geo, Nat Geo Wild, and live schedules. Provider access varies by region.'},
    {name: 'National Geographic Unlocked', country: 'US', languages: ['eng'],
      url: 'https://www.nationalgeographic.com/tv/gallery/41f7e420-fb4d-4b41-ac42-299ae50f4413/showlist/4271417',
      description: 'National Geographic’s collection of unlocked documentaries and episodes.'}
  ];
  const initialRegions = [
    {code: 'AU', name: 'Australia'}, {code: 'CA', name: 'Canada'}, {code: 'FR', name: 'France'},
    {code: 'DE', name: 'Germany'}, {code: 'IN', name: 'India'}, {code: 'JP', name: 'Japan'},
    {code: 'PH', name: 'Philippines'}, {code: 'SG', name: 'Singapore'}, {code: 'KR', name: 'South Korea'},
    {code: 'GB', name: 'United Kingdom'}, {code: 'US', name: 'United States'}
  ];
  let regions = {countries: initialRegions, zones: {'Asia/Manila': 'PH'}};

  function loadRegions() {
    const bundled = window.ZukiBoxBundle?.['regions.json'];
    const request = bundled ? Promise.resolve(bundled) : fetch('regions.json').then(response => {
      if (!response.ok) throw new Error('Country data unavailable');
      return response.json();
    });
    return request.then(data => {
      if (Array.isArray(data.countries) && data.zones) regions = data;
    }).catch(() => {});
  }
  function defaultCountry() {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (regions.zones[timezone]) return regions.zones[timezone];
    const native = new URLSearchParams(location.search).get('deviceCountry');
    if (native && /^[A-Z]{2}$/.test(native)) return native;
    const language = String(navigator.language || '').match(/[-_]([A-Z]{2})(?:$|[-_])/i);
    return language ? language[1].toUpperCase() : 'world';
  }
  function nameFor(code) {
    if (code === 'world') return 'All countries';
    const match = regions.countries.find(country => country.code === code);
    return match ? match.name : code;
  }
  function channel(entry) {
    return {
      id: 'live-' + (entry.id || entry.country + '-' + entry.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')),
      title: entry.name, category: 'shows', country: entry.country, kind: entry.direct ? 'live' : 'external',
      direct: entry.direct, image: entry.image, url: entry.url, description: entry.description, cable: entry.cable,
      languages: entry.languages || [], countries: entry.countries || [], streams: entry.streams,
      provider: nameFor(entry.country), format: entry.direct ? 'Live' : 'Broadcaster site'
    };
  }
  function known(code) {
    return pinned.concat(cable).filter(entry => code === 'world' || code === entry.country).map(channel);
  }
  function approved(source, title, website) {
    const host = source.hostname.toLowerCase();
    if (source.protocol !== 'https:' || source.username || source.password || !/^[a-z0-9.-]+\.[a-z][a-z0-9-]{1,62}$/.test(host) ||
        /\.(?:local|internal|localhost)$/.test(host) ||
        !/\.(m3u8|mp4|webm)$/i.test(source.pathname)) return false;
    return Boolean(website && (host === website || host.endsWith('.' + website))) ||
      trustedHosts.some(domain => host === domain || host.endsWith('.' + domain)) ||
      Object.prototype.hasOwnProperty.call(trustedCdns, host) && trustedCdns[host].test(title);
  }
  function websiteHost(address) {
    try {
      const url = new URL(address);
      return /^(?:https?):$/.test(url.protocol) ? url.hostname.toLowerCase().replace(/^www\./, '') : '';
    } catch (_) { return ''; }
  }
  function audioRank(item) {
    const languages = item.languages || [];
    if (!languages.length) return 1;
    if (languages.every(english)) return 3;
    return languages.some(english) ? 2 : 0;
  }
  function listsEnglishOnly(item) {
    return audioRank(item) === 3;
  }
  function languageName(code) {
    if (english(code)) return 'English';
    if (!/^[a-z]{2,3}(?:[-_][a-z0-9]{2,8})*$/i.test(code || '')) return code || '';
    try { return new Intl.DisplayNames(['en'], {type: 'language'}).of(code.replace(/_/g, '-')); }
    catch (_) { return code.toUpperCase(); }
  }
  function audioLabel(item) {
    return item.languages && item.languages.length ?
      item.languages.slice(0, 3).map(languageName).join(' / ') : 'Audio unlisted';
  }
  function parsePlaylist(text, country) {
    const items = [];
    let info;
    for (const line of text.split(/\r?\n/)) {
      if (line.startsWith('#EXTINF:')) {
        const comma = line.lastIndexOf(',');
        const name = comma < 0 ? '' : line.slice(comma + 1).trim().replace(/\s*\(\d{3,4}[pi]\)\s*$/i, '');
        const logo = line.match(/tvg-logo="([^"]*)"/);
        info = name && !/\[.*(?:geo.blocked|not 24\/7).*\]/i.test(name) ? {name, image: logo && logo[1]} : null;
      } else if (/^#(?:EXTVLCOPT|KODIPROP|EXTHTTP)/i.test(line)) {
        info = null;
      } else if (line.trim() && !line.startsWith('#')) {
        if (info) {
          try {
            const source = new URL(line.trim());
            if (approved(source, info.name)) items.push(channel({country, name: info.name, image: info.image,
              direct: source.href, cable: cableName.test(info.name)}));
          } catch (_) { /* Ignore invalid entries. */ }
        }
        info = null;
      }
    }
    return items;
  }
  function directoryChannels(channels, feeds, streams) {
    const today = new Date().toISOString().slice(0, 10);
    const catalog = new Map(channels.filter(entry => entry && entry.id && entry.name && !entry.is_nsfw &&
      (!entry.closed || entry.closed > today)).map(entry => [entry.id, entry]));
    const feedById = new Map(feeds.filter(Boolean).map(feed => [feed.channel + '@' + feed.id, feed]));
    const entries = new Map();
    for (const stream of streams) {
      if (!stream || stream.referrer || stream.user_agent ||
          (stream.labels || []).some(label => /geo.blocked/i.test(label))) continue;
      const meta = catalog.get(stream.channel);
      if (!meta || !/^[A-Z]{2}$/.test(meta.country)) continue;
      let source;
      try { source = new URL(stream.url); } catch (_) { continue; }
      if (!approved(source, meta.name, websiteHost(meta.website))) continue;
      const id = meta.id + (stream.feed ? '@' + stream.feed : '');
      if (!entries.has(id)) {
        const feed = feedById.get(id);
        const countries = (feed && feed.broadcast_area || []).filter(area => /^c\/[A-Z]{2}$/.test(area)).map(area => area.slice(2));
        const country = countries.length === 1 ? countries[0] : meta.country;
        entries.set(id, {
          id, name: meta.name, country, countries,
          languages: (feed && feed.languages || []).filter(code => typeof code === 'string'),
          cable: cableName.test(meta.name) || (meta.categories || []).some(category => cableCategories.has(category)),
          direct: source.href, streams: []
        });
      }
      const entry = entries.get(id);
      if (!entry.streams.some(option => option.url === source.href)) {
        entry.streams.push({url: source.href, label: stream.quality || '', languages: entry.languages});
      }
    }
    return Array.from(entries.values(), channel);
  }
  function readIndex(name, signal) {
    return fetch(apiRoot + name + '.json', {signal, credentials: 'omit'}).then(response => {
      if (!response.ok) throw new Error('Live channel directory unavailable');
      return response.json();
    });
  }
  function load(code, signal) {
    if (code !== 'world' && !/^[A-Z]{2}$/.test(code)) return Promise.resolve([]);
    if (!directory) {
      directory = Promise.all([readIndex('channels', signal), readIndex('feeds', signal).catch(() => []), readIndex('streams', signal)])
        .then(lists => directoryChannels(...lists)).catch(error => {
        directory = null;
        throw error;
      });
    }
    return directory.then(items => known(code).concat(items.filter(item => showMatches(item, code))));
  }
  function loadRegional(code, signal) {
    if (!/^[A-Z]{2}$/.test(code)) return Promise.resolve(known(code));
    const suffix = code === 'GB' ? 'uk' : code.toLowerCase();
    return fetch(playlistRoot + suffix + '.m3u', {signal}).then(response => {
      if (!response.ok) throw new Error('Regional playlist unavailable');
      return response.text();
    }).then(text => parsePlaylist(text, code).concat(known(code)));
  }
  function showMatches(item, country) {
    if (country === 'world' || (item.countries || []).includes(country)) return true;
    const label = String(item.country || '').toLowerCase();
    return label.split(/[,;/]/).some(value => {
      const key = value.trim();
      return key === country.toLowerCase() || key === nameFor(country).toLowerCase() ||
        (country === 'US' && /^(usa|united states of america)$/.test(key)) ||
        (country === 'GB' && /^(uk|gbr|united kingdom)$/.test(key));
    });
  }
  window.ZukiBoxTV = {loadRegions, countries: () => regions.countries, defaultCountry, nameFor, known, load, loadRegional,
    showMatches, english, audioRank, listsEnglishOnly, languageName, audioLabel,
    broadcasterOptions: () => broadcasterOptions.map(channel)};
})();
