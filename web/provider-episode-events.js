(function () {
  'use strict';

  let channel;
  let completed = false;
  let sample;
  let sentAt = 0;

  function send(status) {
    if (!channel) return;
    channel.postMessage(JSON.stringify({status, ...sample}));
    sentAt = Date.now();
  }

  window.addEventListener('message', event => {
    if (event.source !== null || event.data !== 'zukibox-episode-events' || event.ports.length !== 1) return;
    if (channel) channel.close();
    channel = event.ports[0];
    if (completed || sample) send(completed ? 'completed' : 'progress');
  });

  window.ZukiBoxTrackProgress = (time, duration, flush = false) => {
    if (!Number.isFinite(time) || time < 0 || !Number.isFinite(duration) || duration <= 0) return;
    time = Math.min(time, duration);
    if (sample && sample.time === time && sample.duration === duration) return;
    sample = {time, duration};
    if (flush || Date.now() - sentAt >= 3000) send('progress');
  };
  window.ZukiBoxProviderPosition = () => sample || null;

  window.ZukiBoxEpisodeEnded = value => {
    if (completed === value) return;
    completed = value;
    send(completed ? 'completed' : 'playing');
  };
})();
