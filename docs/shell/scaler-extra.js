// The scalers that live in files of their own: each entry of EXTRA is { scalers: { name: dialect source }, ids: { name: number }, anyScale: [names], out: { name: factor } },
// merged into the tables of scaler-shaders.js (SCALERS, SCALER_IDS, ANY_SCALE, SCALER_OUT) and of video.js when they are loaded.  The dialect is the one described at the top of
// scaler-shaders.js; the dropdown entries are in dom.js.
import { SCALERS_LQ } from './scaler-lq.js';
import { SCALERS_CUT } from './scaler-cut.js';
import { SCALERS_MORE } from './scaler-more.js';
import { SCALERS_XBRN } from './scaler-xbrn.js';
import { SCALERS_ADV } from './scaler-adv.js';
import { SCALERS_PM } from './scaler-pm.js';
import { SCALERS_FSR } from './scaler-fsr.js';
import { SCALERS_FXAA } from './scaler-fxaa.js';
export const EXTRA = [SCALERS_LQ, SCALERS_CUT, SCALERS_MORE, SCALERS_XBRN, SCALERS_ADV, SCALERS_PM, SCALERS_FSR, SCALERS_FXAA];
