// Whether a page has been running slowly for a while, read from the timestamps that requestAnimationFrame gives, for the offer of Performance mode (canvas-video.js): a page
// that draws a copy of the game's picture on every frame (a screen effect, a scaler, the Widescreen filler) and cannot keep 30 pictures a second, or less than half of the best
// it has done and under 45, for five seconds in a row.  It only reads; nothing here changes a setting.

/**
 * A watch of the page's rate. note(t) takes the timestamp of every animation frame (ms) and says true, once, when the page has been slow for `seconds` whole seconds in a row. A second is
 * slow when it had fewer than `floor` frames, or fewer than `comfortable` and less than half the most that an earlier second had (a screen of 144 that shows 40 is slow, one that shows 60
 * is not). A gap of more than `gap` ms between two frames (a hidden page, a stall of the whole browser) is not a reading: the count starts again.
 */
export function createSlowWatch({ seconds = 5, floor = 30, comfortable = 45, gap = 500 } = {}) {
  let begin = -1, last = -1, frames = 0, run = 0, peak = 0, said = false;
  return {
    note(t) {
      if (last >= 0 && t - last > gap) { begin = -1; run = 0; }
      last = t;
      if (begin < 0) { begin = t; frames = 0; return false; }
      frames++;
      const elapsed = t - begin;
      if (elapsed < 1000) return false;
      const rate = (frames * 1000) / elapsed;
      begin = t;
      frames = 0;
      const slow = rate < floor || (rate < comfortable && rate < peak / 2);
      peak = Math.max(peak, rate);
      run = slow ? run + 1 : 0;
      if (said || run < seconds) return false;
      said = true;
      return true;
    },
  };
}
