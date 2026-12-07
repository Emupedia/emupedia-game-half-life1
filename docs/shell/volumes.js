// A game's own volumes (its sound effects, its music) in the settings panel.  The panel builds a row for each control of the settings model it finds, so a game
// describes its volumes once, as a list, and this makes the controls for the model, the rows for the Sound section and the link between each slider and the game:
//
//   const volumes = [{ id: 'music', label: 'Music', help: '...', dflt: 100, get: () => 0..100, set: (v) => ... }];
//   const { model, sound } = volumeControls(volumes);     // model: HTML for options.stage.model, sound: for options.bar.menu.sound
//   const bound = bindVolumes(volumes);                   // once the page has the stage; bound.refresh() reads the game's values again

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** The model controls (one slider for each volume, #vol-<id>) and the function that adds their rows to the Sound section, in the order of the list. */
export function volumeControls(volumes) {
  const model = volumes.map((v) => `<input id="vol-${v.id}" type="range" min="0" max="100" step="1" value="${Number(v.dflt)}" aria-label="${escape(v.label)} volume" title="${escape(v.help)}">`).join('\n');
  return {
    model,
    sound(d, ui) {
      for (const v of volumes) {
        const input = ui.sel(`vol-${v.id}`);
        if (input) d.push(ui.sliderRow(input, v.label, v.dflt, { cls: 'mix', aria: `${v.label} volume` }));
      }
    },
  };
}

/** Sets each slider to what the game has now (its default when the game has no number) and passes every move of it to the game.  Returns { refresh() }, which sets the
 * sliders from the game again (the game's volumes are another's when another game, or another saved setting, starts) without adding listeners again. */
export function bindVolumes(volumes, root = globalThis.document) {
  const inputs = new Map();
  const show = (v, input) => {
    const now = v.get();
    input.value = String(now === null || now === undefined || !Number.isFinite(Number(now)) ? v.dflt : Number(now));
  };
  for (const v of volumes) {
    const input = root.getElementById(`vol-${v.id}`);
    if (!input) continue;
    show(v, input);
    input.addEventListener('input', () => v.set(Number(input.value)));
    inputs.set(v, input);
  }
  return { refresh() { for (const [v, input] of inputs) show(v, input); } };
}
