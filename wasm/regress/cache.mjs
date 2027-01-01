// What the visits to the baseline answered, kept for runs against the same baseline: its page, its data, the harness and the browser being what they were, a visit answers the same, and need not be made
// again. Kept in a folder named after all of those, so a change of any of them finds nothing; a part that is missing or cut short is nothing kept.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const LONG = 8192; // (a text longer than this, a picture, is a file of its own)
const hash = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 24);

/** Whether `kept` is still what a visit answers: a fresh one (`make`) is the same, or differs only in what two fresh visits differ in among themselves, which is chance. `differences(a, b)` names how two
 * answers differ. */
export async function confirmed(kept, make, differences) {
	const live = await make(), apart = await differences(kept, live);
	if (!apart.length) return true;
	const noise = new Set(await differences(live, await make()));
	return apart.every((difference) => noise.has(difference));
}

/** The store of the visits to one baseline: `parts` is everything that a visit depends on. Of the other stores in `root` the newest ones are left, `keep` in all. */
export function baselineCache(root, parts, { keep = 2 } = {}) {
	const own = hash(JSON.stringify(parts)), folder = path.join(root, own);
	fs.mkdirSync(folder, { recursive: true });
	fs.utimesSync(folder, new Date(), new Date());
	const others = fs.readdirSync(root).filter((name) => name !== own).map((name) => path.join(root, name)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
	for (const old of others.slice(keep - 1)) fs.rmSync(old, { recursive: true, force: true });
	const file = (name) => path.join(folder, `${hash(name)}.json`);
	// (written under another name first: a file that a stopped run left half written is not there)
	const write = (to, bytes) => {
		fs.writeFileSync(`${to}.part`, bytes);
		fs.renameSync(`${to}.part`, to);
	};
	const blob = (bytes) => {
		const name = `${hash(bytes)}.bin`;
		if (!fs.existsSync(path.join(folder, name))) write(path.join(folder, name), bytes);
		return name;
	};
	const store = {
		/** What was kept under `name`, or else what `make` answers, which is then kept: {value, kept: whether it was}. */
		async visit(name, make) {
			const found = store.get(name);
			if (found !== undefined) return { value: found, kept: true };
			const value = await make();
			store.put(name, value);
			return { value, kept: false };
		},
		/** Whether anything was kept under `name`: for the estimate of a run's time, which need not read it. */
		has: (name) => fs.existsSync(file(name)),
		/** What was kept under `name`, or undefined. */
		get(name) {
			try {
				const read = (part) => fs.readFileSync(path.join(folder, part));
				return JSON.parse(fs.readFileSync(file(name), 'utf8'), (key, value) => (value?.$buffer ? read(value.$buffer) : value?.$text ? read(value.$text).toString('utf8') : value?.$number ? Number(value.$number) : value));
			} catch {
				return undefined;
			}
		},
		put(name, value) {
			const encoded = JSON.stringify(value, function (key, made) {
				const raw = this[key];
				if (Buffer.isBuffer(raw)) return { $buffer: blob(raw) };
				if (typeof made === 'number' && !Number.isFinite(made)) return { $number: String(made) }; // (JSON writes null for these)
				return typeof made === 'string' && made.length > LONG ? { $text: blob(Buffer.from(made, 'utf8')) } : made;
			});
			write(file(name), encoded);
		},
		/** Forgets all of this baseline's. */
		wipe() {
			fs.rmSync(folder, { recursive: true, force: true });
			fs.mkdirSync(folder, { recursive: true });
		}
	};
	return store;
}
