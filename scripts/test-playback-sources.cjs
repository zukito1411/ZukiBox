const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { createContext, runInContext } = require('node:vm');

const id = 'tt0012349';
const movie = {key: id, type: 'movie', title: 'The Kid', category: 'movies'};
function sources({fetch, match} = {}) {
  const window = {
    ZukiBoxCatalog: {},
    ZukiBoxVidSrc: {match: match || (() => Promise.resolve([]))}
  };
  const context = createContext({window, fetch, URL, URLSearchParams, AbortController, setTimeout, clearTimeout});
  for (const file of ['embed-sources.js', 'addons.js']) {
    runInContext(readFileSync(path.join(__dirname, '../web', file), 'utf8'), context, {filename: file});
  }
  return {embeds: window.ZukiBoxEmbedSources, addons: window.ZukiBoxAddons};
}

test('movie and episode links are confined to the configured players', () => {
  const {embeds} = sources();
  const [fast, binge] = embeds.choices(movie, 'movie', id);
  assert.equal(embeds.playerPath(fast), '/player/vidfast/movie/' + id);
  assert.equal(embeds.playerPath(binge), '/player/bingeapi/movie/' + id);
  assert.equal(embeds.playerPath({vidsrc: {id, type: 'movie'}}), '/player/movie/' + id);
  assert.equal(embeds.embedUrl('vidfast', '/movie/' + id, 21).searchParams.get('startAt'), '21');
  assert.equal(embeds.embedUrl('bingeapi', '/tv/' + id + '/2/3').pathname, '/embed/tv/' + id + '/2/3');
  const [series] = embeds.choices({title: 'Test show'}, 'series', id);
  assert.equal(embeds.playerPath(series), '');
  assert.equal(embeds.playerPath(embeds.episodeItem(series, {season: 2, number: 3})), '/player/vidfast/tv/' + id + '/2/3');
  assert.equal(embeds.embedUrl('constructor', '/movie/' + id), null);
  assert.equal(embeds.embedUrl('vidfast', '/movie/' + id + '?redirect=https://example.com'), null);
  assert.equal(embeds.embedUrl('vidfast', '/tv/' + id + '/0/1'), null);
});

test('catalog keeps and publishes both fallback players when VidSrc is down', async () => {
  const {addons} = sources({match: () => Promise.reject(new Error('VidSrc is down'))});
  const published = [];
  const pending = addons.indexedPlayers([movie], undefined, choices => published.push(...choices));
  assert.deepEqual(published.map(item => item.provider), ['VidFast', 'BingeAPI']);
  assert.deepEqual(Array.from(await pending, item => item.provider), ['VidFast', 'BingeAPI']);
});

test('movie details check PlavioHD by IMDb and report it only when a stream is returned', async () => {
  const calls = [];
  const {addons} = sources({fetch: async url => {
    calls.push(url);
    return {ok: true, json: async () => ({streams: [{url: 'https://media.example/test.mp4'}]})};
  }});
  const plavio = {url: 'https://hd.plavio.site/manifest.json', name: 'PlavioHD', id: 'community.plaviohd',
    resources: [{name: 'stream', types: ['movie'], prefixes: ['tt']}]};
  const choices = [];
  await addons.matchingSources([plavio], movie, 'movie', id, undefined, item => choices.push(item));
  assert.deepEqual(calls, ['https://hd.plavio.site/stream/movie/' + id + '.json']);
  assert.equal(choices[0].provider, 'PlavioHD');
  assert.equal(choices[0].direct, 'https://media.example/test.mp4');
});
