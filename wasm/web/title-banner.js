// The title of the game's menu, drawn by the page's own menu as the game's does. With `animated_title 1` the menu library (3rdparty/mainui, controls/AnimatedBanner.cpp, CMenuAnimatedBanner)
// draws the title of the Half-Life 25th anniversary update as pictures: the logo, which drifts between two places and blinks (a second picture over it), and a row of four large blurred
// pictures behind it, which goes 3.7 times as far as the logo does and blinks in its own pictures. This is that code in JavaScript, the same numbers, for the canvas of the page's menu;
// the old page played logo.mp4 instead, a film of 640 x 100 that was cut off at the sides and soft when it was stretched.
//
// createBanner is the engine's VidInit, Think and Draw with no screen: given the time it says what is drawn where. startTitle paints that on a canvas every frame.

import { decodeTga } from './tga.js';

const GOAL_TIME = [0.4, 1.95];                  // how long the logo goes toward a place, in seconds: the least and the most
const BLIP_TIME = [0.5, 1.4];                   // how long until the next blip
const BLIP_LEAD = { stagger: 0.09, second: 0.07, other: 0.06 };                     // how long before its time a blip of each kind shows

/** The scale of the menu: by the height of the window, 768 units tall, and by the width when the window is narrower than 4:3 (BaseMenu.cpp: uiStatic.scaleX and scaleY). */
export const menuScale = (width, height) => (width * 3 < height * 4 ? width / 1024 : height / 768);

// the kinds of blip (LogoBlip_t), by the random number that picks them (RandomizeBlip)
const BOTH = 'both', JUST_LOGO = 'logo', JUST_BG = 'row', STAGGER = 'stagger', BOTH_AND_SECOND = 'second';
function pickBlip(r) {
	if (r >= 0.6) return BOTH;
	if (r > 0.4) return STAGGER;
	if (r >= 0.25) return JUST_LOGO;
	if (r > 0.1) return BOTH_AND_SECOND;
	return JUST_BG;
}

/**
 * width, height: the screen in pixels (what the engine calls ScreenWidth and ScreenHeight); sizes: { logo: { w, h }, blur: [{ w, h } x 4] } the sizes of the pictures; time: now, in
 * seconds; random(): a number from 0 up to 1 (the engine's rand() / RAND_MAX).
 * Answers { think(time), draw() }: think moves the title to that time (the engine's Think, once a frame), draw says what to draw, in order, as [{ image, x, y, w, h }] with the image named
 * logo, blip0, blip1, blur0 ... blur3 and blurBlip0 ... blurBlip3, in screen pixels (the engine's Draw).
 */
export function createBanner({ width, height, sizes, time, random }) {
	const scale = width / 1024;                                                         // "in hardware mode, it's scaled by screen width"
	const menu = menuScale(width, height);
	// (the engine keeps most of these in ints: a Size times a scale, a Point, the places of the logo)
	const logo = { w: Math.trunc(sizes.logo.w * scale), h: Math.trunc(sizes.logo.h * scale) };
	const xMin = Math.trunc((width / 2 - logo.w / 2) - scale * 88);
	const xMax = Math.trunc((width / 2 - logo.w / 2) + scale * 32);
	const y = Math.trunc((70 / 480) * 768 * menu);                                      // "similar to logo.avi position"
	const bgOffsetX = Math.trunc(scale * -320);
	const bgOffsetY = Math.trunc(y - scale * 54);
	const speedMin = scale * 13, speedMax = scale * 65;

	let x = xMin + (xMax - xMin) / 2;
	let goal = xMax;
	let previous = time;
	let goalTime, speed, blipTime;
	let blipKind = BOTH;                                                                // (the engine leaves the first kind as it is: 0, both)
	let blipLogo = false, blipSecond = false, blipRow = false;

	// (the engine's RandomizeGoalTime and RandomizeBlipTime add a random part of the range to the time they are given, and its callers give them the time plus the least)
	const randomizeGoalTime = (t) => { goalTime = t + random() * (GOAL_TIME[1] - GOAL_TIME[0]); };
	const randomizeSpeed = () => { speed = speedMin + random() * (speedMax - speedMin); };
	const randomizeBlipTime = (t) => { blipTime = t + random() * (BLIP_TIME[1] - BLIP_TIME[0]); };
	randomizeGoalTime(time + GOAL_TIME[0]);
	randomizeSpeed();
	randomizeBlipTime(time + BLIP_TIME[0]);

	return {
		think(now) {
			let delta = now - previous;
			delta = Math.min(Math.max(delta, 0.0001), 0.3);
			previous = now;
			const step = delta * speed;

			if (x >= goal) {
				x -= step;
				if (x <= goal || now >= goalTime) {
					randomizeGoalTime(now + GOAL_TIME[0]);
					randomizeSpeed();
					goal = xMax;
				}
			} else {
				x += step;
				if (x >= goal || now >= goalTime) {
					randomizeGoalTime(now + GOAL_TIME[0]);
					randomizeSpeed();
					goal = xMin;
				}
			}

			blipLogo = blipSecond = blipRow = false;
			if (now > blipTime) {
				randomizeBlipTime(now + BLIP_TIME[0]);
				blipKind = pickBlip(random());
			} else {
				const lead = blipKind === STAGGER ? BLIP_LEAD.stagger : blipKind === BOTH_AND_SECOND ? BLIP_LEAD.second : BLIP_LEAD.other;
				if (now + lead > blipTime) {
					switch (blipKind) {
						case BOTH: blipRow = true; blipLogo = true; break;
						case JUST_LOGO: blipLogo = true; break;
						case JUST_BG: blipRow = true; break;
						case STAGGER: blipRow = true; blipLogo = now + lead / 2 <= blipTime; break;
						case BOTH_AND_SECOND: blipRow = true; blipLogo = true; blipSecond = true; break;
					}
				}
			}
		},

		draw() {
			const px = Math.trunc(x);
			const rects = [{ image: 'logo', x: px, y, w: logo.w, h: logo.h }];
			if (blipLogo) rects.push({ image: 'blip0', x: px, y, w: logo.w, h: logo.h });
			if (blipSecond) rects.push({ image: 'blip1', x: px, y, w: logo.w, h: logo.h });
			// the row of blurred pictures: the two places of the logo are t1 apart, and the row goes 3.7 times as far as the logo does
			const t1 = xMax - xMin;
			const t2 = bgOffsetX - t1 * 1.85;
			let at = Math.trunc(t2 + t1 * 3.7 * ((x - xMin) / t1));
			for (let i = 0; i < 4; i++) {
				const w = Math.trunc(sizes.blur[i].w * scale), h = Math.trunc(sizes.blur[i].h * scale);
				rects.push({ image: `${blipRow ? 'blurBlip' : 'blur'}${i}`, x: at, y: bgOffsetY, w, h });
				at += w;
			}
			return rects;
		}
	};
}

// the files of animated-title.zip (the page's own: the game gets them in its data) by the names that draw() says
const FILES = { logo: 'logo', blip0: 'logo_blip', blip1: 'logo_blip2' };
for (let i = 0; i < 4; i++) { FILES[`blur${i}`] = `logo_big_blurred_${i}`; FILES[`blurBlip${i}`] = `logo_big_blurred_blip_${i}`; }

/**
 * files: Map of path -> bytes (the zip's). Answers a Map of the names of draw() to pictures to draw (ImageBitmaps of the TGA files); throws when a file is not there or cannot be read:
 * the engine draws no title at all when one is missing, and here the page falls back to its film. decode and bitmap are for tests.
 */
export async function loadTitleImages(files, { decode = decodeTga, bitmap = (picture) => createImageBitmap(new ImageData(picture.rgba, picture.width, picture.height)) } = {}) {
	const images = new Map();
	for (const [name, file] of Object.entries(FILES)) {
		const bytes = files.get(`valve/resource/${file}.tga`);
		if (!bytes) throw new Error(`the title cannot be drawn: ${file}.tga is not in the zip`);
		images.set(name, await bitmap(decode(bytes)));
	}
	return images;
}

const IMAGES = ['logo', 'blip0', 'blip1', ...[0, 1, 2, 3].flatMap((i) => [`blur${i}`, `blurBlip${i}`])];

/**
 * Paints the title on a canvas, every frame. images: a Map of the names that draw() says to drawable pictures (with width and height: ImageBitmaps); size(): the window's size in pixels as
 * { width, height } (the canvas is that big: the title is laid out on the whole window); random, raf, cancel, now: Math.random, requestAnimationFrame, cancelAnimationFrame and
 * performance.now (in milliseconds) by default, for tests. Throws when a picture is missing (the engine draws no title at all then). Answers { resize(), stop() }.
 */
export function startTitle({ canvas, images, size, random = Math.random, raf = (f) => requestAnimationFrame(f), cancel = (id) => cancelAnimationFrame(id), now = () => performance.now() }) {
	const missing = IMAGES.filter((name) => !images.has(name));
	if (missing.length) throw new Error(`the title cannot be drawn: ${missing.join(', ')} ${missing.length > 1 ? 'are' : 'is'} missing`);

	const context = canvas.getContext('2d');
	let banner, stopped = false, frame = 0;

	const layout = () => {
		const { width, height } = size();
		canvas.width = width;
		canvas.height = height;
		const bitmap = (name) => ({ w: images.get(name).width, h: images.get(name).height });
		banner = createBanner({ width, height, sizes: { logo: bitmap('logo'), blur: [0, 1, 2, 3].map((i) => bitmap(`blur${i}`)) }, time: now() / 1000, random });
	};
	const paint = (ms) => {
		if (stopped) return;
		frame = raf(paint);
		banner.think(ms / 1000);
		context.clearRect(0, 0, canvas.width, canvas.height);
		for (const { image, x, y, w, h } of banner.draw()) context.drawImage(images.get(image), x, y, w, h);
	};

	layout();
	frame = raf(paint);
	return {
		/** The window has another size: the canvas follows it and the title is laid out again, as the engine does when its screen changes. */
		resize() { if (!stopped) layout(); },
		/** The game has the screen: no more frames, and the memory of the canvas is given back. */
		stop() {
			if (stopped) return;
			stopped = true;
			cancel(frame);
			canvas.width = 0;
			canvas.height = 0;
		}
	};
}
