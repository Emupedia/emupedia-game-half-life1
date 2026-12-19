#!/usr/bin/env node
// Local server for trying the site: docs/ at /emupedia-game-half-life1/ and the game data at DATA_BASE (web/games.js), the paths
// they have on emupedia.net. It only listens on 127.0.0.1.
//
//   node wasm/serve.mjs [--port=8123] --data=<the game data folder>

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_BASE } from './web/games.js';

const SITE = '/emupedia-game-half-life1/';
const DATA = DATA_BASE;
const TYPES = {
	'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm',
	'.zip': 'application/zip', '.mp4': 'video/mp4', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.ttf': 'font/ttf'
};

// the file a request path names inside the two folders, or null
function locate(requestPath, mounts) {
	let url;
	try {
		url = decodeURIComponent(requestPath.split('?')[0]);
	} catch {
		return null;
	}
	if (url.includes('\\') || url.split('/').includes('..')) return null;

	for (const [prefix, folder] of mounts) {
		if (!url.startsWith(prefix)) continue;
		const file = path.join(folder, url.slice(prefix.length) || 'index.html');
		return file.startsWith(path.resolve(folder) + path.sep) ? file : null;
	}
	return null;
}

export function createServer({ docs, data }) {
	const mounts = [[SITE, path.resolve(docs)], [DATA, path.resolve(data)]];

	return http.createServer((request, response) => {
		if (request.url === '/') {
			response.writeHead(302, { Location: SITE });
			return response.end();
		}
		const file = locate(request.url, mounts);
		if (!file || !['GET', 'HEAD'].includes(request.method) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
			response.writeHead(404);
			return response.end('not found');
		}
		response.writeHead(200, {
			'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
			'Content-Length': fs.statSync(file).size,
			'Cache-Control': 'no-store'
		});
		if (request.method === 'HEAD') return response.end();
		fs.createReadStream(file).pipe(response);
	});
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
	const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
	const port = Number(option('port', 8123));
	const data = option('data', process.env.HL_DATA);
	if (!data) {
		console.error('usage: node wasm/serve.mjs --data=<the game data folder> [--port=8123]   (or set HL_DATA)');
		process.exit(2);
	}
	createServer({ docs: path.join(root, 'docs'), data })
		.listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}${SITE}`));
}
