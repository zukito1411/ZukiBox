(function () {
  'use strict';

  const providers = {
    vidsrc: {name: 'VidSrc', origin: 'https://vidsrc.sh', prefix: '/embed'},
    vidfast: {name: 'VidFast', origin: 'https://vidfast.vc', prefix: ''},
    bingeapi: {name: 'BingeAPI', origin: 'https://bingeapi.st', prefix: '/embed'}
  };
  const backups = ['vidfast', 'bingeapi'];
  const imdbId = value => /^tt\d{7,12}$/.test(value || '');
  const positive = value => Number.isInteger(value) && value > 0 && value <= 99999;
  const routePattern = /^\/(movie\/(tt\d{7,12})|tv\/(tt\d{7,12})\/([1-9]\d{0,4})\/([1-9]\d{0,4}))$/;

  function provider(key) {
    return Object.prototype.hasOwnProperty.call(providers, key) ? providers[key] : null;
  }

  function source(item) {
    const entry = item.embed || item.vidsrc;
    const key = item.embed ? entry.provider : 'vidsrc';
    return entry && provider(key) && imdbId(entry.id) && ['movie', 'tv'].includes(entry.type) ? {...entry, provider: key} : null;
  }

  function playerPath(item) {
    const entry = source(item);
    if (!entry) return '';
    const prefix = '/player' + (entry.provider === 'vidsrc' ? '' : '/' + entry.provider);
    const picked = item.episodeInfo;
    if (entry.type === 'movie' && !picked) return prefix + '/movie/' + entry.id;
    if (entry.type === 'tv' && picked && positive(picked.season) && positive(picked.number)) {
      return prefix + '/tv/' + entry.id + '/' + picked.season + '/' + picked.number;
    }
    return '';
  }

  function choices(item, type, id) {
    if (!imdbId(id) || !['movie', 'series'].includes(type)) return [];
    const {title, year, image, background, category, country, description, genres, genre,
      dramaSeries, votes, service, searchTitles} = item;
    const series = type === 'series';
    const picked = series && item.episodeInfo;
    return backups.map(key => {
      const entry = {
        id: key + '-' + id, kind: 'embed', title, year, image, background, category, country,
        description, genres, genre, dramaSeries, votes, service, searchTitles, imdbId: id,
        provider: providers[key].name, format: series ? 'Series' : 'Movie',
        embed: {id, type: series ? 'tv' : 'movie', provider: key}
      };
      return picked && positive(picked.season) && positive(picked.number) ? episodeItem(entry, picked) : entry;
    });
  }

  function episodeItem(item, picked) {
    const entry = source(item);
    return {...item, id: entry.provider + '-' + entry.id + ':' + picked.season + ':' + picked.number,
      format: 'S' + picked.season + ' E' + picked.number, episodeInfo: picked};
  }

  function embedUrl(key, route, resumeAt) {
    const spec = provider(key);
    if (!spec || !routePattern.test(route)) return null;
    const url = new URL(spec.origin + spec.prefix + route);
    if (key === 'vidsrc') url.search = 'autoplay=1&ds_lang=en%2Ceng';
    else if (key === 'vidfast') url.search = 'autoPlay=true&sub=en&nextButton=false&autoNext=false&episodeSelector=false';
    else url.search = 'autoplay=1&sub_lang=eng&episodes=0&next=0&autonext=0';
    if (resumeAt > 0 && key !== 'bingeapi') url.searchParams.set('startAt', String(resumeAt));
    return url;
  }

  window.ZukiBoxEmbedSources = {provider, source, playerPath, choices, episodeItem, embedUrl, routePattern};
})();
