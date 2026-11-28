(function () {
  'use strict';

  const playlistRoot = 'https://iptv-org.github.io/iptv/countries/';
  const directory = new Map();
  const trustedHosts = [
    'abscbn.com', 'abs-cbn.com', 'gmanetwork.com', 'net25.com', 'ptni.gov.ph', 'untvweb.com', 'cltv36.tv',
    'nhk.or.jp', 'france24.com', 'dw.com', 'tv5monde.com', 'arirang.com', 'cna.asia', 'channelnewsasia.com', 'mediacorp.sg',
    'abc.net.au', 'cbc.ca', 'radio-canada.ca', 'citynews.ca', 'cbsnews.com', 'lineup.cbsivideo.com',
    'bbc.co.uk', 'bbci.co.uk', 'pbs.org', 'nasa.gov', 'radiotelevisionmarti.com', 'telesurenglish.net',
    'rtve.es', 'zdf.de', 'ard.de', 'orf.at', 'svt.se', 'nrk.no', 'yle.fi', 'dr.dk', 'rte.ie',
    'rai.it', 'rtp.pt', 'tvn.cl', 'tvpublica.com.ar', 'sbt.com.br', 'ebc.com.br',
    'trt.net.tr', 'trtworld.com', 'alarabiya.net', 'aljazeera.com', 'kbs.co.kr', 'tvri.go.id', 'prasarbharati.gov.in'
  ];
  const trustedCdns = {
    'abcnews-livestreams.akamaized.net': /^ABC News Live\b/i,
    'abcnews-streams.akamaized.net': /^ABC News Live\b/i,
    'abc-news-dmd-streams-1.akamaized.net': /^ABC News\s*\(Australia\)/i,
    'citynewsregional.akamaized.net': /^CityNews\b/i,
    'amdlive-ch01.ctnd.com.edgesuite.net': /^Arirang TV\b/i
  };
  const premium = /\b(nick(?:elodeon|toons|jr\.?|online)|disney|netflix|national geographic|nat geo|sky (?:sports|cinema)|hbo|cinemax|star movies|showtime)\b/i;
  const pinned = [
    {name: 'France 24 English', country: 'FR', direct: 'https://live.france24.com/hls/live/2037218/F24_EN_HI_HLS/master_5000.m3u8', url: 'https://www.france24.com/en/live'},
    {name: 'DW English', country: 'DE', direct: 'https://dwamdstream103.akamaized.net/hls/live/2015526/dwstream103/index.m3u8', url: 'https://www.dw.com/en/live-tv/channel-english'},
    {name: 'NASA+ Live', country: 'US', url: 'https://plus.nasa.gov/live/', description: 'NASA mission coverage, launches, and space programming.'},
    {name: 'NHK WORLD-JAPAN', country: 'JP', url: 'https://www3.nhk.or.jp/nhkworld/en/live/', description: 'News, documentaries, and culture from NHK’s international public service.'},
    {name: 'ABS-CBN News Live', country: 'PH', url: 'https://www.youtube.com/@abscbnnews/live'},
    {name: 'GMA Integrated News Live', country: 'PH', url: 'https://www.youtube.com/@gmanews/live'}
  ];
  const initialRegions = [
    {code: 'AU', name: 'Australia'}, {code: 'CA', name: 'Canada'}, {code: 'FR', name: 'France'},
    {code: 'DE', name: 'Germany'}, {code: 'IN', name: 'India'}, {code: 'JP', name: 'Japan'},
    {code: 'PH', name: 'Philippines'}, {code: 'SG', name: 'Singapore'}, {code: 'KR', name: 'South Korea'},
    {code: 'GB', name: 'United Kingdom'}, {code: 'US', name: 'United States'}
  ];
  let regions = {countries: initialRegions, zones: {'Asia/Manila': 'PH'}};

  function loadRegions() {
    return fetch('regions.json').then(response => {
      if (!response.ok) throw new Error('Country data unavailable');
      return response.json();
    }).then(data => {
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
      id: 'live-' + entry.country + '-' + entry.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      title: entry.name, category: 'shows', country: entry.country, kind: entry.direct ? 'live' : 'external',
      direct: entry.direct, image: entry.image, url: entry.url, description: entry.description,
      provider: nameFor(entry.country), format: entry.direct ? 'Live' : 'Broadcaster site'
    };
  }
  function known(code) {
    return pinned.filter(entry => code === 'world' || code === entry.country).map(channel);
  }
  function approved(source, title) {
    const host = source.hostname.toLowerCase();
    if (source.protocol !== 'https:' || source.username || source.password ||
        !/\.(m3u8|mp4|webm)$/i.test(source.pathname) || premium.test(title)) return false;
    return trustedHosts.some(domain => host === domain || host.endsWith('.' + domain)) ||
      Object.prototype.hasOwnProperty.call(trustedCdns, host) && trustedCdns[host].test(title);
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
            if (approved(source, info.name)) items.push(channel({country, name: info.name, image: info.image, direct: source.href}));
          } catch (_) { /* Ignore invalid entries. */ }
        }
        info = null;
      }
    }
    return items;
  }
  function load(code, signal) {
    if (directory.has(code)) return Promise.resolve(directory.get(code));
    if (code === 'world') {
      const countries = ['PH', 'FR', 'DE', 'JP', 'US', 'CA', 'GB', 'AU', 'KR', 'SG'];
      return Promise.all(countries.map(country => load(country, signal).catch(() => []))).then(lists => {
        const items = lists.reduce((all, list) => all.concat(list), known(code));
        if (!signal || !signal.aborted) directory.set(code, items);
        return items;
      });
    }
    if (!/^[A-Z]{2}$/.test(code)) return Promise.resolve([]);
    const suffix = code === 'GB' ? 'uk' : code.toLowerCase();
    return fetch(playlistRoot + suffix + '.m3u', {signal}).then(response => {
      if (!response.ok) return '';
      return response.text();
    }).then(text => {
      const items = parsePlaylist(text, code).concat(known(code));
      directory.set(code, items);
      return items;
    });
  }
  function showMatches(item, country) {
    if (country === 'world') return true;
    const label = String(item.country || '').toLowerCase();
    return label.split(/[,;/]/).some(value => {
      const key = value.trim();
      return key === country.toLowerCase() || key === nameFor(country).toLowerCase() ||
        (country === 'US' && /^(usa|united states of america)$/.test(key)) ||
        (country === 'GB' && /^(uk|gbr|united kingdom)$/.test(key));
    });
  }
  window.ZukiBoxTV = {loadRegions, countries: () => regions.countries, defaultCountry, nameFor, known, load, showMatches};
})();
