(function () {
  'use strict';

  function text(cue) {
    const plain = typeof cue.getCueAsHTML === 'function' ? cue.getCueAsHTML().textContent : cue.text;
    return String(plain || '').split('\n').map(line => line.trim().replace(/\s+/g, ' ')).filter(Boolean).join('\n');
  }

  function mount(video, layer) {
    let track;
    let delay = 0;
    let rate = 1;
    let timer;
    let cueIndex;

    function adjustedCues() {
      const seconds = (video.currentTime - delay) * rate;
      const cues = track.cues;
      if (!cues || !cues.length || seconds < 0) return [];
      if (!cueIndex || cueIndex.count !== cues.length || cueIndex.first !== cues[0] || cueIndex.last !== cues[cues.length - 1]) {
        const entries = Array.from(cues);
        let latestEnd = 0;
        cueIndex = {count: cues.length, first: cues[0], last: cues[cues.length - 1], entries,
          ends: entries.map(cue => (latestEnd = Math.max(cue.endTime, latestEnd)))};
      }
      const {entries, ends} = cueIndex;
      let first = 0;
      let last = entries.length;
      while (first < last) {
        const middle = (first + last) >>> 1;
        if (entries[middle].startTime <= seconds) first = middle + 1;
        else last = middle;
      }
      const active = [];
      for (let index = first - 1; index >= 0 && ends[index] > seconds; index--) {
        if (entries[index].endTime > seconds) active.unshift(entries[index]);
      }
      return active;
    }

    function render() {
      const cues = track && !video.ended && !video.seeking ?
        (delay || rate !== 1 ? adjustedCues() : Array.from(track.activeCues || [])) : [];
      const value = [...new Set(cues.map(text).filter(Boolean))].join('\n');
      if (layer.textContent !== value) layer.textContent = value;
      layer.hidden = !value;
    }

    function update() {
      clearInterval(timer);
      if (track && !video.paused && (delay || rate !== 1)) timer = setInterval(render, 60);
      render();
    }

    function onCueChange() {
      cueIndex = null;
      render();
    }

    const events = ['playing', 'pause', 'seeking', 'seeked', 'ended'];
    events.forEach(event => video.addEventListener(event, update));
    return {
      select(next) {
        if (next !== track) {
          if (track) track.removeEventListener('cuechange', onCueChange);
          track = next;
          cueIndex = null;
          if (track) track.addEventListener('cuechange', onCueChange);
        }
        update();
      },
      timing(seconds, speed) {
        delay = seconds;
        rate = speed;
        update();
      },
      release() {
        this.select(null);
        events.forEach(event => video.removeEventListener(event, update));
      }
    };
  }

  function milliseconds(value) {
    return Math.round(value.split(':').reduce((total, part) => total * 60 + Number(part), 0) * 1000);
  }

  function parse(vtt) {
    const stamp = '((?:\\d+:)?\\d{2}:\\d{2}\\.\\d{3})';
    const timing = new RegExp('^' + stamp + '\\s+-->\\s+' + stamp + '(?:[ \\t].*)?$');
    const entries = [];
    let length = 0;
    for (const block of vtt.split(/\n[ \t]*\n/)) {
      const lines = block.split('\n');
      const index = lines[0].includes('-->') ? 0 : 1;
      const match = timing.exec(lines[index] || '');
      if (!match || /^(?:NOTE|STYLE|REGION)(?:\s|$)/.test(lines[0])) continue;
      const start = milliseconds(match[1]);
      const end = milliseconds(match[2]);
      if (!Number.isFinite(end) || end <= start) continue;
      const body = lines.slice(index + 1).join('\n');
      const value = text(typeof VTTCue === 'function' ?
        new VTTCue(start / 1000, end / 1000, body) : {text: body.replace(/<[^>]*>/g, '')});
      if (!value) continue;
      length += value.length + 35;
      if (length > 300000 || entries.length >= 8000) return [];
      entries.push([start, end, value]);
    }
    return entries;
  }

  window.ZukiBoxSubtitles = {mount, parse};
})();
