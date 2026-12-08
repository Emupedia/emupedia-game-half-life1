// The rate of the screen, read from the timestamps that requestAnimationFrame gives, for the name of the display-rate choice of the Frame rate list ("Display rate (144 fps)",
// as Raptor's page says "Smooth (display rate, 144 fps)").  Raptor's video.js reads it the same way inside its own loop; a game with its own canvas has this.

// the timestamps wobble a little (147 for a 144 Hz screen): a reading within 3% of a rate that screens have is that rate
const COMMON_HZ = [24, 25, 30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 240, 360];

/** The rate of a screen that a reading means: the common rate within 3% of it, or the reading as it is. */
export function snapHz(hz) {
  const nearest = COMMON_HZ.reduce((best, rate) => (Math.abs(rate - hz) < Math.abs(best - hz) ? rate : best));
  return Math.abs(nearest - hz) / nearest <= 0.03 ? nearest : hz;
}

/**
 * A meter of the screen's rate. note(t) takes the timestamp of every animation frame (ms) and answers 0, or the rate in frames a second when it has read one that it did not
 * say before: after every sixty frames, from the 10th percentile of the last hundred and twenty gaps (a frame can come late, never before the screen's own beat), and the best of
 * the last eight such readings (a busy page only reads low). Gaps of 100 ms and more are not readings (a hidden tab, a stall), and below 25 a second a rate is not believed.
 */
export function createRateMeter() {
  const gaps = [], seen = [];
  let last = 0, count = 0, said = 0;
  return {
    note(t) {
      const gap = t - last;
      last = t;
      if (!(gap > 0 && gap < 100)) return 0;
      gaps.push(gap);
      if (gaps.length > 120) gaps.shift();
      if (++count % 60 || gaps.length < 60) return 0;
      const sorted = [...gaps].sort((a, b) => a - b);
      seen.push(Math.round(1000 / sorted[(sorted.length / 10) | 0]));
      if (seen.length > 8) seen.shift();
      const hz = snapHz(Math.max(...seen));
      if (hz < 25 || hz === said) return 0;
      said = hz;
      return hz;
    },
  };
}
