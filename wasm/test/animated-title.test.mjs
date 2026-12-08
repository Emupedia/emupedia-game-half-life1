import test from 'node:test';
import assert from 'node:assert/strict';
import { addAnimatedTitle, TITLE_PICTURES } from '../web/animated-title.js';

const INFO = 'valve/gameinfo.txt';
const enc = (text) => new TextEncoder().encode(text);
const dec = (bytes) => new TextDecoder('latin1').decode(bytes);

// every picture the menu library loads for the animated title (CMenuAnimatedBanner::TryLoad, 3rdparty/mainui at 0659b939, controls/AnimatedBanner.cpp):
// resource/logo.tga, logo_blip.tga, logo_blip2.tga, and logo_big_blurred_<0..3>.tga and logo_big_blurred_blip_<0..3>.tga
const LOADED = ['logo', 'logo_blip', 'logo_blip2', ...[0, 1, 2, 3].flatMap((i) => [`logo_big_blurred_${i}`, `logo_big_blurred_blip_${i}`])].map((name) => `valve/resource/${name}.tga`);

// the files of an entry that has the pictures, with the gameinfo text given
function withPictures(info, pictures = LOADED) {
	const files = new Map(pictures.map((name) => [name, new Uint8Array([1])]));
	if (info !== undefined) files.set(INFO, typeof info === 'string' ? enc(info) : info);
	return files;
}

test('the pictures it waits for are the ones the menu loads', () => {
	assert.deepEqual([...TITLE_PICTURES].sort(), [...LOADED].sort());
});

test('with the pictures present, the gameinfo of the game gets the key that turns the animated title on', () => {
	const files = withPictures('basedir\t\t"valve"\r\ngamedir\t\t"valve"\r\ntitle\t\t"Half-Life"\r\n');
	addAnimatedTitle(files);
	assert.equal(dec(files.get(INFO)), 'basedir\t\t"valve"\r\ngamedir\t\t"valve"\r\ntitle\t\t"Half-Life"\r\nanimated_title\t1\r\n');
});

test('the line ends as the file does (a file of newlines only gets a newline)', () => {
	const files = withPictures('title "Half-Life"\n');
	addAnimatedTitle(files);
	assert.equal(dec(files.get(INFO)), 'title "Half-Life"\nanimated_title\t1\n');
});

test('a file whose last line has no end gets one before the key, so that the key is a line of its own', () => {
	const files = withPictures('title "Half-Life"\r\nversion 1.1');
	addAnimatedTitle(files);
	assert.equal(dec(files.get(INFO)), 'title "Half-Life"\r\nversion 1.1\r\nanimated_title\t1\r\n');
});

test('an empty file gets the key alone', () => {
	const files = withPictures('');
	addAnimatedTitle(files);
	assert.equal(dec(files.get(INFO)), 'animated_title\t1\n');
});

test('the bytes of the file that are not ASCII stay as they were', () => {
	// a title in Latin-1, as old mods have it: reading it as UTF-8 and writing it back would change it
	const own = Uint8Array.from([...enc('title "Caf'), 0xe9, ...enc('"\r\n')]);
	const files = withPictures(own);
	addAnimatedTitle(files);
	const after = files.get(INFO);
	assert.deepEqual([...after.slice(0, own.length)], [...own]);
	assert.equal(dec(after.slice(own.length)), 'animated_title\t1\r\n');
});

test('without all of the pictures the gameinfo is left alone (the menu draws nothing at all for an animated title that is missing a picture)', () => {
	for (const missing of LOADED) {
		const files = withPictures('title "x"\n', LOADED.filter((name) => name !== missing));
		const before = files.get(INFO);
		addAnimatedTitle(files);
		assert.equal(files.get(INFO), before, missing);
	}
});

test('without a gameinfo no file is made', () => {
	const files = withPictures(undefined);
	addAnimatedTitle(files);
	assert.equal(files.has(INFO), false);
});

test('a game that says it itself, with either value, keeps what it says', () => {
	for (const line of ['animated_title\t0', 'animated_title "1"', '  ANIMATED_TITLE 0', 'hd_background 1\r\nanimated_title 1']) {
		const own = enc(`title "x"\r\n${line}\r\n`);
		const files = withPictures(own);
		addAnimatedTitle(files);
		assert.equal(files.get(INFO), own, line);
	}
});

test('the key in a comment, or as part of another word, is not the game saying it', () => {
	for (const line of ['// animated_title 1', '//animated_title 0', 'my_animated_title 1', 'animated_titles 1']) {
		const files = withPictures(`title "x"\n${line}\n`);
		addAnimatedTitle(files);
		assert.match(dec(files.get(INFO)), /\nanimated_title\t1\n$/, line);
	}
});

test('doing it twice adds the key once', () => {
	const files = withPictures('title "x"\n');
	addAnimatedTitle(files);
	const once = files.get(INFO);
	addAnimatedTitle(files);
	assert.equal(files.get(INFO), once);
	assert.equal(dec(once).split('animated_title').length, 2);
});
