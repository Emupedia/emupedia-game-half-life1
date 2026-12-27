// Finds the Emscripten SDK and prepares the environment its compiler needs, so that no shell has to be set up first (emsdk_env). The SDK is the folder that the EMSDK environment variable names; without it,
// the usual place: C:\emsdk on Windows, ~/emsdk elsewhere. The SDK's own Python runs waf.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function sdk({ env = process.env, platform = process.platform, exists = fs.existsSync, list = (folder) => (fs.existsSync(folder) ? fs.readdirSync(folder) : []), read = (file) => fs.readFileSync(file, 'utf8') } = {}) {
	const dir = env.EMSDK || (platform === 'win32' ? 'C:\\emsdk' : path.join(os.homedir(), 'emsdk'));
	const emscripten = path.join(dir, 'upstream', 'emscripten');
	if (!exists(emscripten)) throw new Error(`no Emscripten SDK in ${dir}: set EMSDK to the folder that has upstream/emscripten in it`);
	const pythons = list(path.join(dir, 'python')).map((version) => path.join(dir, 'python', version));
	const python = pythons.length ? path.join(pythons[0], platform === 'win32' ? 'python.exe' : 'bin/python3') : platform === 'win32' ? 'python' : 'python3';
	// (Windows calls it Path, and a second PATH beside it would leave it to chance which one a program sees)
	const given = Object.entries(env).find(([name]) => name.toUpperCase() === 'PATH')?.[1] ?? '';
	const rest = Object.fromEntries(Object.entries(env).filter(([name]) => name.toUpperCase() !== 'PATH'));
	return {
		dir,
		python,
		version: read(path.join(emscripten, 'emscripten-version.txt')).replace(/["\s]/g, ''),
		env: {
			...rest,
			EMSDK: dir,
			EM_CONFIG: env.EM_CONFIG || path.join(dir, '.emscripten'),
			PATH: [emscripten, path.join(emscripten, 'system', 'bin'), path.join(dir, 'upstream', 'bin'), dir, ...pythons, given].join(path.delimiter)
		}
	};
}
