// Differences that are meant. A rule names its suite, what it matches and the reason: `name` and `detail` (regular expressions) match a whole result; `kind`, `classname` and `field` match one difference of a
// map's entities at a time, so that a real change beside an expected one is not explained away with it.

import { summarise } from './compare.mjs';

const WHOLE = ['name', 'detail'], EACH = ['kind', 'classname', 'field'];
const matches = (source, text) => source === undefined || new RegExp(source).test(text ?? '');

function check(rule) {
	if (!rule.suite || !rule.reason) throw new Error(`an expected difference names its suite and its reason: ${JSON.stringify(rule)}`);
	if (![...WHOLE, ...EACH].some((key) => rule[key] !== undefined)) throw new Error(`an expected difference says what it matches, not its whole suite: ${JSON.stringify(rule)}`);
}

/** The results with those that the rules explain marked 'expected', each with the reason. */
export function applyExpected(results, rules) {
	rules.forEach(check);
	return results.map((result) => {
		if (result.status !== 'fail' && result.status !== 'warn') return result;
		const own = rules.filter((rule) => rule.suite === result.suite && matches(rule.name, result.name));
		const byEach = own.filter((rule) => EACH.some((key) => rule[key] !== undefined));
		const whole = own.find((rule) => !byEach.includes(rule) && matches(rule.detail, result.detail));
		if (whole) return { ...result, status: 'expected', reason: whole.reason, was: result.status };
		const explain = (diff) => byEach.find((rule) => EACH.every((key) => matches(rule[key], diff[key] ?? '')));
		const used = (result.diffs ?? []).map(explain).filter(Boolean);
		if (!used.length) return result;
		const left = result.diffs.filter((diff) => !explain(diff));
		if (!left.length && !result.also?.length) return { ...result, status: 'expected', reason: [...new Set(used.map((rule) => rule.reason))].join('; '), was: result.status };
		return { ...result, diffs: left, detail: [summarise(left), ...(result.also ?? []), `${used.length} expected`].filter(Boolean).join('; ') };
	});
}
