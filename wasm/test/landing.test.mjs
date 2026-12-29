import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readZip } from '../web/zip.js';

const wasm = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(wasm, 'web', file), 'utf8');
const css = () => read('style.css').replace(/\/\*[\s\S]*?\*\//g, '');

// the menu of the game writes its buttons in Fira Sans (3rdparty/mainui at 0659b939, font/FontManager.cpp: its "Trebuchet MS" is gfx/fonts/FiraSans-Regular.ttf of the engine's extras.pk3), and
// the page's menu is lettered the same: the file is that one, and comes with the licence it is under
test('the font of the page\'s menu is the engine\'s own Fira Sans, with its licence', async () => {
	const extras = await readZip(new Uint8Array(fs.readFileSync(path.resolve(wasm, '../docs/xash3d/valve/extras.pk3'))));
	for (const name of ['FiraSans-Regular.ttf', 'FiraSans-OFL.txt']) {
		const own = extras.find((file) => file.path === `gfx/fonts/${name}`);
		assert.ok(own, `${name} is in extras.pk3`);
		assert.deepEqual(new Uint8Array(fs.readFileSync(path.join(wasm, 'web/fonts', name))), own.bytes, name);
	}
});

// git would turn the line ends of the licence into the platform's (the warning "CRLF will be replaced by LF"), and a copy made on another system would not be the engine's file any more
test('git keeps the font files byte for byte', () => {
	assert.match(fs.readFileSync(path.join(wasm, 'web/fonts/.gitattributes'), 'utf8'), /^\* -text\s*$/m);
});

test('the style sheet gives the menu that font under a name of its own, and the page asks for the file before the style sheet needs it', () => {
	assert.match(css(), /@font-face\s*\{[^}]*font-family:\s*'Half-Life Menu'[^}]*url\(fonts\/FiraSans-Regular\.ttf\)/);
	assert.match(css(), /\.container[^{]*\{[^}]*font:[^;}]*'Half-Life Menu'/);
	assert.match(read('index.html'), /<link rel="preload" href="fonts\/FiraSans-Regular\.ttf" as="font" type="font\/ttf" crossorigin>/);
});

// the older picture is the middle of the HD one (4:3, its whole height), and is shown first, where the HD one has it: the HD one then comes over it and nothing moves. The HD picture is 3840 x 1600,
// drawn to cover the window from the top and centred across, so the older one is 2133 of those across: 5/9 of a window as wide as the HD one, 4/3 of the height of a taller one
test('the HD background has a canvas of its own inside the menu, hidden until it is painted, over the older picture, which is just where the HD one has it', () => {
	const html = read('index.html');
	assert.match(html, /<div class="container">\s*(?:<!--[^>]*-->\s*)?<canvas class="backdrop"><\/canvas>/);
	assert.match(css(), /\.container \.backdrop\s*\{[^}]*object-fit:\s*cover;[^}]*object-position:\s*50% 0;[^}]*opacity:\s*0/);
	assert.match(css(), /\.container \.backdrop\.ready\s*\{[^}]*opacity:\s*1/);
	const root = /(^|\})\s*html\s*\{[^}]*\}/.exec(css())[0];
	assert.match(root, /background:\s*#000 url\(images\/bg\.png\) no-repeat center top;\s*background-size:\s*max\(calc\(100vw \* 5 \/ 9\), calc\(100vh \* 4 \/ 3\)\) auto/);
	assert.ok(Math.abs((1600 * 4 / 3) / 3840 - 5 / 9) < 1e-9);
	assert.ok(fs.existsSync(path.join(wasm, 'web/images/bg.png')));
});

// with no HD background to come (Off, or not to be had) the older picture is all there is, and covers the window as it did; a player who has it Off must not see it jump there
test('with no HD background the older picture covers the window, from the first moment where the player has it Off', () => {
	assert.match(css(), /html\.old-picture\s*\{[^}]*background-position:\s*center;[^}]*background-size:\s*cover/);
	const script = /<head>[\s\S]*?<script>([\s\S]*?)<\/script>[\s\S]*?<\/head>/.exec(read('index.html'))[1];
	const marked = (kept) => {
		const classes = [];
		new Function('localStorage', 'document', script)({ getItem: (key) => { if (kept instanceof Error) throw kept; return key === 'half-life.hdbackground' ? kept : null; } }, { documentElement: { classList: { add: (name) => classes.push(name) } } });
		return classes;
	};
	assert.deepEqual(marked('off'), ['old-picture']);
	for (const kept of ['on', null, new Error('storage is blocked')]) assert.deepEqual(marked(kept), []);
});

test('the glow of a button is the menu\'s: a light blur always, added to the picture, and a heavy one behind it while the cursor is on it, which fades out over half a second after it leaves', () => {
	const rules = css();
	// the light blur is the name itself, blurred and brightened (a layer of its own), the heavy one a copy of it that is there only when the button has the cursor
	assert.match(rules, /\.container \.menu \.soft\s*\{[^}]*filter:\s*blur\([^;}]+\) url\(#menu-gain-light\)[^}]*mix-blend-mode:\s*plus-lighter/);
	assert.match(rules, /\.container \.menu button::before\s*\{[^}]*content:\s*attr\(data-text\)[^}]*filter:\s*blur\([^;}]+\) url\(#menu-gain-heavy\)[^}]*opacity:\s*0;[^}]*transition:\s*opacity 0?\.5s linear/);
	assert.match(rules, /\.container \.menu button:hover::before[^{]*\{[^}]*opacity:\s*1;[^}]*transition:\s*none/);
	assert.match(rules, /\.container \.menu button:active \.soft\s*\{[^}]*color:\s*#000/);
	assert.match(rules, /\.container \.menu button:disabled \.soft\s*\{[^}]*color:\s*#7f7f7f/);
	// the gains of the two blurs are in the page, for the filters to name
	const html = read('index.html');
	assert.match(html, /<filter id="menu-gain-light"[^>]*><feComponentTransfer><feFuncA type="linear" slope="1\.25"\/>/);
	assert.match(html, /<filter id="menu-gain-heavy"[^>]*><feComponentTransfer><feFuncA type="linear" slope="3"\/>/);
});

test('the menu\'s colour is the game menu\'s own (uiPromptTextColor, 240 180 24), and the title is added to the background and not laid over it as a black box', () => {
	assert.match(css(), /\.container \.menu \.soft\s*\{[^}]*color:\s*#f0b418/i);
	assert.match(css(), /\.container \.logo video\s*\{[^}]*mix-blend-mode:\s*screen/);
	// the film's black is 10 to 28, not 0: without the contrast the whole film would show as a lighter box on the background
	assert.match(css(), /\.container \.logo video\s*\{[^}]*filter:\s*contrast\(1\.[3-9]\d*\)/);
});

// the game's menu puts its buttons at the left edge of the window and its title in the middle of it, in units of the 4:3 picture that fits the window, from the top (mainui: Main.cpp
// VidInit hoffset 70 of 640, MovieBanner.cpp y 70): the page's menu does the same, so that it does not sit in a 4:3 box with the HD background around it. Nothing between the
// container and the title makes a stacking context (a transform would), or the title could not be blended with the background.
test('the menu is laid out from the window\'s top left in the units of the 4:3 picture, and nothing around the title isolates it from the background', () => {
	const rules = css();
	assert.match(rules, /\.container\s*\{[^}]*--u:\s*calc\(min\(100vw, 100vh \* 4 \/ 3\) \/ 640\)[^}]*width:\s*100%[^}]*height:\s*100%/);
	assert.match(rules, /\.container \.logo\s*\{[^}]*left:\s*calc\(50% - var\(--u\) \* 320\)/);
	for (const rule of [/\.container\s*\{[^}]*\}/.exec(rules)[0], /\.container \.logo\s*\{[^}]*\}/.exec(rules)[0]]) {
		assert.doesNotMatch(rule, /transform|opacity|isolation|z-index|filter|will-change/);
	}
});

// the buttons of the game's menu, in the units of its own 1024 x 768 picture (mainui, menus/Main.cpp VidInit: hoffset 70 of 640 as 112, a button every 31 of 480 as 49; controls/PicButton.cpp: the name 7 into
// a button, the words of a button 290 from its left, font/FontManager.cpp: Fira Sans of 26 units): --s is one of them, which is a 1.6th of one of the page's units
test('the entries are laid out as the buttons of the game\'s menu are, in the units of its own 1024 x 768 picture', () => {
	const rules = css();
	assert.match(rules, /\.container\s*\{[^}]*--s:\s*calc\(var\(--u\) \/ 1\.6\)/);
	// (in a window narrower than 4:3 the game's menu is centred in its height, by yOffset, and the title is not: the entries are moved down by what is over)
	assert.match(rules, /\.container\s*\{[^}]*--yoff:\s*max\(0px, calc\(\(100vh - 100vw \* 3 \/ 4\) \/ 2\)\)/);
	assert.match(rules, /\.container \.menu\s*\{[^}]*position:\s*absolute[^}]*top:\s*calc\(var\(--s\) \* 272 \+ var\(--yoff\)\)[^}]*left:\s*calc\(var\(--s\) \* 112\)/);
	assert.match(rules, /\.container \.menu li\s*\{[^}]*height:\s*calc\(var\(--s\) \* 49\)/);
	assert.match(rules, /\.container \.menu button\s*\{[^}]*width:\s*calc\(var\(--s\) \* 250\)[^}]*height:\s*calc\(var\(--s\) \* 42\)[^}]*text-align:\s*left/);
	assert.match(rules, /\.container \.menu \.note\s*\{[^}]*left:\s*calc\(var\(--s\) \* 290\)[^}]*color:\s*#a0a0a0/);
	// (higher than the game's menu has its first button, at 368: the page has more entries than that menu, and the bar of a download under them)
});

// the font of the names is made for 26 units of height plus 4 pixels, over the 1.2 that the ascent and the descent of Fira Sans come to (stb_truetype); a browser that has no round() has the
// same without the cut
test('the names are in Fira Sans at the size that the game\'s font has, with the whole-pixel cut where the browser can make it', () => {
	const rules = css();
	assert.match(rules, /\.container \.menu button > span, \.container \.menu button::before\s*\{[^}]*font-size:\s*calc\(\(26 \* var\(--s\) \+ 3px\) \/ 1\.2\);\s*font-size:\s*calc\(\(round\(down, 26 \* var\(--s\), 1px\) \+ 4px\) \/ 1\.2\)/);
	assert.match(rules, /font-family:\s*'Half-Life Menu'/);
});

// the line under the letter of a hotkey is the game's (DrawHotkeyUnderline): as wide as the letter, a twelfth of the font's height below the baseline, a sixteenth of it thick, in the colour of the text
test('the underline of a hotkey is a line of its own under the letter, crisp, in the colour of the text, as the game draws it', () => {
	const rules = css();
	assert.match(rules, /\.container \.menu \.name\s*\{[^}]*color:\s*transparent/);
	assert.match(rules, /\.container \.menu \.hot::after\s*\{[^}]*left:\s*0;[^}]*right:\s*0;[^}]*background:\s*#f0b418/);
	assert.match(rules, /\.container \.menu \.hot::after\s*\{[^}]*height:\s*max\(1px, round\(down, calc\(26 \* var\(--s\) \/ 16\), 1px\)\)/);
	assert.match(rules, /\.container \.menu button:active \.hot::after\s*\{[^}]*background:\s*#000/);
});

// the engine's own console font, for the words beside the buttons (its Tahoma is Wine's, under the LGPL: the licence comes with it)
test('the words beside the entries are in the engine\'s own Tahoma, with its licence', async () => {
	const extras = await readZip(new Uint8Array(fs.readFileSync(path.resolve(wasm, '../docs/xash3d/valve/extras.pk3'))));
	for (const name of ['tahoma.ttf', 'tahoma-LICENSE.txt']) {
		const own = extras.find((file) => file.path === `gfx/fonts/${name}`);
		assert.ok(own, `${name} is in extras.pk3`);
		assert.deepEqual(new Uint8Array(fs.readFileSync(path.join(wasm, 'web/fonts', name))), own.bytes, name);
	}
	assert.match(css(), /@font-face\s*\{[^}]*font-family:\s*'Half-Life Console'[^}]*url\(fonts\/tahoma\.ttf\)/);
});

// text in another font first, and then in its own, is a flash too: the files are asked for with the page, and nothing is written until they are there
test('the words beside the entries are never first written in another font: their file is asked for with the page, and neither font is stood in for', () => {
	assert.match(read('index.html'), /<link rel="preload" href="fonts\/tahoma\.ttf" as="font" type="font\/ttf" crossorigin>/);
	const faces = css().match(/@font-face\s*\{[^}]*\}/g);
	assert.equal(faces.length, 2);
	for (const face of faces) assert.match(face, /font-display:\s*block/);
});

test('every entry has its picture, shown in the room to the right of the menu only while it is chosen', async () => {
	const { GAMES } = await import('../web/games.js');
	for (const game of GAMES) assert.deepEqual([...fs.readFileSync(path.join(wasm, 'web/images/entries', `${game.id}.jpg`)).subarray(0, 2)], [0xff, 0xd8], `${game.id}.jpg is a JPEG`);
	// (an img with no src is a broken one: it starts as the first entry's, unseen until an entry is chosen)
	assert.match(read('index.html'), /<img class="picture" src="images\/entries\/hc\.jpg" alt="">/);
	assert.match(css(), /\.container \.picture\s*\{[^}]*opacity:\s*0;[^}]*pointer-events:\s*none/);
	assert.match(css(), /\.container \.picture\.shown\s*\{[^}]*opacity:\s*1/);
});

// an entry added to the menu once ran it into the bar of the download: the bar and its line are placed under the last entry, in the units of the 768 of the window's height
test('the bar and the line under it are below the last entry, however many entries there are, and on the screen', async () => {
	const { GAMES } = await import('../web/games.js');
	const units = (selector) => Number(new RegExp(`${selector}\\s*\\{[^}]*top:\\s*calc\\(var\\(--s\\) \\* (\\d+) \\+ var\\(--yoff\\)\\)`).exec(css())?.[1]);
	const menu = units('\\.container \\.menu'), bar = units('\\.container progress'), line = units('\\.container \\.status, \\.container \\.error');
	const lastEntryEnds = menu + (GAMES.length - 1) * 49 + 42;
	assert.ok(bar >= lastEntryEnds + 12, `the bar at ${bar}, the last entry ends at ${lastEntryEnds}`);
	assert.ok(line >= bar + 23 + 8, `the line at ${line} is under the bar at ${bar}, which is 14 of the old page's units (22.4 of these) high`);
	assert.ok(line + 40 <= 768, 'and there is room for it');
});

// the title goes up with the menu: the canvas it is drawn on, which is the whole window, and the film that stands in for it
test('the title is higher than the game\'s menu has it, by as much as the canvas and the film are moved up', () => {
	assert.match(css(), /\.container \.title\s*\{[^}]*top:\s*calc\(var\(--s\) \* -56\)/);
	assert.match(css(), /\.container \.logo\s*\{[^}]*top:\s*calc\(var\(--u\) \* 70 - var\(--s\) \* 56\)/);
});

test('the pictures of the entries have a frame that is seen', () => {
	assert.match(css(), /\.container \.picture\s*\{[^}]*border:\s*max\(3px, calc\(var\(--s\) \* 4\)\) solid #6b6b6b/);
	assert.match(css(), /\.container \.picture\s*\{[^}]*top:\s*calc\(var\(--s\) \* 272 \+ var\(--yoff\)\)/);
});

test('the films of the intro are shown over the whole window, whole', () => {
	assert.match(css(), /\.container \.intro\s*\{[^}]*position:\s*fixed[^}]*object-fit:\s*contain/);
});

// the page's progress (what is fetched and unpacked) is not the browser's own bar: it is drawn as the controls of the game's menu are, a dark track with a grey edge and square corners, and a bar in the
// menu's orange that glows like its lettering and ends in a bright edge
// the declarations of the rule of exactly this selector (a rule that has it with others, in a list, is not it)
const rule = (selector) => {
	const text = css();
	let at = -1;
	for (let from = text.indexOf(`${selector} {`); from >= 0; from = text.indexOf(`${selector} {`, from + 1)) {
		const before = text.slice(0, from).trimEnd().slice(-1);
		if (before === '' || before === '}' || before === '{') { at = from; break; }
	}
	assert.ok(at >= 0, `a rule for ${selector}`);
	return text.slice(text.indexOf('{', at) + 1, text.indexOf('}', at));
};

test('the progress is a dark track with a grey edge and square corners, not the browser\'s own bar', () => {
	const track = rule('.container progress');
	assert.match(track, /appearance:\s*none/);
	assert.match(track, /border:[^;]*solid\s*#[0-9a-f]{3,6}/i);
	assert.match(track, /border-radius:\s*0\b/);
	assert.match(track, /background:\s*rgba\(0,\s*0,\s*0/);
	assert.doesNotMatch(track, /accent-color/);
});

test('the bar of the progress fades from nothing to the menu\'s orange at its end, with a glow and a bright edge and no blocks, in the engines that draw it (WebKit and Firefox)', () => {
	for (const part of ['.container progress::-webkit-progress-value', '.container progress::-moz-progress-bar']) {
		const bar = rule(part);
		assert.match(bar, /background:\s*linear-gradient\(90deg,\s*rgba\(255,\s*170,\s*0,\s*0\)/i, part);
		assert.doesNotMatch(bar, /repeating-linear-gradient/, part);
		assert.match(bar, /box-shadow:\s*inset[^;]*#fff3c4/i, part);
		assert.match(bar, /#ffaa00|#ffa500/i, part);
		assert.match(bar, /box-shadow:[^;]*rgba\(255,\s*170,\s*0/i, part);
	}
	assert.match(rule('.container progress::-webkit-progress-bar'), /background:\s*transparent/);
});

test('the band that moves without a value is bright in its middle and fades out on both sides, in Firefox too, which would otherwise draw a full bar over it', () => {
	assert.match(rule('.container progress:indeterminate'), /linear-gradient\(90deg,\s*transparent[\s\S]*#fff3c4 50%[\s\S]*transparent\)/i);
	const fox = rule('.container progress:indeterminate::-moz-progress-bar');
	assert.match(fox, /background:\s*transparent/);
	assert.match(fox, /box-shadow:\s*none/);
});

test('a progress that does not know its end (no value) moves a band along its track, and stands still for a player who asked for less motion', () => {
	assert.match(rule('.container progress:indeterminate'), /animation:[^;]*progress-sweep/);
	assert.match(css(), /@keyframes\s+progress-sweep\s*\{/);
	assert.match(css(), /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[^}]*progress:indeterminate[^}]*animation:\s*none/);
});

test('the progress and the words under it move down with the menu in a window narrower than 4:3, so that they never lie over the entries', () => {
	assert.match(rule('.container .menu'), /top:\s*calc\([^;]*var\(--yoff\)\)/);
	assert.match(rule('.container progress'), /top:\s*calc\([^;]*var\(--yoff\)\)/);
	assert.match(rule('.container .status, .container .error'), /top:\s*calc\([^;]*var\(--yoff\)\)/);
});

test('what it says under the bar is in the console font and grey, as the words beside the entries are', () => {
	const status = css().match(/\.container \.status\s*\{[^}]*\}/g).join(' ');
	assert.match(status, /font-family:[^;]*'Half-Life Console'/);
	assert.match(status, /color:\s*#a0a0a0/i);
});

test('with the software renderer chosen and no word on HD backgrounds, the older picture covers the window from the first moment', () => {
	const script = /<head>[\s\S]*?<script>([\s\S]*?)<\/script>[\s\S]*?<\/head>/.exec(read('index.html'))[1];
	const marked = (kept) => {
		const classes = [];
		new Function('localStorage', 'document', script)({ getItem: (key) => kept[key] ?? null }, { documentElement: { classList: { add: (name) => classes.push(name) } } });
		return classes;
	};
	assert.deepEqual(marked({ 'half-life.renderer': 'soft' }), ['old-picture']);
	assert.deepEqual(marked({ 'half-life.renderer': 'soft', 'half-life.hdbackground': 'on' }), []);
	assert.deepEqual(marked({ 'half-life.renderer': 'webgl2' }), []);
});

test('the bar of the download and the words under it are as wide as the page\'s content, from the menu\'s left edge to the right edge of the entry\'s picture', () => {
	assert.match(css(), /\.container progress, \.container \.status, \.container \.error\s*\{[^}]*left:\s*calc\(var\(--u\) \* 70\);[^}]*width:\s*calc\(100% - var\(--u\) \* 70 - var\(--s\) \* 72\)/);
	assert.match(css(), /\.container \.picture\s*\{[^}]*right:\s*calc\(var\(--s\) \* 72\)/);
});
