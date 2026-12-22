// The logic of a game's own "Redefine keys" screens, for a game that keeps its key bindings itself (Half-Life 1's engine: a key does one command), with no DOM.
// A game gives createCanvasShell a provider (options.keys) and the bar draws the screens from it; bar.js asks this module what to show and what to write.
//
//   keys = {
//     actions: [{ id, label, group, help? }],       what a key can do; the array may be filled in later (see available)
//     slots: 2,                                     how many keys an action shows (1: the game keeps one key an action, and no empty row to add another is shown)
//     mouse?: { buttons: [{ key, label, paints? }] },   the game's mouse keys, each of which takes one action; paints: which button of the picture of the mouse in How to play it
//                                                   colours, 'left', 'right', 'middle' or 'wheel' (Half-Life's names, MOUSE1 to MOUSE3 and MWHEELUP and MWHEELDOWN, need none)
//     live: true,                                   a change applies at once (no restart)
//     available?(),                                 false until the game has its actions (default: true)
//     fromEvent(event),                             { key } for a key press, or { refused: 'why' }
//     label(key),                                   what a key is called on the screen
//     code?(key),                                   the KeyboardEvent.code that names the picture of a key of the game ('' for none: How to play draws it as text)
//     read(),                                       { [key]: id of the action it does }, now
//     bind(key, id | null),                         the key does that action (null: nothing)
//     reset(),                                      the game's own defaults
//   }

/** The actions in groups, in the order the groups first appear. */
export function groupActions(actions) {
  const groups = [];
  for (const action of actions) {
    let group = groups.find((g) => g.group === action.group);
    if (!group) groups.push(group = { group: action.group, actions: [] });
    group.actions.push(action);
  }
  return groups;
}

/** Map of action id to the keys that do it, sorted by their label (so that a row keeps its place), for every action, empty or not.  A binding to a command that is not an
 * action is left out. */
export function keysByAction(bindings, actions, label) {
  const by = new Map(actions.map((a) => [a.id, []]));
  for (const [key, command] of Object.entries(bindings)) by.get(command)?.push(key);
  for (const keys of by.values()) keys.sort((a, b) => label(a).toLowerCase().localeCompare(label(b).toLowerCase()));
  return by;
}

/** What to write to give an action's slot (0, 1, ...) the key: ops is a list of { key, action } for provider.bind, the slot's old key first (unbound), and displaced is the
 * command that the key did before when it was another action's (also one that is not in the list), or null.  Nothing to do when the key is already the slot's, or one of
 * the action's other keys. */
export function planRebind({ bindings, actions, action, slot, key, label }) {
  const keys = keysByAction(bindings, actions, label).get(action) ?? [];
  if (keys.includes(key)) return { ops: [], displaced: null };
  const ops = [];
  if (keys[slot] !== undefined) ops.push({ key: keys[slot], action: null });
  ops.push({ key, action });
  const before = bindings[key];
  return { ops, displaced: before !== undefined && before !== action ? before : null };
}

/** What to write to empty an action's slot. */
export function planClear({ bindings, actions, action, slot, label }) {
  const key = (keysByAction(bindings, actions, label).get(action) ?? [])[slot];
  return { ops: key === undefined ? [] : [{ key, action: null }] };
}

/** Throws an Error that names the field when keys is not a provider (shape above). */
export function checkKeysProvider(keys) {
  const fail = (field, why) => { throw new Error(`keys.${field}: ${why}`); };
  if (!keys || typeof keys !== 'object') throw new Error('keys: a provider object is needed');
  if (!Array.isArray(keys.actions)) fail('actions', 'an array is needed');
  for (const a of keys.actions) if (!a || typeof a.id !== 'string' || typeof a.label !== 'string' || typeof a.group !== 'string') fail('actions', 'each action needs an id, a label and a group (all text)');
  if (!Number.isInteger(keys.slots) || keys.slots < 1) fail('slots', 'a whole number of 1 or more is needed');
  for (const name of ['fromEvent', 'label', 'read', 'bind', 'reset']) if (typeof keys[name] !== 'function') fail(name, 'a function is needed');
  if (keys.available !== undefined && typeof keys.available !== 'function') fail('available', 'a function is needed');
  if (keys.code !== undefined && typeof keys.code !== 'function') fail('code', 'a function is needed');
  if (keys.mouse !== undefined && !Array.isArray(keys.mouse?.buttons)) fail('mouse.buttons', 'an array is needed');
  for (const b of keys.mouse?.buttons ?? []) if (b?.paints !== undefined && !['left', 'right', 'middle', 'wheel'].includes(b.paints)) fail('mouse.buttons', `paints is left, right, middle or wheel, not ${JSON.stringify(b.paints)}`);
}
