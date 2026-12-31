// The page around the picture: fullscreen, the master volume and mute of the bar, the end-of-game message with Restart, Forget data, and what the page
// says when the browser keeps nothing.

/** forget: { confirm: the question, clear(): deletes everything the browser keeps for the game }.
 * fullscreenKeys: the keys that the browser is asked (Keyboard Lock) to give the game in fullscreen: Escape, so that it reaches the game's menu (hold it to leave fullscreen),
 * and for a game that is played with Ctrl and a letter, the letters the browser keeps for tabs and windows (KeyW, KeyT, KeyN).
 * lockOnFullscreen: also lock them whenever the stage's frame becomes the fullscreen element, however it got there (the page's button locks by itself, as it always did). */
export function createPage(core, video, { forget, fullscreenKeys = ['Escape'], lockOnFullscreen = false } = {}) {
  const { el, prefs, log, toast, setLabel } = core;

  // One wrong key must not end a mission.  While the game runs and Ask before closing the page is on (core.askLeave):
  //  * leaving the page (Ctrl+W, the cross of the tab or of the window, F5, a link in the same tab) makes the browser ask first: "Leave site?";
  //  * Ctrl+W (Cmd+W on a Mac) is cancelled, so that it does not close the page at all.  A page can only do that where the browser hands it the key: in fullscreen
  //    (Chrome and Edge keep every shortcut but F11 for the page there) and in an installed app's window.  In an ordinary tab the browser keeps Ctrl+W for itself
  //    and the question above is all there is.
  const guarded = () => core.running && core.askLeave && !core.leaving;
  addEventListener('beforeunload', (e) => {
    if (!guarded()) return;
    e.preventDefault();
    e.returnValue = '';              // (older browsers ask only for this; the text is theirs)
  });
  addEventListener('keydown', (e) => {
    if (guarded() && e.code === 'KeyW' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) e.preventDefault();
  }, true);

  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) navigator.keyboard?.unlock?.();
    // fullscreen that the page's button did not start (a game that asks for it itself): the keys are locked here, where the button's own request cannot
    else if (lockOnFullscreen && document.fullscreenElement === el.frame) {
      Promise.resolve(navigator.keyboard?.lock?.(fullscreenKeys)).catch((e) => log(`keyboard lock: ${e.message}`, true));
    }
  });
  el.full.addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (el.frame.classList.contains('browser-full')) toast('The browser is fullscreen: press F11 to leave it', 3000);      // (a page cannot end the browser's fullscreen)
    else el.frame.requestFullscreen?.()
      .then(() => navigator.keyboard?.lock?.(fullscreenKeys))     // Chromium: Esc reaches the game instead of leaving fullscreen; hold it to leave
      .catch((e) => log(`fullscreen: ${e.message}`, true));
    el.canvas.focus();
  });

  // Sound: mute switch and volume, remembered per browser.  The game's audio output is attached once it exists: { setVolume(0..1), setMuted(bool),
  // unlock(), ctx: its AudioContext }.
  let sound = null;
  let volume = Math.min(1, Math.max(0, Number(prefs.get('volume', '80')) / 100));
  let muted = prefs.get('muted', '0') === '1';
  el.volume.value = String(Math.round(volume * 100));
  let soundHinted = false;
  function updateSoundUi() {
    el.sound.setAttribute('aria-pressed', String(!muted));
    setLabel(el.sound, muted ? 'Sound: off' : 'Sound: on');
    // Browsers only start audio after a click or key press: say so (once, in a toast) instead of leaving silence unexplained.
    if (!soundHinted && core.running && !muted && sound && sound.ctx && sound.ctx.state !== 'running') {
      soundHinted = true;
      toast(document.getElementById('help-sound').textContent, 4000);
    }
  }
  el.sound.addEventListener('click', () => {
    muted = !muted;
    prefs.set('muted', muted ? '1' : '0');
    if (sound) { sound.setMuted(muted); sound.unlock(); }
    updateSoundUi();
    el.canvas.focus();
  });
  el.volume.addEventListener('input', () => {
    volume = Number(el.volume.value) / 100;
    prefs.set('volume', String(el.volume.value));
    if (sound) { sound.setVolume(volume); sound.unlock(); }
  });
  el.volume.addEventListener('change', () => el.canvas.focus());
  setInterval(updateSoundUi, 500);

  el.forget.addEventListener('click', async () => {
    if (!forget || !confirm(forget.confirm)) return;
    await forget.clear();
    core.reload();
  });
  el.restart.addEventListener('click', () => core.reload());

  return {
    sound: {
      get volume() { return volume; },
      get muted() { return muted; },
      /** The game's audio output, once it exists. */
      attach(out) { sound = out; updateSoundUi(); },
      unlock: () => sound && sound.unlock(),
    },
    /** The message over the picture when the game has ended or stopped, with Restart. */
    showEnd(title, text) {
      if (document.pointerLockElement) document.exitPointerLock();      // (a captured mouse could not click Restart)
      el.overlayTitle.textContent = title;
      el.overlayText.textContent = text;
      el.overlayText.hidden = !String(text).trim();
      el.overlay.hidden = false;
    },
    /** The browser would not keep something (private window, no quota): say so in a toast and, in the settings panel, while body.dataset.storage is 'problem'. */
    storageProblem(e) {
      log(`could not keep data in this browser: ${(e && e.message) || e}`, true);
      if (document.body.dataset.storage !== 'problem') {
        document.body.dataset.storage = 'problem';
        toast(document.getElementById('help-storage').textContent, 8000);
      }
    },
  };
}
