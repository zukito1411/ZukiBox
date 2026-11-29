(function () {
  'use strict';

  let channel;
  let completed = false;
  window.addEventListener('message', event => {
    if (event.source !== null || event.data !== 'zukibox-episode-events' || event.ports.length !== 1) return;
    if (channel) channel.close();
    channel = event.ports[0];
    if (completed) channel.postMessage('completed');
  });

  window.ZukiBoxEpisodeEnded = value => {
    if (completed === value) return;
    completed = value;
    if (channel) channel.postMessage(completed ? 'completed' : 'playing');
  };
})();
