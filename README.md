# Crystal Field Day! (CHEM 1B Chapter 19: Transition Metals and Coordination Chemistry)

Study game for CHEM 1B, matched to OpenStax *Chemistry 2e* Chapter 19 (19.1 transition metals, 19.2 coordination chemistry, 19.3 spectroscopic and magnetic properties). Live at https://itsdrdan.github.io/coordination/ (after it is published).

Current version: 1.3

- 1.3 (2026-12-08): tin and lead complexes for naming practice: [SnCl₆]²⁻ hexachlorostannate(IV), [Sn(OH)₆]²⁻ hexahydroxostannate(IV), [PbCl₆]²⁻ hexachloroplumbate(IV), [Pb(OH)₆]²⁻ hexahydroxoplumbate(IV), and their K⁺/Na⁺ salts (wrong choices include "tinate"/"leadate"). They show up in Name It and in coordination number, oxidation state, charge and ions-in-solution questions; as main-group metals they stay out of the d-electron and crystal-field questions.

- 1.2 (2026-12-08, review fixes): typed Δ/λ answers that round to a multiple of 10 (200, 130) count as right typed plainly ("200") or with sig figs shown ("200.", 2.00×10²), as in Dose Right 1.5; a 📝 tip then shows how to write all 3 sig figs. The "took from 3d first" distractor is d − (4s electrons), so Cr and Cu (4s¹) get the right wrong answer. Oxidation-state reason fits complexes with only neutral ligands. [Co(EDTA)]⁻ low spin is explained by Co³⁺, not by calling EDTA strong field. High-spin d⁵ is explained as pale (spin-forbidden), and wavelength questions skip it. "Complex" for neutral species; a better cisplatin hint.

- `index.html`: the whole game (standalone). Built from `Study Games/game-template.html`; loads the shared `chemparse.v2.js`, `tour.v2.js`, `games/track.js`, `present.js`, `icons.js`, `embed.js` (Canvas height + `ddView`) and `party.v1.js`.
- Modes:
  - 🏷️ Name It: formula → name and name → formula for 58 complex ions and 26 salts. Wrong choices are real mistakes (charge of the complex used as the Roman numeral, -ate on a cation or missing on an anion, ironate for ferrate, ligands out of ABC order, "ammonia"/"water" for ammine/aqua, triethylenediamine for tris(ethylenediamine), "trichloride" on a counter ion), each with its own reason.
  - 🔢 Count It: coordination number (en/ox/EDTA count by donor atoms), oxidation state of the metal (with counter ions), d-electron count, ion electron configurations (4s leaves first), charge of a complex ion, Werner's AgCl test, ions in solution.
  - 🦀 Ligand Lab: denticity, chelating ligands, chelate effect, EDTA, heme and CO poisoning, cisplatin, cis/trans and fac/mer isomers drawn as 3-D octahedra or square-planar complexes, counting geometric isomers, optical isomers.
  - 🌈 Split It: tap electrons into octahedral, tetrahedral and square-planar d-orbital diagrams (empty → ↑ → ↑↓; graded for electron count, high/low spin and Hund's rule), unpaired electrons, para/diamagnetism, high vs. low spin, spectrochemical series, which complex has the larger Δ / absorbs the shorter wavelength, color wheel and spectrum bar (color absorbed vs. seen), Δ from λ and λ from Δ (typed, 3 sig figs), why d¹⁰ ions are colorless.
  - 🎯 Skill Check: 10 questions (2 Name It, 3 Count It, 2 Ligand Lab, 3 Split It) and a study plan that links to the mode for each missed topic.
- Every question has a 💡 hint, a why-explanation and a reason for each wrong choice. Hints link to the closest ItsDrDan video (configurations, Hund's rule, Roman numerals, paramagnetism, cis/trans, chirality, light) or, where there is none yet, the OpenStax section.
- 🧭 First-time tour (shared `tour.v2.js`), never over a `?mode=` deep link. Deep links: `?mode=name|count|ligand|split|quiz`.
- Next and Check keep the question on screen inside Canvas (`ddView`). Celebrations from `party.v1.js`; a Skill Check of 8+ goes big.
- 📺 Present to class: `?present` or Shift+P sends multiple-choice questions to the Final Boss Class Game.
- Related: Equilibrium Park's pink ⇌ blue cobalt chloride lab shows [Co(H₂O)₆]²⁺ ⇌ [CoCl₄]²⁻.
- Tests: `node tools/check.js [n]` loads the chemistry block of `index.html` (between `CORE-START` and `CORE-END`) and re-derives every keyed answer with independent code: names from its own rules, d counts from atomic numbers, unpaired electrons from an orbital-energy model, isomer counts and chirality by brute force over the symmetry operations, colors and Δ from its own constants. It also checks each generated question has its answer among the choices, no duplicates, a hint, a why and a reason for each wrong choice (≈320,000 checks at the default n).
- Phone: tested at 375 px in the browser and with real taps in the iPhone simulator (Safari and inside a cross-origin mock Canvas page). `html{touch-action:manipulation}` stops Safari's double-tap zoom when students tap an orbital box twice to pair electrons; after Check, the page scrolls so the Next button clears Safari's bottom bar.

Game design and chemistry by ItsDrDan. Code written with AI assistance (Claude) and checked by the author. © ItsDrDan, all rights reserved; free to play, reuse by permission only (see LICENSE).
