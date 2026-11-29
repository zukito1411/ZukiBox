(function () {
  'use strict';

  const origin = 'https://vidsrc.sh';
  const route = new URLSearchParams(location.search).get('video') || '';
  const video = /^\/(movie\/(tt\d{7,12})|tv\/(tt\d{7,12})\/(\d{1,5})\/(\d{1,5}))$/.exec(route);
  const get = id => document.getElementById(id);
  const stage = get('stage');
  const frame = get('source');
  const back = get('back');
  const startPlay = get('start-play');
  const play = get('play');
  const source = get('source-controls');
  const retry = get('retry');
  const seek = get('seek');
  const {mount, time} = window.ZukiBoxPlayerControls;
  let frameReady = false;
  let connected = false;
  let playing = false;
  let started = false;
  let usingSourceControls = false;
  let scrubbing = false;
  let position = 0;
  let duration = 0;
  let startup;
  const controls = mount(stage, source, () => playing && !usingSourceControls && !scrubbing);

  function send(action) {
    if (video) frame.contentWindow.postMessage({player: true, action}, origin);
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
    position = Math.round(Math.max(0, Math.min(seconds, duration)));
    send('seek' + position);
    syncTimeline();
  }

  function useSourceControls() {
    if (!video || usingSourceControls) return;
    usingSourceControls = true;
    scrubbing = false;
    const focusedInSource = document.activeElement === frame;
    controls.hide(focusedInSource);
    if (!focusedInSource) frame.focus({preventScroll: true});
  }

  function wakeControls() {
    return !usingSourceControls && controls.show();
  }

  function showControls() {
    const returningFromSource = usingSourceControls;
    usingSourceControls = false;
    controls.show();
    if (returningFromSource || document.activeElement === frame || document.activeElement === stage) {
      (connected ? play : startPlay).focus();
    }
  }

  function waitForPlayback() {
    clearTimeout(startup);
    startup = setTimeout(() => {
      if (started) return;
      get('status').textContent = 'This stream hasn’t started. Try again or go back to choose another source.';
      retry.hidden = false;
    }, 16000);
  }

  function start() {
    if (!video) return;
    frameReady = connected = playing = started = scrubbing = false;
    position = duration = 0;
    play.hidden = retry.hidden = true;
    startPlay.hidden = false;
    get('status').textContent = 'Loading source…';
    syncTimeline();
    showControls();
    startPlay.focus();
    waitForPlayback();
    frame.src = origin + '/embed' + route + '?autoplay=1&ds_lang=en%2Ceng';
  }

  function pressSourcePlay() {
    if (!frameReady) return true;
    useSourceControls();
    waitForPlayback();
    return 'source-play';
  }

  frame.addEventListener('load', () => {
    if (!frame.hasAttribute('src') || connected) return;
    frameReady = true;
    clearTimeout(startup);
    retry.hidden = true;
    get('status').textContent = 'Press OK or tap Play.';
  });

  window.addEventListener('message', event => {
    if (!video || event.origin !== origin || event.source !== frame.contentWindow) return;
    const message = event.data;
    if (!message || message.type !== 'PLAYER_EVENT' || !message.data) return;
    const {player_info: info, player_status: status, player_progress: progress, player_duration: length} = message.data;
    if (!info || info.imdb !== (video[2] || video[3]) ||
        video[3] && (Number(info.season) !== Number(video[4]) || Number(info.episode) !== Number(video[5])) ||
        !['playing', 'paused', 'seeked', 'completed'].includes(status)) return;
    const wasPlaying = playing;
    const first = !connected;
    connected = true;
    if (status !== 'seeked') playing = status === 'playing';
    const justStarted = playing && !started;
    started = started || playing;
    const focusedStart = document.activeElement === startPlay;
    startPlay.hidden = true;
    play.hidden = false;
    if (started) {
      clearTimeout(startup);
      get('status').textContent = '';
      retry.hidden = true;
    }
    play.textContent = playing ? 'Pause' : 'Play';
    if (Number.isFinite(length) && length > 0) duration = length;
    if (Number.isFinite(progress) && progress >= 0) position = progress;
    syncTimeline();
    if (justStarted) useSourceControls();
    else if (!usingSourceControls && (first || wasPlaying !== playing)) {
      controls.show();
      if (focusedStart) play.focus();
    }
  });

  window.addEventListener('blur', () => {
    // A click in the iframe can update activeElement after the outer window blurs.
    setTimeout(() => {
      if (document.activeElement === frame) useSourceControls();
    }, 0);
  });

  back.onclick = () => location.assign('/exit');
  retry.onclick = start;
  startPlay.onclick = useSourceControls;
  source.onclick = () => {
    if (!video) return;
    useSourceControls();
    if (!started) waitForPlayback();
  };
  play.onclick = () => send(playing ? 'pause' : 'play');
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
    if (navigation && (usingSourceControls || started && stage.classList.contains('controls-hidden'))) {
      useSourceControls();
      return 'source-pointer';
    }
    const hidden = wakeControls();
    const active = document.activeElement;
    const direction = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0;
    if (navigation) {
      if (hidden) return true;
      const row = Array.from(stage.querySelectorAll('.player-tools button:not([hidden])'));
      let middle = startPlay.hidden ? null : startPlay;
      if (!middle && !get('timeline').hidden) middle = seek;
      if (key === 'Enter') {
        if (active === startPlay) return pressSourcePlay();
        if (active === source) {
          source.click();
          return 'show-source-pointer';
        }
        if (active === seek) play.click();
        else if (active.tagName === 'BUTTON') active.click();
      } else if (key === 'ArrowUp') {
        (row.includes(active) && middle || back).focus();
      } else if (key === 'ArrowDown') {
        (active === back && middle || row[0] || back).focus();
      } else if (direction) {
        if (active === seek) seekTo(position + direction * 10);
        else if (row.includes(active)) (row[row.indexOf(active) + direction] || active).focus();
      }
    } else if (key === 'MediaPlayPause') {
      if (repeat) return true;
      if (!connected) return pressSourcePlay();
      play.click();
    } else if (key === 'MediaPlay') {
      if (!connected) return repeat ? true : pressSourcePlay();
      send('play');
    } else if (key === 'MediaPause') send('pause');
    else if (key === 'MediaFastForward') seekTo(position + 10);
    else if (key === 'MediaRewind') seekTo(position - 10);
    else if (key === 'Captions' && video && !repeat) {
      source.click();
      return 'show-source-pointer';
    } else return false;
    return true;
  }

  window.ZukiBoxRemote = {key, pause: () => send('pause')};
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' || event.key === 'BrowserBack') {
      event.preventDefault();
      back.click();
    } else if (key(event.key, event.repeat)) event.preventDefault();
  });
  if (video) start();
  else {
    source.hidden = true;
    get('status').textContent = 'This stream could not be opened.';
    back.focus();
  }
})();
