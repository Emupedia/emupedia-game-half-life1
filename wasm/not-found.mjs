// docs/404.html: what GitHub Pages sends for an address that does not exist, so that a wrong or old link opens the page of the game instead of an error page (the HTTP status stays 404).
// It is index.html with a few lines first in its head: Pages serves the file at the address that was asked for, whatever its depth (/repository/a/b/c/), and the page's relative
// addresses would start in the wrong folder.  A copy and not a symbolic link: a link needs a privilege on Windows, git on Windows may check it out as a text file, and Pages' packaging of
// the folder may not follow it.  (wasm/pack-web.mjs writes it; the same lines are in the other Emupedia games, so a change here belongs in them too.)

/**
 * The text of 404.html: `indexHtml` with the lines that find the site's root put right after its <meta charset="utf-8">.  They walk up from the address that was asked for until a folder
 * answers for `marker` (a file that only the root of the site has and that the page loads) and make that folder the <base> of every relative address.  The request is synchronous on
 * purpose: the <base> has to be there before the page's own addresses are read.  Once the root is found the address in the bar becomes the site's own (what follows the path, the query and
 * the hash, stays): a reload then starts at the root, and a page that reloads itself, or a service worker that answers every address with the page (Halo's does), does not start at the
 * address that was wrong.
 */
export function notFoundPage(indexHtml, marker) {
	if (!/^[\w.-]+$/.test(marker)) throw new Error(`the marker of 404.html has to be the name of a file: ${marker}`);
	const charset = /^([ \t]*)<meta charset="utf-8">/m.exec(indexHtml);
	if (!charset) throw new Error('index.html has no <meta charset="utf-8"> to put the lines of 404.html after');
	const indent = charset[1], step = indent.includes('\t') ? '\t' : '  ';
	const lines = [
		[0, '<script>'],
		[1, `// 404.html: the host serves this page at the address that was asked for, so find the folder of the site (the one with ${marker}) and start every relative address there`],
		[1, '(function () {'],
		[2, "var dir = location.pathname.slice(0, location.pathname.lastIndexOf('/') + 1);"],
		[2, 'for (;;) {'],
		[3, 'var found = false;'],
		[3, `try { var x = new XMLHttpRequest(); x.open('HEAD', dir + '${marker}', false); x.send(); found = x.status === 200; } catch (e) { /* not reachable: try the folder above */ }`],
		[3, 'if (found || dir.length <= 1) break;'],
		[3, "dir = dir.slice(0, dir.lastIndexOf('/', dir.length - 2) + 1);"],
		[2, '}'],
		[2, `document.write('<base href="' + dir + '">');`],
		[2, `if (found) { try { history.replaceState(null, '', dir + location.search + location.hash); } catch (e) { /* not allowed here: the address stays as it was */ } }`],
		[1, '})();'],
		[0, '</script>'],
	].map(([depth, text]) => `${indent}${step.repeat(depth)}${text}`);
	const end = charset.index + charset[0].length;
	return `${indexHtml.slice(0, end)}\n${lines.join('\n')}${indexHtml.slice(end)}`;
}
