(function () {
  'use strict';

  const {english, languageName} = window.ZukiBoxTV;

  function options(tracks, prefix) {
    return Array.from(tracks || [], (track, index) => {
      const language = track.lang || track.language || '';
      const name = track.name || track.label || '';
      return {
        key: prefix + ':' + (language || name || index) + ':' + name, index, track, prefix,
        english: english(language) || english(name),
        label: name || languageName(language) || 'Track ' + (index + 1)
      };
    });
  }

  function audio(video, hls) {
    const choices = hls ? options(hls.audioTracks, 'playlist') : options(video.audioTracks, 'native');
    const active = choices.find(option => hls ? option.index === hls.audioTrack : option.track.enabled);
    return {choices, active};
  }

  function selectAudio({choices}, selected, hls) {
    if (!selected) return;
    if (hls) {
      if (hls.audioTrack !== selected.index) hls.audioTrack = selected.index;
    } else {
      choices.forEach(option => {
        if (option.track.enabled !== (option === selected)) option.track.enabled = option === selected;
      });
    }
  }

  function captions(video, hls) {
    const playlist = options(hls && hls.subtitleTracks, 'playlist');
    const tracks = Array.from(video.textTracks).filter(track => track.kind === 'subtitles' || track.kind === 'captions');
    // The player creates its own HTML text tracks for rendition playlists.
    const native = options(tracks.filter(track => !playlist.some(option => option.track.trackNode?.track === track)), 'native');
    return [{key: 'off', label: 'Off'}, ...playlist, ...native];
  }

  function selectCaption(choices, selected, hls) {
    if (hls) {
      const index = selected.prefix === 'playlist' ? selected.index : -1;
      if (hls.subtitleDisplay) hls.subtitleDisplay = false;
      if (hls.subtitleTrack !== index) hls.subtitleTrack = index;
    }
    choices.filter(option => option.prefix === 'native').forEach(option => {
      const mode = option === selected ? 'hidden' : 'disabled';
      if (option.track.mode !== mode) option.track.mode = mode;
    });
    return selected.prefix === 'playlist' ? selected.track.trackNode?.track : selected.track;
  }

  const hlsConfig = {
    captionsTextTrack1Label: 'CC1', captionsTextTrack1LanguageCode: '',
    captionsTextTrack2Label: 'CC2', captionsTextTrack2LanguageCode: '',
    captionsTextTrack3Label: 'CC3', captionsTextTrack3LanguageCode: '',
    captionsTextTrack4Label: 'CC4', captionsTextTrack4LanguageCode: ''
  };

  window.ZukiBoxLiveTracks = {audio, selectAudio, captions, selectCaption, hlsConfig};
})();
