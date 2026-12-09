// The sound that the game's own menu makes when a button is pressed, for the page's menu: launch_select2.wav (mainui, CMenuPicButton::_Event plays uiStatic.sounds[SND_LAUNCH] when a button is
// released; the menu has no sound for the cursor moving over one). It is a loose file of the data's folder (games.js, MENU_SOUND), fetched and decoded when the page is ready, and played from a click:
// a browser starts audio asleep until the page has been clicked, and wakes it then. Where there is no audio, or no sound, the click is as silent as it was.

/**
 * url: the sound; volume(): how loud it is now, from 0 to 1 (asked at each click); AudioContext, fetch: the browser's (replaceable for tests); warn(message): where a problem is said, once.
 * Returns { prime(), play() }: prime() fetches and decodes the sound once (it is also what play() waits for); play() makes the sound, and resolves when it has started (or could not).
 */
export function createMenuSound({ url, volume = () => 0.7, AudioContext = globalThis.AudioContext ?? globalThis.webkitAudioContext, fetch = globalThis.fetch?.bind(globalThis), warn = (message) => console.warn(message) }) {
	let context = null, ready = null, warned = false;
	const trouble = (message) => {
		if (!warned) warn(`menu sound: ${message}`);
		warned = true;
	};

	function prime() {
		if (ready) return ready;
		ready = (async () => {
			if (typeof AudioContext !== 'function' || typeof fetch !== 'function') return null;
			try {
				context = new AudioContext();
				const response = await fetch(url);
				if (!response.ok) return trouble(`${url} answered ${response.status}`);
				return await context.decodeAudioData(await response.arrayBuffer());
			} catch (error) {
				return trouble(`${url}: ${error?.message ?? error}`);
			}
		})();
		return ready;
	}

	async function play() {
		const buffer = await prime();
		if (!buffer || !context) return;
		try {
			if (context.state === 'suspended') await context.resume();
			const gain = context.createGain();
			gain.gain.value = Math.min(1, Math.max(0, Number(volume())));
			gain.connect(context.destination);
			const source = context.createBufferSource();
			source.buffer = buffer;
			source.connect(gain);
			source.start();
		} catch (error) {
			trouble(error?.message ?? String(error));
		}
	}

	return { prime, play };
}
