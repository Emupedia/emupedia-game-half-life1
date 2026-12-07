// From emupedia-game-half-life1, wasm/web/mouse.js at commit 61520765 (GPL-3.0-or-later with the Xash3D FWGS engine it was made for).
// Mouse look. The engine reads how far the mouse moved from the browser's pointer lock, and turns the view by that much times the
// sensitivity. By default Chrome on Windows works the distance out from the cursor, which it keeps putting back in the middle of the
// window, and a quick move then arrives as single events of hundreds of pixels. Measured on the Half-Life 1 page with the mouse locked: events of
// 490, 670 and 150 to 290 pixels, in either direction, in a game that turns the view 0.066 degrees for each pixel. A 490-pixel event is a
// 32-degree jump of the camera.
//
// With unadjustedMovement the browser reads the mouse itself, without the cursor and without the system's pointer acceleration, and
// reports what it moved. Not every platform can do that; the lock is then asked for again the ordinary way.

const RAW = Symbol('requestRawMouseMovement');

/** Makes ElementClass.prototype.requestPointerLock ask for unadjusted movement. The engine's own code (Emscripten's) calls it without
 * options, so this is done to the browser's function itself. It does nothing for a class that has no pointer lock. */
export function requestRawMouseMovement(ElementClass) {
	const prototype = ElementClass?.prototype;
	if (typeof prototype?.requestPointerLock !== 'function' || Object.hasOwn(prototype, RAW)) return;

	const request = prototype.requestPointerLock;
	prototype[RAW] = true;
	prototype.requestPointerLock = function requestPointerLock(options, ...rest) {
		const result = request.call(this, { unadjustedMovement: true, ...options }, ...rest);
		// older browsers answer with nothing
		if (typeof result?.catch !== 'function') return result;
		return result.catch((error) => {
			if (error?.name !== 'NotSupportedError') throw error;
			return request.call(this, ...(options === undefined ? [] : [options]), ...rest);
		});
	};
}
