(function () {
  'use strict';

  const idleDelay = 5000;

  function mount(stage, initialFocus, canHide) {
    const chrome = Array.from(stage.querySelectorAll('[data-player-chrome]'));
    let timer;
    let lastFocus;

    function hide(preserveFocus = false) {
      clearTimeout(timer);
      const active = document.activeElement;
      if (!preserveFocus && stage.contains(active) && active !== stage) {
        if (chrome.some(element => element.contains(active))) lastFocus = active;
        stage.focus({preventScroll: true});
      }
      stage.classList.add('controls-hidden');
      chrome.forEach(element => element.setAttribute('inert', ''));
    }

    function show(restoreFocus = true) {
      clearTimeout(timer);
      const hidden = stage.classList.contains('controls-hidden');
      stage.classList.remove('controls-hidden');
      chrome.forEach(element => element.removeAttribute('inert'));
      if (hidden && restoreFocus && document.activeElement === stage) {
        const target = lastFocus && !lastFocus.disabled && lastFocus.getClientRects().length ? lastFocus : initialFocus;
        if (target) target.focus({preventScroll: true});
      }
      if (canHide()) timer = setTimeout(() => { if (canHide()) hide(); }, idleDelay);
      return hidden;
    }

    return {show, hide, dispose: () => clearTimeout(timer)};
  }

  function time(seconds) {
    const elapsed = Math.floor(Math.max(0, Number.isFinite(seconds) ? seconds : 0));
    const minutes = Math.floor(elapsed / 60);
    const remainder = String(elapsed % 60).padStart(2, '0');
    return minutes < 60 ? minutes + ':' + remainder :
      Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0') + ':' + remainder;
  }

  window.ZukiBoxPlayerControls = {mount, time};
})();
