// filterSummary.js — the pt-BR geographic-scope summary strings for FilterMenu.
//
// FilterMenu builds TWO geo summaries from the same selection: the live header
// line ("todo o território", lowercase) and the apply-time chip ("Todo o
// território", title case, used in the filter chip bar). Their wording differs,
// and so do their *partial* branches — the header keys on whether the banco is
// muni-SLICEABLE (a capability), the chip on whether the muni selection is FULL.
// They were buried in the 1101-line component as two inline ternary chains that
// had already drifted; co-locating them here (with a shared test) makes the
// difference explicit and keeps the two from silently diverging further.
//
// String functions with no React and no state of their own, so they're unit-tested
// directly (filterSummary.test.js). They read two shared things at CALL time, never at
// load: the UF and region registries (data.js: window.UF_DATA, window.REGIONS) and the
// panel's one prose list (seriesUtils.js: window.listaComE), which main.jsx loads after
// this module.

// Is the município selection a narrowing? A count of 0 is an emptied/cleared facet, which
// dataFilters treats as NO constraint (shows all), and a full selection is no constraint
// either — so 0 and full both read as "no narrowing", and neither renders "0 municípios".
// Telling "full" apart needs the universe, which is the IBGE mesh. While the mesh loads — and
// for good when it FAILED — that universe is unknown (`muniUniverseUnknown`), but the
// selection is not: it travels as a list of codes, and a full one is stored as null, so a
// non-empty list is a narrowing. Reading it as none described the recorte as WIDER than it
// is: a deep link to two municípios of the Pará chipped as "1 nação · 1 UF" under a failed
// mesh, and the ABNT citation quotes the chip (v1.108.1).
function muniNarrowing({ munisSize, munisTotal, muniSliceable, muniUniverseUnknown }) {
  if (!(munisSize > 0)) return false;
  if (muniSliceable) return munisSize < munisTotal;
  return !!muniUniverseUnknown;
}

// ── A whole region is named (v1.108.58) ─────────────────────────────────────────────────
// A region reaches the data only through its states (dataFilters.js), so the text reads the
// selected UFs, never the region checkboxes: the nine UFs of the Nordeste ARE the Nordeste,
// however they were chosen — a click on the map, a link with `rg=NE`, the menu. Until
// v1.108.58 every surface counted them: the filter, the menu's line and the ABNT citation
// said "1 nação · 9 UFs" under a map trail that said "Brasil › Nordeste", because main.jsx
// handed geoChipText the five regions every time and neither function looked at the UFs.
//
// One rule for every surface:
//   - a region whose every UF is selected is named, in the registry's (IBGE's) order:
//     "Nordeste", "Nordeste e Sul";
//   - a UF that completes no region is COUNTED on the screen ("Nordeste e mais 1 UF") and
//     written by its abbreviation in a file, which never counts ("Nordeste e MG");
//   - with no whole region the selection keeps its count ("1 nação · 5 UFs"): part of a
//     region is never named as the region, which would state the recorte WIDER than it is;
//   - all five regions are Brasil and keep Brasil's text, and a code the registry does not
//     know (a COMEX pseudo-origin) completes no region and is counted with the loose UFs;
//   - a município or a recorte below the UF keeps the recorte's text: the region holding it
//     is wider than the data. The callers check that before asking for a region.
// Without the registries (or the prose list) nothing is named, and the count stays.
function wholeRegions(ufs) {
  if (!Array.isArray(ufs) || !ufs.length || typeof window === 'undefined') return null;
  const regions = Array.isArray(window.REGIONS) ? window.REGIONS : [];
  const tiles = Array.isArray(window.UF_DATA) ? window.UF_DATA : [];
  if (!regions.length || !tiles.length) return null;
  const chosen = new Set(ufs.map(String));
  const ufsOf = (id) => tiles.filter((t) => t.region === id).map((t) => t.uf);
  const whole = regions.filter((r) => {
    const own = ufsOf(r.id);
    return own.length > 0 && own.every((uf) => chosen.has(uf));
  });
  if (!whole.length || whole.length === regions.length) return null;
  const covered = new Set(whole.flatMap((r) => ufsOf(r.id)));
  return {
    names: whole.map((r) => r.label || r.id),
    loose: [...chosen].filter((uf) => !covered.has(uf)).sort(),
  };
}

// The screen's form: the whole regions named, the other UFs counted. Null when no region is
// whole, and the caller keeps its count.
function regionsChipText(ufs) {
  const r = wholeRegions(ufs);
  if (!r || typeof window.listaComE !== 'function') return null;
  const n = r.loose.length;
  return window.listaComE(n ? [...r.names, `mais ${n} ${n === 1 ? 'UF' : 'UFs'}`] : r.names);
}

// A file's form, which never counts: the whole regions named, the other UFs by abbreviation.
// Null when no region is whole, and the file keeps its own list of abbreviations.
function regionsFileText(ufs) {
  const r = wholeRegions(ufs);
  if (!r || typeof window.listaComE !== 'function') return null;
  return window.listaComE([...r.names, ...r.loose]);
}

const filterSummary = {
  wholeRegions,
  regionsChipText,
  regionsFileText,

  // Live header line (FilterMenu.summary.geoTxt). Lowercase prose.
  geoHeaderText({
    hasGeo,
    nationsSize,
    nationsTotal,
    hasOnlyBR,
    regionsSize,
    regionsTotal,
    statesSize,
    statesTotal,
    munisSize,
    munisTotal,
    muniSliceable,
    muniUniverseUnknown,
    subUf,
    ufs,
  }) {
    const muniNarrowed = muniNarrowing({ munisSize, munisTotal, muniSliceable, muniUniverseUnknown });
    const muniFull = !muniNarrowed;
    if (!hasGeo) return 'sem recorte geográfico';
    // A sub-UF recorte (mesorregião / microrregião / região intermediária / imediata)
    // restricts the data to a FRACTION of one state, and it is invisible to every count
    // here: `statesSize` stays at its total because no UF was deselected. Without this
    // branch the summary answered "todo o território" / "Brasil · 27 UFs" for a
    // 16-município slice of the Pará — asserting the opposite of the active filter — and
    // the ABNT "consulta detalhada" reference quoted the chip verbatim, beside a
    // permalink that carried the recorte. The rule that a recorte must never be
    // described as WIDER than it is already existed for the territorial trail
    // (geoDrill.subUfLabel, v1.33.1) and for the menu's own "recorte ativo" badge; it
    // had simply never reached the two surfaces that leave the screen.
    if (subUf) return subUf;
    if (
      nationsSize === nationsTotal &&
      regionsSize === regionsTotal &&
      statesSize === statesTotal &&
      muniFull
    )
      return 'todo o território';
    if (hasOnlyBR && statesSize === statesTotal && muniFull) return 'Brasil · todos os estados';
    // A whole region is named, with the chip's very words (regionsChipText). Only when no
    // município narrows: the region holding the chosen municípios is wider than the data.
    const regions = muniFull ? regionsChipText(ufs) : null;
    if (regions) return regions;
    // FILT-4: this used to read "${statesSize} UF" unconditionally (never pluralized,
    // so 14 UFs still read "14 UF") and mention "todos os municípios" even at
    // statesSize=0 — contradicting the section summary's own "0 municípios" a few
    // lines below in FilterMenu, both built from this same file to prevent exactly
    // that drift. A município count only means something once at least one UF is
    // selected, so it's included only then — same guard the chip already applied.
    const ufLabel = `${statesSize} ${statesSize === 1 ? 'UF' : 'UFs'}`;
    // `|| muniNarrowed`: with the universe unknown nothing is sliceable yet, but a narrowing
    // the selection already carries must still be said.
    if ((muniSliceable || muniNarrowed) && statesSize > 0) {
      const muniLabel = muniNarrowed
        ? `${munisSize} ${munisSize === 1 ? 'município' : 'municípios'}`
        : 'todos os municípios';
      return `${nationsSize} nação(ões), ${ufLabel}, ${muniLabel}`;
    }
    return `${nationsSize} nação(ões), ${ufLabel}`;
  },

  // Apply-time chip (FilterMenu.buildChipSummary.geoChip). Title case + counts.
  geoChipText({
    hasGeo,
    nationsSize,
    nationsTotal,
    hasOnlyBR,
    regionsSize,
    regionsTotal,
    statesSize,
    statesTotal,
    munisSize,
    munisTotal,
    muniSliceable,
    muniUniverseUnknown,
    subUf,
    ufs,
  }) {
    // 0 municípios = an emptied/cleared facet = NO município narrowing (dataFilters shows
    // all), same as a full selection — so it counts as muniFull and never prints
    // "0 municípios" while the data shows every município. (muniNarrowing, above.)
    const muniNarrowed = muniNarrowing({ munisSize, munisTotal, muniSliceable, muniUniverseUnknown });
    const muniFull = !muniNarrowed;
    if (!hasGeo) return 'Não se aplica';
    // A sub-UF recorte (mesorregião / microrregião / região intermediária / imediata)
    // restricts the data to a FRACTION of one state, and it is invisible to every count
    // here: `statesSize` stays at its total because no UF was deselected. Without this
    // branch the summary answered "todo o território" / "Brasil · 27 UFs" for a
    // 16-município slice of the Pará — asserting the opposite of the active filter — and
    // the ABNT "consulta detalhada" reference quoted the chip verbatim, beside a
    // permalink that carried the recorte. The rule that a recorte must never be
    // described as WIDER than it is already existed for the territorial trail
    // (geoDrill.subUfLabel, v1.33.1) and for the menu's own "recorte ativo" badge; it
    // had simply never reached the two surfaces that leave the screen.
    if (subUf) return subUf;
    if (hasOnlyBR && statesSize === statesTotal && muniFull) return `Brasil · ${statesTotal} UFs`;
    if (
      nationsSize === nationsTotal &&
      regionsSize === regionsTotal &&
      statesSize === statesTotal &&
      muniFull
    )
      return 'Todo o território';
    if (!muniFull)
      return `${statesSize} ${statesSize === 1 ? 'UF' : 'UFs'} · ${munisSize} ${munisSize === 1 ? 'município' : 'municípios'}`;
    // A whole region is named ("Nordeste"); the UFs that complete none are counted beside it.
    // No whole region: the count below, as before (regionsChipText says why).
    const regions = regionsChipText(ufs);
    if (regions) return regions;
    return `${nationsSize} ${nationsSize === 1 ? 'nação' : 'nações'} · ${statesSize} ${statesSize === 1 ? 'UF' : 'UFs'}`;
  },
};

window.filterSummary = filterSummary;
export default filterSummary;
