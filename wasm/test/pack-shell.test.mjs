import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHELL_ENTRY, pack, shellClosure, shellFiles } from '../pack-web.mjs';
import { tempFolder } from './temp-fixture.mjs';

const wasm = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = () => tempFolder('hl-shell-');

// a small tree like the shell's web/: an entry that imports in every way, a folder, a cycle, an asset, and files that nothing reaches
function fakeShell() {
	const dir = temp();
	const put = (name, text = 'x') => {
		fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
		fs.writeFileSync(path.join(dir, name), text);
	};
	put('canvas-shell.js', "import { a } from './a.js';\nimport './side.js';\nexport { b } from './sdl/b.js';\nconst later = () => import('./later.js');\nimport x from 'https://example.org/not-ours.js';\n");
	put('a.js', "import { b } from './sdl/b.js';\nexport const a = 1;\nconst logo = asset('logo.png');\nconst keys = asset(`keys/${name}.svg`);\n");
	put('side.js');
	put('later.js', "export * from './a.js';\n");
	put('sdl/b.js', "import { a } from '../a.js';\nexport const b = 2;\n");
	put('logo.png');
	put('style.css');
	put('video.js', "import './scaler.js';\n");
	put('scaler.js');
	put('keys/A.svg');
	return dir;
}

test('the files of the canvas entry are what it imports, however it imports, and the assets its modules name', () => {
	const files = shellClosure('canvas-shell.js', fakeShell());
	assert.deepEqual(files, ['a.js', 'canvas-shell.js', 'later.js', 'logo.png', 'sdl/b.js', 'side.js']);
});

test('shellFiles adds the style sheet the page links and the key pictures, which the shell names in code', () => {
	assert.deepEqual(shellFiles(fakeShell()), ['a.js', 'canvas-shell.js', 'keys/A.svg', 'later.js', 'logo.png', 'sdl/b.js', 'side.js', 'style.css']);
});

test('a shell with no keys folder packs without it', () => {
	const dir = fakeShell();
	fs.rmSync(path.join(dir, 'keys'), { recursive: true });
	assert.deepEqual(shellFiles(dir), ['a.js', 'canvas-shell.js', 'later.js', 'logo.png', 'sdl/b.js', 'side.js', 'style.css']);
});

test('a file that is imported and is not there stops the pack with its name', () => {
	const dir = fakeShell();
	fs.rmSync(path.join(dir, 'side.js'));
	assert.throws(() => shellClosure('canvas-shell.js', dir), /side\.js.*canvas-shell\.js|canvas-shell\.js.*side\.js/);
});

test('the pack puts the files of the canvas entry in docs/shell, with where they came from', () => {
	const out = path.join(temp(), 'docs'), report = path.join(temp(), 'published-files.md');
	const shell = fakeShell();
	packWith({ shell, shellCommit: 'abc1234', out, report });
	const files = listing(path.join(out, 'shell'));
	assert.deepEqual(files, ['a.js', 'canvas-shell.js', 'keys/A.svg', 'later.js', 'logo.png', 'sdl/b.js', 'side.js', 'style.css']);
	assert.ok(!fs.existsSync(path.join(out, 'shell', 'video.js')));
	assert.ok(fs.existsSync(path.join(out, 'shell', 'keys', 'A.svg')));
	const row = fs.readFileSync(report, 'utf8').split('\n').find((line) => line.startsWith('| `shell/canvas-shell.js` |'));
	assert.match(row, /wasm\/shell at abc1234/);
});

// the real shell, when the submodule is checked out
const real = path.join(wasm, 'shell', 'web');
test('the real canvas entry reaches the bar, the stage, the page, the SDL kit, the screen effects and the scalers, and none of the 320x200 picture, renderer, Depixelizing or DOS input code', { skip: !fs.existsSync(path.join(real, SHELL_ENTRY)) && 'wasm/shell is not checked out' }, () => {
	const files = shellClosure(SHELL_ENTRY, real);
	// (the screen effects and the scalers, display.js and what it loads, come when a player first chooses one; they are in the pack)
	for (const expected of ['canvas-shell.js', 'bar.js', 'dom.js', 'core.js', 'page.js', 'native.js', 'volumes.js', 'store.js', 'prefs.js', 'sdl/index.js', 'sdl/audio.js', 'sdl/pointer.js', 'sdl/fullscreen.js', 'season.js', 'emupedia-logo.svg', 'emupedia-logo-xmas.svg',
		'canvas-video.js', 'picture-size.js', 'display.js', 'effect-shaders.js', 'fsr-shader.js', 'scaler-runner.js', 'scaler-shaders.js', 'scaler-passes.js', 'hq2x-table.js', 'lq-table.js']) {
		assert.ok(files.includes(expected), expected);
	}
	for (const forbidden of ['video.js', 'input.js', 'touch.js', 'gl-renderer.js', 'gpu-renderer.js', 'effect-wgsl.js', 'depixel-worker.js']) {
		assert.ok(!files.includes(forbidden), forbidden);
	}
	assert.deepEqual(files.filter((file) => /depixel/.test(file)), []);
	// and the key pictures that How to play draws are packed with it
	const packed = shellFiles(real);
	for (const picture of ['keys/a.svg', 'keys/w.svg', 'keys/spacebar.svg', 'keys/cursor-up.svg', 'keys/f11.svg', 'keys/win.svg']) assert.ok(packed.includes(picture), picture);
});

// helpers: pack with the build folders of the other tests (a stand-in with the right file names)
import crypto from 'node:crypto';
import { ENGINE_FILES } from '../pack-web.mjs';
const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');
function folder(files, content) {
	const dir = temp(), sums = [];
	for (const { from } of files) {
		fs.mkdirSync(path.dirname(path.join(dir, from)), { recursive: true });
		fs.writeFileSync(path.join(dir, from), content(from));
		sums.push(`${sha(content(from))} *./${from}`);
	}
	fs.writeFileSync(path.join(dir, 'SHA256SUMS'), sums.join('\n') + '\n');
	return dir;
}
function packWith(options) {
	pack({
		rebuilt: folder(ENGINE_FILES.filter((f) => !f.hlsdk && !f.opfor && !f.bshift && !f.bots), (from) => `rebuilt ${from}`),
		hlsdk: folder(ENGINE_FILES.filter((f) => f.hlsdk), (from) => `hlsdk ${from}`),
		opfor: folder(ENGINE_FILES.filter((f) => f.opfor), (from) => `opfor ${from}`),
		bshift: folder(ENGINE_FILES.filter((f) => f.bshift), (from) => `bshift ${from}`),
		bots: folder(ENGINE_FILES.filter((f) => f.bots), (from) => `bots ${from}`),
		...options
	});
}
function listing(dir) {
	return fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
		.map((e) => path.relative(dir, path.join(e.parentPath, e.name)).replace(/\\/g, '/')).sort();
}

// Windows does not tell A.svg from a.svg, and git there keeps the case that the index already has: the key pictures that were named in capitals and are now named as the speedflips set names
// them stayed in capitals in the commit, and the page (GitHub Pages is case sensitive) asked for files that were not there. What git has must be spelt as the shell spells it.
import { execFileSync } from 'node:child_process';
test('the key pictures that git has in docs/shell/keys are spelt as the shell\'s own (case counts)', { skip: !fs.existsSync(path.join(real, 'keys')) && 'wasm/shell is not checked out' }, (t) => {
	let tracked;
	try {
		tracked = execFileSync('git', ['ls-files', '-z', '--', 'docs/shell/keys'], { cwd: path.resolve(wasm, '..'), encoding: 'utf8' }).split('\0').filter(Boolean).map((f) => path.posix.basename(f)).sort();
	} catch {
		return t.skip('git is not available here');
	}
	if (!tracked.length) return t.skip('docs/shell/keys is not tracked here');
	assert.deepEqual(tracked, fs.readdirSync(path.join(real, 'keys')).sort());
});
