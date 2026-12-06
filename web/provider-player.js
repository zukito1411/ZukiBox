(function () {
  'use strict';

  const embeds = window.ZukiBoxEmbedSources;
  const params = new URLSearchParams(location.search);
  const sourceKey = params.get('source') || 'vidsrc';
  const provider = embeds.provider(sourceKey);
  const origin = provider?.origin;
  const name = provider?.name || 'This source';
  const route = params.get('video') || '';
  const video = provider && embeds.routePattern.exec(route);
  const get = id => document.getElementById(id);
  const stage = get('stage');
  let frame = get('source');
  const back = get('back');
  const play = get('play');
  const source = get('source-controls');
  const alternate = get('alternate');
  const notice = get('status');
  const reconnectStatus = get('reconnect-status');
  const seek = get('seek');
  const {mount, time} = window.ZukiBoxPlayerControls;
  let frameReady = false;
  let connected = false;
  let playing = false;
  let started = false;
  let usingSourceControls = false;
  let scrubbing = false;
  let position = /^\d{1,7}$/.test(params.get('resumeAt') || '') ? Number(params.get('resumeAt')) : 0;
  let duration = 0;
  let resumeTarget = 0;
  let resumeUntil = 0;
  let loadTimer;
  let loadRetries = 0;
  let retryingLoad = false;
  let playbackTimer;
  let stallAttempts = 0;
  let startingEpisode = Boolean(video && (position || video[3] && params.get('startEpisode') === '1'));
  let playRequested = startingEpisode;
  let suspended = false;
  let leaving = false;
  let blocked = false;
  let pendingAction;
  const controls = mount(stage, source, () => playing && !usingSourceControls && !scrubbing);
  frame.title = name + ' player';
  source.textContent = name + ' controls';

  function send(action) {
    if (!video || !frame.contentWindow) return;
    const seekCommand = /^seek(\d+)$/.exec(action);
    const command = seekCommand ? 'seek' : action;
    const seconds = seekCommand ? Number(seekCommand[1]) : undefined;
    const message = sourceKey === 'vidsrc' ? {player: true, action} : sourceKey === 'vidfast' ?
      {command, time: seconds} : {source: 'bingeapi_player_command', command, value: seconds};
    frame.contentWindow.postMessage(message, origin);
  }

  function syncTimeline() {
    get('timeline').hidden = duration <= 0;
    get('rewind').hidden = get('forward').hidden = duration <= 0;
    if (!duration) return;
    seek.max = String(Math.ceil(duration));
    if (!scrubbing) seek.value = String(Math.floor(position));
    const elapsed = time(scrubbing ? Number(seek.value) : position);
    seek.setAttribute('aria-valuetext', elapsed + ' of ' + time(duration));
    get('position').textContent = elapsed;
    get('duration').textContent = time(duration);
  }

  function seekTo(seconds) {
    if (!connected || !duration || !Number.isFinite(seconds)) return;
    resumeTarget = 0;
    position = Math.round(Math.max(0, Math.min(seconds, duration)));
    send('seek' + position);
    syncTimeline();
  }

  function useSourceControls() {
    if (!frameReady) return false;
    if (usingSourceControls) return true;
    usingSourceControls = true;
    scrubbing = false;
    const focusedInSource = document.activeElement === frame;
    controls.hide(focusedInSource);
    if (!focusedInSource) frame.focus({preventScroll: true});
    return true;
  }

  function wakeControls() {
    return !usingSourceControls && controls.show();
  }

  function showControls() {
    const returningFromSource = usingSourceControls;
    usingSourceControls = false;
    controls.show();
    if (returningFromSource || document.activeElement === frame || document.activeElement === stage) {
      (play.hidden ? back : play).focus({preventScroll: true});
    }
  }

  function backFromSource() {
    if (!usingSourceControls && !stage.classList.contains('controls-hidden')) return false;
    showControls();
    return true;
  }

  function requestAction(action) {
    if (leaving) return;
    if (action !== 'play') {
      leaving = true;
      clearTimeout(loadTimer);
      clearTimeout(playbackTimer);
      if (action === 'alternate') notice.textContent = 'Checking other sources…';
    }
    pendingAction = {name: action};
    location.assign('/control');
  }

  function retryLoad() {
    if (retryingLoad || leaving || blocked) return;
    clearTimeout(loadTimer);
    clearTimeout(playbackTimer);
    retryingLoad = true;
    loadRetries++;
    frameReady = connected = false;
    play.hidden = true;
    source.disabled = true;
    notice.textContent = '';
    reconnectStatus.textContent = navigator.onLine === false ? 'You’re offline. Waiting to reconnect…' : 'Reconnecting to ' + name + '…';
    showControls();
    scheduleReload();
  }

  function scheduleReload() {
    if (suspended) return;
    loadTimer = setTimeout(() => {
      if (navigator.onLine === false) {
        reconnectStatus.textContent = 'You’re offline. Waiting to reconnect…';
        scheduleReload();
      } else start();
    }, 1000 * 2 ** Math.min(loadRetries - 1, 4));
  }

  function watchPlayback(delay) {
    clearTimeout(playbackTimer);
    if (suspended || leaving || blocked || !playRequested || retryingLoad) return;
    playbackTimer = setTimeout(() => {
      if (stallAttempts >= 2 || navigator.onLine === false) {
        retryLoad();
        return;
      }
      stallAttempts++;
      reconnectStatus.textContent = 'Reconnecting to ' + name + '…';
      send('play');
      watchPlayback(16000);
    }, delay);
  }

  function start() {
    retryingLoad = false;
    frameReady = connected = playing = started = false;
    if (loadRetries) startingEpisode = playRequested;
    stallAttempts = 0;
    resumeTarget = Math.floor(position);
    resumeUntil = 0;
    play.textContent = 'Play';
    if (!loadRetries) notice.textContent = 'Loading ' + name + '…';
    stage.focus({preventScroll: true});
    if (!suspended) loadTimer = setTimeout(retryLoad, 16000);

    const next = frame.cloneNode(false);
    next.addEventListener('load', () => {
      if (next !== frame || connected || retryingLoad || leaving) return;
      frameReady = true;
      clearTimeout(loadTimer);
      play.hidden = false;
      source.disabled = false;
      if (playRequested && !suspended) pressSourcePlay();
      else {
        reconnectStatus.textContent = '';
        notice.textContent = 'Press Play or select Play in ' + name + '.';
        if (document.activeElement === stage) play.focus({preventScroll: true});
      }
    }, {once: true});
    const url = embeds.embedUrl(sourceKey, route, resumeTarget);
    if (loadRetries) url.searchParams.set('zukibox_attempt', Date.now().toString());
    next.src = url.href;
    frame.replaceWith(next);
    frame = next;
  }

  function waitForStart() {
    playRequested = true;
    watchPlayback(16000);
  }

  function pressSourcePlay() {
    if (!useSourceControls()) return;
    waitForStart();
    requestAction('play');
  }

  function pausePlayback() {
    startingEpisode = false;
    playRequested = false;
    clearTimeout(playbackTimer);
    reconnectStatus.textContent = '';
    send('pause');
  }

  function embedUnavailable(status) {
    if (blocked || leaving) return;
    blocked = true;
    clearTimeout(loadTimer);
    clearTimeout(playbackTimer);
    frameReady = playing = false;
    play.hidden = true;
    source.disabled = true;
    duration = 0;
    syncTimeline();
    frame.remove();
    reconnectStatus.textContent = '';
    notice.textContent = status === 404 || status === 410 ?
      (video[3] ? 'This episode is unavailable on ' : 'This movie is unavailable on ') + name + '.' :
      name + ' could not open this title.';
    showControls();
    alternate.focus({preventScroll: true});
  }

  window.addEventListener('message', event => {
    if (!video || blocked || leaving || retryingLoad || event.origin !== origin || event.source !== frame.contentWindow) return;
    const message = event.data;
    if (!message || typeof message !== 'object') return;
    let status, progress, length;
    if (sourceKey === 'vidsrc') {
      if (message.type !== 'PLAYER_EVENT' || !message.data) return;
      const {player_info: info, player_status, player_progress, player_duration} = message.data;
      if (!info || info.imdb !== (video[2] || video[3]) ||
          (video[3] && (Number(info.season) !== Number(video[4]) || Number(info.episode) !== Number(video[5])))) return;
      status = player_status;
      progress = player_progress;
      length = player_duration;
    } else if (sourceKey === 'vidfast') {
      if (message.type !== 'PLAYER_EVENT' || !message.data) return;
      const update = message.data;
      const statuses = {play: 'playing', pause: 'paused', seeked: 'seeked', ended: 'completed',
        timeupdate: update.playing ? 'playing' : 'seeked'};
      if (video[3] && (update.season != null && Number(update.season) !== Number(video[4]) ||
          update.episode != null && Number(update.episode) !== Number(video[5]))) return;
      status = statuses[update.event];
      progress = update.currentTime;
      length = update.duration;
    } else {
      if (message.source !== 'bingeapi_player') return;
      if (message.event === 'error') {
        if (!playing && typeof message.info === 'string' && /no sources|all servers|could not be found|unavailable/i.test(message.info)) {
          embedUnavailable(404);
        }
        return;
      }
      const statuses = {play: 'playing', pause: 'paused', ended: 'completed', seek: 'seeked',
        time: playing ? 'playing' : 'seeked', duration: 'seeked'};
      status = statuses[message.event];
      progress = message.event === 'time' || message.event === 'seek' ? message.info : undefined;
      length = message.event === 'duration' ? message.info : undefined;
    }
    if (!['playing', 'paused', 'seeked', 'completed'].includes(status)) return;
    const wasPlaying = playing;
    const first = !connected;
    connected = true;
    frameReady = true;
    source.disabled = false;
    clearTimeout(loadTimer);
    if (status !== 'seeked') playing = status === 'playing';
    if (status === 'playing' || status === 'completed') startingEpisode = false;
    if (status !== 'seeked') playRequested = playing || startingEpisode;
    const justStarted = playing && !started;
    started = started || playing;
    play.hidden = false;
    if (Number.isFinite(length) && length > 0) duration = length;
    if (resumeTarget && Number.isFinite(progress) && progress >= 0) {
      if (progress >= resumeTarget - 4 || duration && resumeTarget >= duration || status === 'seeked' || status === 'completed' ||
          resumeUntil && Date.now() >= resumeUntil) resumeTarget = 0;
      else if (playing && !resumeUntil) {
        send('seek' + resumeTarget);
        resumeUntil = Date.now() + 8000;
      }
    }
    const accepted = !resumeTarget && Number.isFinite(progress) && progress >= 0;
    const advanced = accepted && progress > position + .1;
    if (!playing || !wasPlaying || advanced || status === 'seeked') {
      reconnectStatus.textContent = '';
      notice.textContent = '';
      if (playing) {
        loadRetries = 0;
        stallAttempts = 0;
        watchPlayback(30000);
      } else if (!startingEpisode) clearTimeout(playbackTimer);
    }
    play.textContent = playing ? 'Pause' : 'Play';
    if (accepted) {
      position = progress;
      window.ZukiBoxTrackProgress(position, duration, status !== 'playing');
    }
    syncTimeline();
    if (justStarted) useSourceControls();
    else if (!usingSourceControls && (first || wasPlaying !== playing)) controls.show();
    if (first && startingEpisode && !suspended) {
      useSourceControls();
      waitForStart();
      send('play');
    }
    if (status === 'completed' || status === 'playing') {
      window.ZukiBoxEpisodeEnded(status === 'completed');
    }
  });

  window.addEventListener('online', () => {
    if (!retryingLoad || suspended || leaving || blocked) return;
    clearTimeout(loadTimer);
    start();
  });

  window.addEventListener('blur', () => {
    // A click in the iframe can update activeElement after the outer window blurs.
    setTimeout(() => {
      if (document.activeElement !== frame || usingSourceControls || !useSourceControls()) return;
      if (!started) waitForStart();
    }, 0);
  });

  back.onclick = () => requestAction('back');
  alternate.onclick = () => requestAction('alternate');
  source.onclick = useSourceControls;
  play.onclick = () => {
    if (!frameReady) return;
    if (!connected) pressSourcePlay();
    else if (playing) pausePlayback();
    else {
      waitForStart();
      send('play');
    }
  };
  get('rewind').onclick = () => seekTo(position - 10);
  get('forward').onclick = () => seekTo(position + 10);
  seek.onpointerdown = () => { scrubbing = true; wakeControls(); };
  seek.oninput = () => { if (scrubbing) syncTimeline(); };
  seek.onchange = () => { scrubbing = false; seekTo(Number(seek.value)); wakeControls(); };
  window.addEventListener('pointerup', () => {
    if (scrubbing) { scrubbing = false; seekTo(Number(seek.value)); wakeControls(); }
  });
  window.addEventListener('pointercancel', () => {
    if (!scrubbing) return;
    scrubbing = false;
    syncTimeline();
    wakeControls();
  });
  stage.addEventListener('pointermove', wakeControls);
  stage.addEventListener('pointerdown', wakeControls);

  function key(key, repeat) {
    if (key === 'Menu' || key === 'ContextMenu') { showControls(); return true; }
    if (key === 'Enter' && repeat) return true;
    const navigation = key.startsWith('Arrow') || key === 'Enter';
    const scroll = key === 'PageUp' || key === 'PageDown';
    if (key === 'Captions') return !repeat && useSourceControls() ? 'source-settings' : true;
    if ((navigation || scroll) && (usingSourceControls || (started && stage.classList.contains('controls-hidden')))) {
      useSourceControls();
      return 'source-pointer';
    }
    const hidden = wakeControls();
    const active = document.activeElement;
    const direction = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0;
    if (navigation) {
      if (hidden) return true;
      const row = Array.from(stage.querySelectorAll('.player-tools button:not([hidden]):not(:disabled)'));
      const middle = get('timeline').hidden ? null : seek;
      if (key === 'Enter') {
        if (active === source) return useSourceControls() ? 'source-settings' : true;
        if (active === seek) play.click();
        else if (active && active.tagName === 'BUTTON') active.click();
      } else if (key === 'ArrowUp') {
        (row.includes(active) && middle || back).focus();
      } else if (key === 'ArrowDown') {
        (active === back && middle || row[0] || back).focus();
      } else if (direction) {
        if (active === seek) seekTo(position + direction * 10);
        else if (row.includes(active)) (row[row.indexOf(active) + direction] || active).focus();
      }
    } else if (key === 'MediaPlayPause') {
      if (!repeat) play.click();
    } else if (key === 'MediaPlay') {
      if (!repeat && connected && frameReady) {
        waitForStart();
        send('play');
      } else if (!repeat) pressSourcePlay();
    } else if (key === 'MediaPause') pausePlayback();
    else if (key === 'MediaFastForward') seekTo(position + 10);
    else if (key === 'MediaRewind') seekTo(position - 10);
    else return false;
    return true;
  }

  window.ZukiBoxRemote = {
    key,
    back: backFromSource,
    pause() {
      suspended = true;
      clearTimeout(loadTimer);
      clearTimeout(playbackTimer);
      send('pause');
    },
    resume() {
      if (!suspended || blocked || leaving) return;
      suspended = false;
      if (retryingLoad) scheduleReload();
      else if (!frameReady) loadTimer = setTimeout(retryLoad, 16000);
      else if (playRequested && !connected) pressSourcePlay();
      else if (playRequested) watchPlayback(playing ? 30000 : 16000);
    },
    embedFailed(url, transient, status) {
      if (frame.src !== url || leaving) return;
      if (transient) retryLoad();
      else embedUnavailable(status);
    },
    embedUnavailable,
    takeAction() {
      const action = pendingAction;
      pendingAction = null;
      return action && action.name === 'play' && playing ? null : action;
    }
  };
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' || event.key === 'BrowserBack') {
      event.preventDefault();
      if (!backFromSource()) back.click();
    } else if (key(event.key, event.repeat)) event.preventDefault();
  });
  if (video) start();
  else {
    source.hidden = alternate.hidden = true;
    notice.textContent = 'This stream could not be opened.';
    back.focus();
  }
})();
