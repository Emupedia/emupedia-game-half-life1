// What a player sets and sees outside the levels: the console's variables and commands, the menu's screens, and what an update of the site keeps (settings, key bindings and saved games written by the
// baseline, then read by the candidate at the same address).

import path from 'node:path';
import { keepPicture, openBrowser, serveSite, sleep } from './browser.mjs';
import { pictureVerdict } from './analyze.mjs';
import { resourceDiffs, summarise } from './compare.mjs';
import { commandsIn, cvarsIn } from './consolelists.mjs';
import { decodeSave } from './savefile.mjs';
import { between, browsers, COMING, marked, recorded, requireSaves, saveName, settle, waits } from './scripts.mjs';

// (with the sound on: without it the sound's variables and commands are not there)
const WITH_SOUND = { args: [] };

async function lists(ctx, pool, id) {
	const read = (build) => pool.use(build, async (session) => {
		await session.start(ctx.url(build), id, { lines: [...waits(100), ...marked('cvars', 'cvarlist'), ...marked('commands', 'cmdlist')] });
		const lines = await session.log();
		return { cvars: cvarsIn(between(lines, 'cvars')), commands: commandsIn(between(lines, 'commands')) };
	});
	const base = await read(ctx.baseline);
	const results = [];
	for (const build of ctx.candidates) {
		const own = await read(build);
		const variables = [
			...resourceDiffs('variable', [...base.cvars.keys()], [...own.cvars.keys()], ['gone', 'new']),
			...[...base.cvars].filter(([name, value]) => own.cvars.has(name) && own.cvars.get(name) !== value).map(([name, value]) => ({ kind: 'field', key: `variable ${name}`, classname: 'variable', field: name, base: value, own: own.cvars.get(name) }))
		];
		const commands = resourceDiffs('command', base.commands, own.commands, ['gone', 'new']);
		for (const [name, diffs] of [['variables', variables], ['commands', commands]]) {
			results.push({ suite: 'console', name: `${id}: ${name}`, build: build.name, status: diffs.length ? 'fail' : 'pass', detail: summarise(diffs, 40), diffs });
		}
	}
	return results;
}

export async function consoleSuite(ctx) {
	const pool = browsers(WITH_SOUND);
	// (the entries share the engine; Opposing Force has game code of its own)
	const ids = ['hl1', 'opfor'].filter((id) => ctx.entries.includes(id));
	try {
		for (const id of ids.length ? ids : ctx.entries.slice(0, 1)) {
			await recorded(ctx, 'console', id, () => lists(ctx, pool, id));
			ctx.step(`console ${id}`);
		}
	} finally {
		await pool.close();
	}
}

const SCREENS = ['menu_main', 'menu_newgame', 'menu_saveload', 'menu_options', 'menu_controls', 'menu_advcontrols', 'menu_audio', 'menu_video', 'menu_vidmodes', 'menu_vidoptions', 'menu_gameoptions', 'menu_inputdevices',
	'menu_gamepad', 'menu_gyro', 'menu_touch', 'menu_touchoptions', 'menu_touchbuttons', 'menu_multiplayer', 'menu_playersetup', 'menu_customgame', 'menu_credits'];

async function screens(ctx, pool) {
	// (an entry with a still background: the game, paused under the menu, at the same frame in every run)
	const id = ctx.entries.includes('hc') ? 'hc' : ctx.entries[0], map = ctx.maps[id][0];
	const open = (build) => pool.use(build, async (session) => {
		const mainMenu = async () => {
			await session.start(ctx.url(build), id, { lines: [...settle(map), 'menu_main', ...waits(20)] });
			await sleep(1500);
			return session.shot();
		};
		const pictures = { menu_main: await mainMenu() };
		// (a screen is put on top of those open: it is left with Escape before the next one, until the main menu is back)
		const escape = async () => {
			for (const type of ['rawKeyDown', 'keyUp']) await session.chrome.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
			await sleep(700);
		};
		for (const screen of SCREENS.slice(1)) {
			await session.command(screen);
			await sleep(1500);
			pictures[screen] = await session.shot();
			let back = false;
			for (let go = 0; go < 3 && !back; go++) {
				await escape();
				back = pictureVerdict(await session.difference(pictures.menu_main, await session.shot())) === 'pass';
			}
			if (!back) await mainMenu(); // (a screen that Escape does not leave: the game is started again)
		}
		return pictures;
	});
	const differ = (build, a, b) => pool.use(build, (session) => session.difference(a, b));
	const base = await open(ctx.baseline);
	const results = [];
	for (const build of ctx.candidates) {
		const own = await open(build);
		for (const screen of SCREENS) {
			const name = screen.replace('menu_', '');
			// (a screen that looks like the main menu in both did not open: nothing was compared)
			const closed = screen !== 'menu_main' && pictureVerdict(await differ(build, base[screen], base.menu_main)) === 'pass' && pictureVerdict(await differ(build, own[screen], own.menu_main)) === 'pass';
			const differs = pictureVerdict(await differ(build, base[screen], own[screen])) === 'fail';
			const pictures = [];
			if (differs) {
				const file = (which) => `pictures/menu-${name}-${which}.png`;
				keepPicture(path.join(ctx.out, file(ctx.baseline.name)), base[screen]);
				keepPicture(path.join(ctx.out, file(build.name)), own[screen]);
				pictures.push([name, file(ctx.baseline.name), file(build.name)]);
			}
			results.push({ suite: 'menus', name, build: build.name, status: closed ? 'skip' : differs ? 'fail' : 'pass', detail: closed ? 'the screen does not open in either build' : differs ? 'the screen differs' : '', pictures: closed ? [] : pictures });
		}
		// (no screen at all is a fault of the run, not nothing to report)
		if (results.filter((r) => r.build === build.name && r.name !== 'main').every((r) => r.status === 'skip')) throw new Error('no menu screen opened in either build');
	}
	return results;
}

export async function menusSuite(ctx) {
	// (with the clock running: a screen slides in over some frames of the engine's time, and under a held clock never arrives. Without the animated title, which would be at another point each time)
	const pool = browsers({ virtual: false, freeze: false, storage: { 'half-life.animatedtitle': 'off' } });
	try {
		await recorded(ctx, 'menus', 'screens', () => screens(ctx, pool));
		ctx.step('menus');
	} finally {
		await pool.close();
	}
}

// what a player would set, and be sorry to lose
const SETTINGS = [['sensitivity', '5.5'], ['volume', '0.3'], ['MP3Volume', '0.4'], ['crosshair', '0'], ['hud_fastswitch', '1'], ['name', 'carried'], ['m_pitch', '-0.022'], ['gamma', '2.8'], ['brightness', '1']];
const BINDS = [['j', 'impulse 101'], ['k', 'noclip']];
const boundTo = (lines, key) => new RegExp(`"${key}" = "([^"]*)"`, 'i').exec(lines.join('\n'))?.[1] ?? '';

async function update(ctx) {
	const map = 't0a0', id = 'hc';
	const session = await openBrowser({ virtual: true, args: ['-nosound'] });
	let server;
	try {
		const results = [];
		for (const build of ctx.candidates) {
			server = await serveSite(ctx.baseline.site, ctx.baseline.data);
			const { port } = server;
			// (the player walks a way before saving: a saved game that did not load would leave them at the start)
			const carried = saveName('carried'), again = saveName('again');
			await session.start(server.url, id, { lines: [...settle(map), ...SETTINGS.map(([name, value]) => `${name} "${value}"`), ...BINDS.map(([key, command]) => `bind ${key} "${command}"`), '+forward', ...waits(20), '-forward', ...waits(10), `save ${carried}`, ...waits(5), 'host_writeconfig', ...waits(20), 'pause'] });
			await sleep(10000); // (the page keeps the engine's files in the browser a while after they are written)
			requireSaves(await session.log());
			const before = { save: decodeSave(await session.read(`/rodir/${session.folder}/save/${carried}.sav`)).get(map), page: await session.chrome.evaluate(`Object.keys(localStorage).sort()`), values: {} };
			for (const [name] of SETTINGS) before.values[name] = await session.cvarText(name);
			await session.idle();
			await server.close();

			server = await serveSite(build.site, build.data, port);
			await session.start(server.url, id, { lines: [...waits(100), ...BINDS.flatMap(([key]) => marked(`bind-${key}`, `bind ${key}`)), 'scr_conspeed 10000000', `load ${carried}`, ...waits(COMING), `save ${again}`, ...waits(5), 'pause'] });
			await sleep(1000);
			const lines = await session.log();
			const lost = [];
			for (const [name, value] of SETTINGS) {
				const now = await session.cvarText(name);
				if (before.values[name] !== value && Number(before.values[name]) !== Number(value)) lost.push(`${name} could not be set in the baseline`);
				else if (now !== before.values[name]) lost.push(`${name} was "${before.values[name]}" and is "${now}"`);
			}
			for (const [key, command] of BINDS) if (boundTo(between(lines, `bind-${key}`), key) !== command) lost.push(`the key ${key} no longer does "${command}"`);
			const after = await session.read(`/rodir/${session.folder}/save/${again}.sav`);
			const entities = after && decodeSave(after).get(map);
			const player = (list) => list.find((entity) => entity.player)?.fields.origin ?? [];
			const loads = lines.some((line) => new RegExp(`Loading game from save/${map}\\.HL1`, 'i').test(line));
			if (!loads || !entities) lost.push('the saved game did not load');
			else if (entities.length < before.save.length * 0.95) lost.push(`the saved game came back with ${entities.length} of ${before.save.length} things`);
			else if (Math.hypot(...player(before.save).map((x, i) => x - (player(entities)[i] ?? 0))) > 8) lost.push('the player is not where the saved game has them');
			const page = await session.chrome.evaluate(`Object.keys(localStorage).sort()`);
			const gone = before.page.filter((key) => !page.includes(key));
			if (gone.length) lost.push(`the page forgot ${gone.join(', ')}`);
			await session.idle();
			await server.close();
			server = null;
			results.push({ suite: 'carryover', name: 'an update of the site', build: build.name, status: lost.length ? 'fail' : 'pass', detail: lost.join('; ') });
		}
		return results;
	} finally {
		await server?.close();
		await session.close();
	}
}

export async function carryoverSuite(ctx) {
	if (!ctx.entries.includes('hc')) return;
	await recorded(ctx, 'carryover', 'update', () => update(ctx));
	ctx.step('carryover');
}
