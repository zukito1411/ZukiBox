(function () {
  'use strict';

  const youtube = (id, title, category, year, format, provider, description, aliases) => ({
    id: 'yt-' + id, videoId: id, kind: 'youtube', title, category, year, format, provider, description,
    aliases: aliases || '', image: 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg',
    url: 'https://www.youtube.com/watch?v=' + id
  });

  const titles = [
    Object.assign(youtube('eRsGyueVLvQ', 'Sintel', 'cartoons', '2010', '15 min', 'Blender Studio',
      'A young traveler crosses a wild mountain landscape in search of the dragon she once called her friend.'), {
      direct: 'https://upload.wikimedia.org/wikipedia/commons/transcoded/7/79/Sintel_movie_-_Blender_Fondation.ogv/Sintel_movie_-_Blender_Fondation.ogv.480p.vp9.webm',
      url: 'https://video.blender.org/w/2PcJe5aZqozRvH7MJ8BTmC',
      genre: 'Fantasy adventure', credit: '© Blender Foundation · CC BY 3.0',
      license: 'https://creativecommons.org/licenses/by/3.0/', aliases: 'dragon animation short animated'
    }),
    youtube('1Ibe48SvM88', 'Four Sisters and a Wedding', 'movies', '2013', 'Full movie', 'ABS-CBN Star Cinema',
      'Four sisters reunite and hatch a plan to stop their younger brother’s wedding. Old family tensions quickly resurface.', 'pinoy filipino tagalog comedy drama'),
    youtube('1EBKSwYWVSw', 'SPY × FAMILY', 'anime', '2022', 'Season 1', 'Muse Asia',
      'A spy puts together a cover family with an assassin and a telepath. Everyone has something to hide.', 'spy x family spy family anya anime english sub'),
    youtube('jbPEBoeYfj0', 'Seven Sundays', 'movies', '2017', 'Full movie', 'ABS-CBN Star Cinema',
      'The Bonifacio siblings return home to spend Sundays with their father, where they face years of unspoken grievances.', 'pinoy filipino tagalog family drama 7 sundays'),
    youtube('kd1CecXz1I0', 'One-Punch Man', 'anime', '2015', 'Seasons 1–2', 'Muse Asia',
      'Saitama can beat almost any foe in a single punch. Finding a challenge is a much bigger problem.', 'one punch man opm anime action saitama'),
    youtube('UQ7ZE-mGu6c', 'Shaun the Sheep', 'cartoons', '', 'Full episode', 'Shaun the Sheep Official',
      'In “Bitzer From the Black Lagoon,” strange things start happening around the pond on Mossy Bottom Farm.', 'aardman bitzer from the black lagoon kids stop motion english'),
    youtube('BvMJ0fNzIok', 'Hello, Love, Goodbye', 'movies', '2019', 'Full movie', 'ABS-CBN Star Cinema',
      'Two Filipino workers in Hong Kong fall for each other while planning very different futures.', 'hello love goodbye kathryn bernardo alden richards pinoy romance tagalog'),
    youtube('Y2kGBN52p58', 'Campfire Cooking in Another World', 'anime', '2023', 'Complete series', 'Muse Asia',
      'A traveler summoned to a fantasy world survives with a peculiar skill that lets him order modern groceries.', 'campfire cooking in another world with my absurd skill isekai anime cooking fel'),
    Object.assign(youtube('aqz-KE-bpKQ', 'Big Buck Bunny', 'cartoons', '2008', '10 min', 'Blender Studio',
      'A peaceful rabbit decides he has had enough of the small animals that spoil his woodland afternoon.', 'kids bunny animated comedy short'), {
      direct: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
      credit: '© Blender Foundation · CC BY 3.0', license: 'https://creativecommons.org/licenses/by/3.0/'
    }),
    youtube('AVd2U3YgBfg', 'Starting Over Again', 'movies', '2014', 'Full movie', 'ABS-CBN Star Cinema',
      'A former couple crosses paths again years after their breakup and has to reckon with what happened.', 'pinoy filipino tagalog piolo pascual romance'),
    youtube('dCEWMSK73KA', 'SPY × FAMILY · English Dub', 'anime', '2022', 'Season 1', 'Muse Asia',
      'The Forger family’s first season with English audio.', 'spy x family spy family anya anime dubbed english dub'),
    youtube('kMq4ZGY02QY', 'Frieren: Beyond Journey’s End', 'anime', '2023', 'Season 1', 'Muse Asia',
      'An elf mage retraces an old adventure and makes a new one with two young companions.', 'frieren sousou no frieren complete'),
    youtube('a_7MrNbYd4o', 'Frieren: Beyond Journey’s End · Season 2', 'anime', '2026', 'Season 2', 'Muse Asia',
      'Frieren and her companions continue their journey north.', 'frieren sousou no frieren season 2'),
    youtube('1ecHNmAnfw8', 'DAN DA DAN', 'anime', '2024', 'Season 1', 'Muse Asia',
      'Two students investigate aliens and ghosts and discover more than they bargained for.', 'dandadan dan da dan anime'),
    youtube('DzvvWf3TN5g', 'Shangri-La Frontier', 'anime', '2023', 'Season 1', 'Muse Asia',
      'A gamer takes on a new virtual world after mastering notoriously difficult games.', 'shangri la frontier anime complete'),
    youtube('s2uu1gWGCAg', 'Shangri-La Frontier · Season 2', 'anime', '2024', 'Season 2', 'Muse Asia',
      'Sunraku returns to the game with new challenges and rivals.', 'shangri la frontier anime'),
    Object.assign(youtube('idHECT5ECz4', 'Maria Clara at Ibarra', 'shows', '2022', 'Episode 1', 'GMA Network',
      'A student wakes up inside the world of Noli Me Tángere.', 'filipino tagalog drama series kapitbahay'), {country: 'PH'}),
    Object.assign(youtube('YhzqLS8Cx0U', 'Pangako Sa ’Yo', 'shows', '2015', 'Episode 1', 'ABS-CBN Entertainment',
      'Two people fall in love as their families’ pasts come back into view.', 'pangako sayo filipino tagalog drama series'), {country: 'PH'}),
    Object.assign(youtube('Ib2Fm4CxY7U', '2 Days & 1 Night', 'shows', '2020', 'Season 4', 'KBS WORLD TV',
      'The cast takes a trip with games and challenges along the way.', 'two days one night korean variety travel'), {country: 'KR'}),
    {
      id: 'nasa-explorers', title: 'NASA Explorers', kind: 'external', category: 'shows', country: 'US',
      provider: 'NASA+', format: 'Free documentary series', genre: 'Science', aliases: 'space nature nasa documentary',
      description: 'Follow NASA scientists and engineers as they prepare for missions and study our solar system.',
      url: 'https://plus.nasa.gov/series/nasa-explorers/'
    },
    youtube('ggxt0n53EzY', 'Mr. Bean Animated', 'cartoons', '', 'Full episode', 'Mr Bean',
      'In “In The Pink,” Mr. Bean finds a surprise visitor and comes up with a very Bean-like plan.', 'mr bean animated series kids in the pink'),
    Object.assign(youtube('OHOpb2fS-cM', 'Tears of Steel', 'movies', '2012', '12 min', 'Blender Studio',
      'In a futuristic Amsterdam, a group of scientists tries to save a city overrun by machines.', 'live action robot sci-fi science fiction blender short'), {
      direct: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
      credit: '© Blender Foundation · CC BY 3.0', license: 'https://creativecommons.org/licenses/by/3.0/'
    }),
    {
      id: 'ia-Night_Of_The_Living_Dead_raw_HD_WS', archiveId: 'Night_Of_The_Living_Dead_raw_HD_WS',
      title: 'Night of the Living Dead', category: 'movies', kind: 'archive', year: '1968',
      format: 'Full movie', provider: 'Internet Archive', genre: 'Horror', aliases: 'zombie classic george romero',
      description: 'A group of strangers take shelter in a farmhouse as the dead close in around them.',
      image: 'https://archive.org/services/img/Night_Of_The_Living_Dead_raw_HD_WS',
      url: 'https://archive.org/details/Night_Of_The_Living_Dead_raw_HD_WS'
    }
  ];
  [
    ['Spring', '2019', '8 min', 'a/a5', 'Spring_-_Blender_Open_Movie.webm', 'by/4.0'],
    ['Caminandes: Gran Dillama', '2013', '2 min', '8/8b', 'Caminandes%2C_Gran_Dillama_-_Blender_Foundation.webm', 'by-sa/3.0'],
    ['Glass Half', '2015', '3 min', '8/82', 'Glass_Half_-_3D_animation_with_OpenGL_cartoon_rendering.webm', 'by/3.0']
  ].forEach(([title, year, format, folder, file, license]) => {
    const path = folder + '/' + file;
    titles.push({
      id: 'blender-' + folder.replace('/', '-'), title, year, format, category: 'cartoons', kind: 'file',
      provider: 'Blender Studio', genre: 'Animation', credit: '© Blender Foundation',
      license: 'https://creativecommons.org/licenses/' + license + '/',
      image: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/' + path + '/500px-' + file + '.jpg',
      direct: 'https://upload.wikimedia.org/wikipedia/commons/transcoded/' + path + '/' + file + '.480p.vp9.webm',
      url: 'https://commons.wikimedia.org/wiki/File:' + file
    });
  });
  const openArchive = [
    ['Haxan_tinted_and_subtitled', 'Häxan', '1922', 'movies', 'Horror'],
    ['TerrorByNight1946', 'Terror by Night', '1946', 'movies', 'Mystery'],
    ['DressedToKill1946', 'Dressed to Kill', '1946', 'movies', 'Mystery'],
    ['TheWomanInGreen1945', 'The Woman in Green', '1945', 'movies', 'Mystery'],
    ['TheBrainThatWouldntDie_165', 'The Brain That Wouldn’t Die', '1962', 'movies', 'Horror'],
    ['Fog_island_1945', 'Fog Island', '1945', 'movies', 'Mystery'],
    ['The_Four_Horsemen_of_the_Apocalypse', 'The Four Horsemen of the Apocalypse', '1921', 'movies', 'Drama'],
    ['PhiloVanceTheKennelMurderCase1933', 'The Kennel Murder Case', '1933', 'movies', 'Mystery'],
    ['Little_Audrey', 'Little Audrey: The Lost Dream', '1949', 'cartoons', 'Family'],
    ['Sita04_BattleofLanka', 'Sita Sings the Blues: Battle of Lanka', '', 'cartoons', 'Animation']
  ];
  openArchive.forEach(([archiveId, title, year, category, genre]) => {
    titles.push({
      id: 'ia-' + archiveId, archiveId, title, year, category, genre, kind: 'archive',
      format: category === 'movies' ? 'Full movie' : 'Animated short', provider: 'Internet Archive',
      image: 'https://archive.org/services/img/' + archiveId, url: 'https://archive.org/details/' + archiveId
    });
  });

  const sectionNames = {movies: 'Movies', anime: 'Anime', cartoons: 'Cartoons', shows: 'TV Shows'};
  const providers = [
    {name: 'Star Cinema', caption: 'Filipino full movies', category: 'movies', href: 'https://www.youtube.com/@ABSstarcinema'},
    {name: 'Muse Asia', caption: 'Licensed anime', category: 'anime', href: 'https://www.youtube.com/@MuseAsia'},
    {name: 'Shaun the Sheep', caption: 'Official cartoons', category: 'cartoons', href: 'https://www.youtube.com/@shaunthesheep'},
    {name: 'Blender Studio', caption: 'Open animated films', category: 'cartoons', href: 'https://studio.blender.org/films/'},
    {name: 'Internet Archive', caption: 'Public domain & openly licensed films', category: 'movies', href: 'https://archive.org/details/feature_films'},
    {name: 'Wikimedia Commons', caption: 'Open video library', category: 'cartoons', href: 'https://commons.wikimedia.org/wiki/Category:Video_files'},
    {name: 'Plex Free Movies & Shows', caption: 'Ad-supported · regional catalog', category: 'all', href: 'https://watch.plex.tv/on-demand'}
  ];

  const clean = value => String(Array.isArray(value) ? value[0] || '' : value || '').trim();
  const norm = value => clean(value).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '')
    .replace(/×/g, 'x').replace(/&/g, ' and ').replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
  const trim = (value, max) => clean(value).replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&amp;/g, ' ').replace(/\s+/g, ' ').slice(0, max);
  const queryTokens = term => norm(term).split(' ').filter(Boolean);
  const titleWords = value => value.split(' ').filter(word => word && !/^(?:a|an|the|of|and)$/.test(word));
  const origins = [
    {code: 'KR', language: 'Korean', names: ['south korean', 'south korea', 'republic of korea', 'korea republic of', 'korean', 'korea']},
    {code: 'JP', language: 'Japanese', names: ['japan', 'japanese']},
    {code: 'CN', language: 'Chinese', names: ['china', 'chinese', 'mandarin']},
    {code: 'TH', language: 'Thai', names: ['thailand', 'thai']},
    {code: 'PH', language: 'Tagalog', names: ['philippines', 'filipino', 'pinoy', 'tagalog']},
    {code: 'IN', language: 'Hindi', names: ['india', 'indian', 'hindi', 'bollywood']}
  ];
  const genres = new Map([
    ['action', 'Action'], ['adventure', 'Adventure'], ['animation', 'Animation'],
    ['comedy', 'Comedy'], ['comedies', 'Comedy'], ['crime', 'Crime'], ['documentary', 'Documentary'],
    ['documentaries', 'Documentary'], ['drama', 'Drama'], ['dramas', 'Drama'], ['family', 'Family'],
    ['fantasy', 'Fantasy'], ['history', 'History'], ['historical', 'History'], ['horror', 'Horror'],
    ['mystery', 'Mystery'], ['romance', 'Romance'], ['romantic', 'Romance'], ['sci fi', 'Science Fiction'],
    ['scifi', 'Science Fiction'], ['science fiction', 'Science Fiction'], ['thriller', 'Thriller'],
    ['thrillers', 'Thriller'], ['war', 'War'], ['western', 'Western'], ['westerns', 'Western']
  ]);
  const types = new Map([
    ['tv show', 'shows'], ['tv shows', 'shows'], ['tv series', 'shows'],
    ['movie', 'movies'], ['movies', 'movies'], ['film', 'movies'], ['films', 'movies'],
    ['tv', 'shows'], ['series', 'shows'], ['show', 'shows'], ['shows', 'shows'],
    ['anime', 'anime'], ['cartoon', 'cartoons'], ['cartoons', 'cartoons']
  ]);
  const services = {
    netflix: ['netflix', 'Netflix'], disney: ['disney-plus', 'Disney+'], 'disney plus': ['disney-plus', 'Disney+'],
    'hbo max': ['hbo-max', 'HBO Max'], 'prime video': ['prime-video', 'Prime Video'],
    'apple tv plus': ['apple-tv-plus', 'Apple TV+'], 'apple tv': ['apple-tv-plus', 'Apple TV+']
  };
  const alternateNames = {
    'one punch man': ['OnePunchMan', 'Wanpanman'],
    'frieren beyond journeys end': ['Sousou no Frieren'],
    'spy x family': ['Spy Family'],
    'dan da dan': ['Dandadan'],
    'shangri la frontier': ['Shangrila Frontier']
  };
  const isFeatureTitle = value => !/\b(?:official trailer|teaser trailer|official teaser|music video|behind the scenes|making of the movie|deleted scenes|movie clips?|movie review|movie recap|fan edit|interview with|premiere special|red carpet premiere)\b/i.test(value) &&
    !/(?:[|·:–—-]\s*|\b(?:official|full)\s+)(?:trailer|teaser|recap|review|soundtrack|lyrics|excerpt)(?:\b|$)/i.test(value);

  function searchTopic(term) {
    let text = norm(term).replace(/\b(?:tv|television) dramas?\b/, 'drama');
    if (!text) return null;
    const serviceName = text.replace(/ (?:tv shows|shows|series|movies|films)$/, '');
    if (Object.prototype.hasOwnProperty.call(services, serviceName)) {
      const [service, label] = services[serviceName];
      const category = /(?:movies|films)$/.test(text) ? 'movies' : text === serviceName ? '' : 'shows';
      return {service, category, label: label + ' ' + (category === 'movies' ? 'movies' : category === 'shows' ? 'series' : 'titles')};
    }
    const compactDrama = text.match(/^([kcj])\s*dramas?(?=$| )/);
    if (compactDrama) text = {k: 'korean', c: 'chinese', j: 'japanese'}[compactDrama[1]] + ' drama' + text.slice(compactDrama[0].length);
    const origin = origins.find(item => item.names.some(name => text === name || text.startsWith(name + ' ')));
    if (origin) {
      const prefix = origin.names.find(name => text === name || text.startsWith(name + ' '));
      text = text.slice(prefix.length).trim();
    }
    let category = '';
    for (const [name, value] of types) {
      if (text !== name && !text.endsWith(' ' + name)) continue;
      category = value;
      text = text.slice(0, -name.length).trim();
      break;
    }
    const genre = genres.get(text) || '';
    if (text && !genre || !origin && !category && !genre) return null;
    if (origin && genre === 'Drama' && !category) category = 'shows';
    const label = [origin && origin.language, genre && (origin ? genre.toLowerCase() : genre),
      category && !(origin && genre === 'Drama' && category === 'shows') && sectionNames[category].toLowerCase()]
      .filter(Boolean).join(' ');
    return {origin, genre, category, label};
  }

  function genreMatches(value, genre) {
    if (!genre) return true;
    const name = norm(genre);
    const words = ' ' + norm(Array.isArray(value) ? value.join(' ') : value) + ' ';
    return words.includes(' ' + name + ' ') ||
      name === 'science fiction' && /\bsci[ -]?fi\b/.test(words);
  }

  function hasGenre(item, genre) {
    if (!genre) return true;
    return [item, ...(item.alternates || [])].some(source =>
      genre === 'Drama' && source.dramaSeries ||
      genre === 'Animation' && ['anime', 'cartoons'].includes(source.category) ||
      genreMatches([source.genres, source.genre, source.aliases].filter(Boolean), genre));
  }

  function matchesTopic(item, topic) {
    return [item, ...(item.alternates || [])].some(source => matchesTopicSource(source, topic));
  }

  function matchesTopicSource(item, topic) {
    if (!item.title || !isFeatureTitle(item.title) || item.kind === 'live' || item.kind === 'external') return false;
    if (topic.service && topic.service !== item.service) return false;
    if (topic.category && !topic.service && item.category !== topic.category) return false;
    if (topic.origin) {
      const countries = String(item.country || '').replace(/Korea,\s*Republic of/i, 'Republic of Korea').split(/[,/|·]/).map(norm);
      if (!countries.some(country => country === norm(topic.origin.code) || topic.origin.names.includes(country))) return false;
    }
    if (topic.genre === 'Drama' && item.dramaSeries && item.category === 'shows') return true;
    return genreMatches(item.genres || item.genre, topic.genre);
  }

  function titleScore(title, query) {
    if (!title || !query) return 0;
    if (title === query) return 100;
    if (query.length < 3) return 0;
    if ((' ' + title + ' ').includes(' ' + query + ' ')) return title.startsWith(query + ' ') ? 86 : 78;
    if (title.replace(/ /g, '') === query.replace(/ /g, '')) return 96;
    if (/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+$/u.test(query) && title.includes(query)) return 79;
    const wanted = titleWords(query);
    const words = titleWords(title);
    if (!wanted.length) return 0;
    if (words.join(' ') === wanted.join(' ')) return 92;
    if (wanted.length === 1) return wanted[0].length >= 4 && words.some(word => word.startsWith(wanted[0])) ? 58 : 0;
    let position = 0;
    for (const word of words) {
      const token = wanted[position];
      if (word === token || position === wanted.length - 1 && token.length >= 4 && word.startsWith(token)) position++;
      if (position === wanted.length) return 69;
    }
    return 0;
  }
  function listingInfo(item) {
    const value = clean(item.title);
    const suffix = value.match(/\s*\(\s*((?:18|19|20)\d{2})\s*\)\s*$/);
    const title = norm(suffix ? value.slice(0, suffix.index) : value);
    return {title, year: String(item.year || suffix && suffix[1] || '')};
  }

  const match = (item, term) => {
    return Math.max(0, ...[item, ...(item.alternates || [])].map(source => matchTitle(source, term)));
  };

  function matchTitle(item, term) {
    const query = norm(term);
    const {title, year} = listingInfo(item);
    if (!query || !title || !isFeatureTitle(item.title)) return 0;
    const byYear = /^\d{4}$/.test(year) && query.endsWith(' ' + year) ? query.slice(0, -5) : '';
    const score = value => {
      const plain = norm(value);
      const joined = norm(String(value || '').replace(/([\p{L}\p{N}])[-‐‑](?=[\p{L}\p{N}])/gu, '$1'));
      return Math.max(titleScore(plain, query), titleScore(joined, query),
        byYear ? titleScore(plain, byYear) : 0);
    };
    const names = (Array.isArray(item.searchTitles) ? item.searchTitles : [])
      .concat(Object.prototype.hasOwnProperty.call(alternateNames, title) ? alternateNames[title] : []);
    let best = Math.max(score(item.title), titleScore(title, byYear || query));
    for (const name of names) best = Math.max(best, score(name) * .95);
    return best;
  }
  const safeArchiveId = value => /^[\w.-]{1,120}$/.test(value) && value !== '.' && value !== '..';
  const openLicense = value => {
    const license = clean(value).toLowerCase();
    if (/\bnot (?:in (?:the )?)?public domain\b|public domain status (?:is )?(?:unknown|uncertain|disputed)/.test(license)) return false;
    return /creativecommons\.org\/(licenses\/(by|by-sa|by-nc|by-nc-sa|by-nd|by-nc-nd)\/|publicdomain\/(mark|zero)\/)|\bpublic domain\b|\bcc[- ](?:by|zero)\b|^cc0$/.test(license);
  };
  const archiveType = value => /\banime\b|japanese animation/i.test(value) ? 'anime' : /\banimation\b|\bcartoons?\b|animated/i.test(value) ? 'cartoons' : 'movies';
  const yearFrom = value => (clean(value).match(/\b(?:18|19|20)\d\d\b/) || [''])[0];

  function getJson(url, signal) {
    return fetch(url, {signal}).then(response => {
      if (!response.ok) throw new Error('Source unavailable');
      return response.json();
    });
  }

  function searchArchive(term, signal, category) {
    const tokens = queryTokens(term);
    if (!tokens.length && !category) return Promise.resolve([]);
    const title = tokens.map(token => '"' + token + '"').join(' AND ');
    const licensed = '(licenseurl:creativecommons.org* OR licenseurl:https\\:\\/\\/creativecommons.org* OR licenseurl:http\\:\\/\\/creativecommons.org* OR rights:"public domain")';
    const collection = category === 'movies' ? 'collection:feature_films' :
      category === 'cartoons' ? 'collection:animationandcartoons' :
      '(collection:feature_films OR collection:animationandcartoons OR collection:classic_tv)';
    const q = ['mediatype:movies', title && 'title:(' + title + ')', collection, licensed].filter(Boolean).join(' AND ');
    const params = new URLSearchParams({q, output: 'json', rows: '30', page: '1'});
    if (!title) params.append('sort[]', 'downloads desc');
    ['identifier', 'title', 'description', 'year', 'date', 'subject', 'collection', 'licenseurl', 'rights'].forEach(field => params.append('fl[]', field));
    return getJson('https://archive.org/advancedsearch.php?' + params, signal).then(data => {
      if (!data.response || !Array.isArray(data.response.docs)) throw new Error('Archive search unavailable');
      return data.response.docs.filter(doc =>
        safeArchiveId(clean(doc.identifier)) &&
        trim(doc.title, 150) && isFeatureTitle(doc.title) && !/\b(?:trailer|teaser|review|reaction|excerpt)\b/i.test(doc.title) &&
        (openLicense(doc.licenseurl) || openLicense(doc.rights))
      ).map(doc => {
        const id = clean(doc.identifier);
        return {
          id: 'ia-' + id, archiveId: id, kind: 'archive', title: trim(doc.title, 150),
          category: category || (Array.isArray(doc.collection) && doc.collection.includes('classic_tv') ? 'shows' :
            archiveType([doc.subject, doc.collection].join(' '))), year: yearFrom(doc.year || doc.date),
          aliases: trim([doc.subject, doc.collection].join(' '), 240), format: 'Archive video',
          description: trim(doc.description, 420), provider: 'Internet Archive',
          image: 'https://archive.org/services/img/' + id, url: 'https://archive.org/details/' + id
        };
      }).filter(item => !term || match(item, term));
    });
  }

  function searchCommons(term, signal) {
    if (!queryTokens(term).length) return Promise.resolve([]);
    const params = new URLSearchParams({
      action: 'query', generator: 'search', gsrsearch: queryTokens(term).join(' ') + ' filetype:video',
      gsrnamespace: '6', gsrlimit: '22', prop: 'videoinfo', viprop: 'url|extmetadata|mime|size|derivatives',
      viurlwidth: '480', format: 'json', origin: '*'
    });
    return getJson('https://commons.wikimedia.org/w/api.php?' + params, signal).then(data => {
      if (data.error) throw new Error('Commons search unavailable');
      const pages = Object.values((data.query || {}).pages || {});
      return pages.map(page => {
        const video = (page.videoinfo || [])[0];
        if (!video) return null;
        const metadata = video.extmetadata || {};
        const tag = name => clean(metadata[name] && metadata[name].value);
        const title = page.title.replace(/^File:/, '').replace(/\.[\w]{2,5}$/, '').replace(/_/g, ' ');
        const description = trim(tag('ImageDescription'), 420);
        const categories = tag('Categories');
        const duration = Number(video.duration || 0);
        if (!openLicense(tag('LicenseUrl') + ' ' + tag('LicenseShortName'))) return null;
        if (!/\b(film|animation|cartoon|anime|movie|episode)\b/i.test([title, categories].join(' '))) return null;
        if (!Number.isFinite(duration) || duration < 240 || !isFeatureTitle(title) ||
            /\b(trailer|teaser|interview|making.of|clip|excerpt|reaction|review)\b/i.test(title)) return null;
        const encodings = ['480p.mp4', '360p.mp4', '480p.vp9.webm', '360p.vp9.webm', '480p.webm', '360p.webm'];
        const files = video.derivatives || [];
        const stream = encodings.map(key => files.find(file => file.transcodekey === key)).find(Boolean);
        return {
          id: 'wm-' + page.pageid, kind: 'file', title: title.slice(0, 150),
          category: archiveType(title + ' ' + categories), year: yearFrom(tag('DateTimeOriginal')),
          description, aliases: trim(categories, 180), format: duration ? Math.round(duration / 60) + ' min' : 'Open video',
          provider: 'Wikimedia Commons', credit: trim(tag('Artist'), 90) + (tag('LicenseShortName') ? ' · ' + trim(tag('LicenseShortName'), 60) : ''),
          license: tag('LicenseUrl'),
          image: video.thumburl, url: 'https://commons.wikimedia.org/wiki/' + encodeURIComponent(page.title.replace(/ /g, '_')),
          direct: (stream && stream.src) || video.url
        };
      }).filter(item => item && match(item, term));
    });
  }

  function resolveArchive(item, signal) {
    return getJson('https://archive.org/metadata/' + encodeURIComponent(item.archiveId), signal).then(data => {
      const meta = data.metadata || {};
      if (!openLicense(meta.licenseurl) && !openLicense(meta.rights)) throw new Error('Open license unavailable');
      if (meta['access-restricted-item'] === 'true' || meta['access-restricted-item'] === true) throw new Error('Restricted');
      const videos = (data.files || []).filter(file => /\.(mp4|m4v|webm)$/i.test(file.name) && !/(__ia_thumb|sample|preview|trailer)/i.test(file.name) && file.private !== 'true' && file.private !== true);
      videos.sort((a, b) => scoreArchiveFile(b) - scoreArchiveFile(a));
      if (!videos.length) throw new Error('Compatible video unavailable');
      const parts = videos[0].name.split('/').map(encodeURIComponent).join('/');
      return 'https://archive.org/download/' + encodeURIComponent(item.archiveId) + '/' + parts;
    });
  }

  function scoreArchiveFile(file) {
    const size = Number(file.size) || 0;
    const compatible = /h\.264|512kb mpeg4|mpeg4/i.test(file.format || '');
    return (compatible ? 2 : 0) + (size > 10e6 && size < 850e6 ? 2 : 0) + (file.source === 'derivative' ? 1 : 0);
  }

  window.ZukiBoxCatalog = {titles, providers, sectionNames, norm, match, listingInfo, isFeatureTitle, searchTopic, matchesTopic,
    genreMatches, hasGenre, searchArchive, searchCommons, resolveArchive};
})();
