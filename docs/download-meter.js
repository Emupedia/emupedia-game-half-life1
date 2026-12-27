// What the page says under its bar while a game is fetched: how much of everything it needs is there, how fast it comes, and how long the rest takes.

const SPAN = 5000; // the speed is that of the last this many milliseconds of downloading
const SETTLE = 1000; // and is said only once there is this much to judge by: the first moment of a download says nothing

/** Counts towards `total` bytes: everything that the game needs before it can be seen. */
export function createMeter(total, now = () => performance.now()) {
	let done = 0, fetched = 0, spent = 0, last = now();
	const samples = [[0, 0]]; // [milliseconds spent downloading, bytes downloaded by then]
	return {
		/** A download begins: the time since the one before (when what it brought was unpacked) is not part of the speed. */
		start() { last = now(); },

		/** `have` bytes of the whole are there now; kept: the new ones came from what the browser had, not over the network. */
		update(have, { kept = false } = {}) {
			const at = now();
			spent += at - last;
			last = at;
			if (!kept) fetched += Math.max(0, have - done);
			done = Math.max(done, have);
			samples.push([spent, fetched]);
			while (samples.length > 2 && samples[1][0] <= spent - SPAN) samples.shift();
		},

		/** { done, total, speed: bytes a second (0 while that cannot be told), left: seconds (null then) } */
		read() {
			const [from, had] = samples[0], [to, has] = samples[samples.length - 1];
			const speed = to - from >= SETTLE && has > had ? (has - had) / ((to - from) / 1000) : 0;
			return { done, total, speed, left: speed ? (total - done) / speed : null };
		}
	};
}

const mb = (bytes) => (bytes / 1e6).toFixed(1);
const rate = (speed) => (speed >= 1e5 ? `${mb(speed)} MB/s` : `${Math.max(1, Math.round(speed / 1e3))} KB/s`);
const duration = (seconds) => {
	const s = Math.max(1, Math.ceil(seconds));
	if (s < 60) return `${s} s`;
	return s < 3600 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
};

/** A reading in words: 12.3 of 36.1 MB · 4.2 MB/s · 6 s left */
export const describe = ({ done, total, speed, left }) => [`${mb(done)} of ${mb(total)} MB`, ...(speed ? [rate(speed), `${duration(left)} left`] : [])].join(' · ');
