(function (path, episode, audio) {
  'use strict';

  if (location.origin !== 'https://gogoanimes.org' || location.pathname !== path) return false;
  const player = document.getElementById('player');
  const button = Array.from(document.querySelectorAll('#w-episodes button[data-n]'))
    .find(element => element.dataset.n === episode && !element.disabled);
  const track = Array.from(document.querySelectorAll('.w-lang[data-lang]'))
    .find(element => element.dataset.lang === audio && !element.disabled);
  if (!player || !button || (audio === 'dub' && !track)) return false;

  // Use the watch page's episode controls so its embed keeps the required parent origin.
  button.click();
  if (track && track.getAttribute('aria-pressed') !== 'true') track.click();
  const frame = player.querySelector('iframe[src]');
  if (!frame) return false;
  const source = new URL(frame.src);
  if (source.origin !== 'https://play.gogoanimes.org' || source.pathname !== '/watch') return false;

  window.addEventListener('message', event => {
    if (event.origin !== source.origin || event.source !== frame.contentWindow) return;
    const update = event.data;
    if (!update || update.channel !== 'animo-player') return;
    if (update.event === 'ended') {
      window.ZukiBoxEpisodeEnded(true);
      return;
    }
    if (update.event !== 'time' && update.event !== 'watching-log') return;
    const time = update.event === 'time' ? update.time : update.currentTime;
    const duration = update.duration;
    if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0 || time < 0) return;
    window.ZukiBoxTrackProgress(time, duration);
    if (time >= duration) window.ZukiBoxEpisodeEnded(true);
    else if (time < duration - 2) window.ZukiBoxEpisodeEnded(false);
  });

  for (const [property, value] of Object.entries({
    position: 'fixed', inset: '0', width: '100%', height: '100%', 'z-index': '2147483647',
    margin: '0', padding: '0', 'min-height': '0', 'max-height': 'none', 'max-width': 'none', background: '#000'
  })) player.style.setProperty(property, value, 'important');
  Object.assign(frame.style, {position: 'absolute', inset: '0', width: '100%', height: '100%', border: '0'});
  document.documentElement.style.overflow = 'hidden';
  window.scrollTo(0, 0);
  const bounds = player.getBoundingClientRect();
  return bounds.left <= 1 && bounds.top <= 1 && bounds.right >= innerWidth - 1 && bounds.bottom >= innerHeight - 1;
})
