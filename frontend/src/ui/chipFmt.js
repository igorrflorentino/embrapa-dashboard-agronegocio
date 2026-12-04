// chipFmt.js — shared formatters for the filter trigger-bar "chips".
//
// The chip labels (products / value range / quality) were implemented THREE
// times with identical rules: FilterMenu.buildChipSummary (operates on Sets),
// Dashboard.chipsFromRestoredSummary and Dashboard.defaultChipsFor (operate on
// arrays). A divergence there means a shared URL shows different chips than the
// FilterMenu would. Centralised here as pure functions over primitives so all
// three call ONE implementation. Loaded with the other data-layer scripts.

window.chipFmt = {
  // Product basket → chip. count = selected, total = catalogue size,
  // firstName = name to show when exactly one is selected.
  products(count, total, firstName) {
    if (count == null)            return `Todos (${total})`;   // null = no filter = all
    if (count === 0)              return 'Nenhum';
    if (count === total)          return `Todos (${total})`;
    if (count === 1)              return firstName || `1 de ${total}`;
    return `${count} de ${total}`;
  },

  // Year range → chip ("1986–2024").
  period(startYear, endYear) {
    return `${startYear}\u2013${endYear}`;
  },


  // Quality flags → chip. count null = no filter = all; labelOf maps id→label.
  quality(ids, total, labelOf) {
    if (ids == null)          return `Todas (${total})`;
    if (ids.length === 0)     return 'Nenhuma';
    if (ids.length === total) return `Todas (${total})`;
    const head = ids.slice(0, 2).map(labelOf).join(' \u00b7 ');
    return head + (ids.length > 2 ? ` +${ids.length - 2}` : '');
  },

  // States-only geography → chip (Dashboard's banco-aware default & restore).
  // hasGeo false = the banco has no geographic dimension.
  geoStates(stateCount, ufTotal, hasGeo) {
    if (!hasGeo) return 'Não se aplica';
    if (!stateCount || stateCount === ufTotal) return `Brasil \u00b7 ${ufTotal} UFs`;
    return `${stateCount} ${stateCount === 1 ? 'UF' : 'UFs'}`;
  },

  // COMTRADE país reporter → chip. sel = null (Brasil default) | '__all__' (world) | ISO
  // array. total = reporter universe size; nameOf(iso) → display name (single-country case).
  reporter(sel, total, nameOf) {
    if (sel == null) return 'Brasil';
    if (sel === '__all__') return total ? `Mundo (${total})` : 'Mundo';
    if (!Array.isArray(sel) || sel.length === 0) return 'Brasil';
    if (total && sel.length >= total) return `Mundo (${total})`;
    if (sel.length === 1) return (nameOf && nameOf(sel[0])) || sel[0];
    return `${sel.length} países`;
  },

  // The countries' names when `reporter` or `partner` only COUNTS them ("2 países", "2 de 246"),
  // sorted; null in every other case, where the label already names the scope (Brasil, Mundo,
  // Todos, one country). The two labels count on the same branch — a list of two or more,
  // short of the whole universe — so one rule serves both, with the same arguments as the
  // label: the label and the names cannot describe two selections. The chip has the filter
  // menu beside it to say which countries; a downloaded file has not, and the CSV writes these
  // names (v1.108.38), as it writes the UFs' acronyms where the Geografia chip says "2 UFs".
  countryNames(sel, total, nameOf) {
    if (!Array.isArray(sel) || sel.length < 2 || (total && sel.length >= total)) return null;
    return sel.map((iso) => (nameOf && nameOf(iso)) || iso)
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  },

  // COMTRADE país parceiro → chip. sel = null (all) | ISO array; total = partner universe.
  partner(sel, total, nameOf) {
    if (sel == null || !Array.isArray(sel) || sel.length === 0 || (total && sel.length >= total)) {
      return total ? `Todos (${total})` : 'Todos';
    }
    if (sel.length === 1) return (nameOf && nameOf(sel[0])) || sel[0];
    return `${sel.length} de ${total}`;
  },
};
