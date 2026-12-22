// FilterTriggerBar — active-filter chip row that opens the FilterMenu modal.
// Replaces the legacy <FilterBar> dropdown row.

function FilterTriggerBar({ summary, onOpen, live = true, banco = null, view = null, territoryCompare = null }) {
  // Soon banco → slim preview trigger (no real filters/data to export yet).
  if (!live) {
    return (
      <div className="fm-trigger-bar preview">
        <div className="fm-tb-chips">
          <span className="fm-tb-label">Filtros</span>
          <span className="fm-tb-preview-note">
            Disponíveis quando <strong>{banco ? banco.short : 'o banco'}</strong> for liberado
            {banco?.maturityDate ? ` · previsão ${banco.maturityDate}` : ''}
          </span>
        </div>
        <div className="fm-tb-acoes">
        <button className="fm-edit-btn" onClick={onOpen}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
               strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>
          </svg>
          Ver dimensões previstas
        </button>
        </div>
      </div>
    );
  }

  // The chip list comes from the shared resolver (scopeChips.js). It used to live here, which
  // made this bar the only place able to say what the recorte is — and the CSV confirmation
  // window has to say the SAME thing. Two copies of the rule is how the two surfaces end up
  // describing one selection in two ways.
  const chips = window.activeFilterChips
    ? window.activeFilterChips(summary, banco, { view, territoryCompare }) : [];

  // Two areas, not a single row: the chips sit in a container that wraps by itself and the action
  // in a container that does not. Before, everything was a sibling in a `flex-wrap`, so when the
  // chips filled the line the button dropped down with the last chip — the position of "Editar
  // filtros" depended on HOW MANY chips the banco exposes, and changed from perspectiva to
  // perspectiva. Now it anchors at the top right of the block, in any banco.
  return (
    <div className="fm-trigger-bar">
      <div className="fm-tb-chips">
        <span className="fm-tb-label">Filtros ativos</span>
        {chips.map((c, i) => (
          <span key={i} className="fm-chip-filter">
            <span className="fm-chip-k">{c.k}</span>{c.v}
          </span>
        ))}
      </div>
      {/* "Exportar CSV" moved from here to the topbar (AppShell), next to Citar/Compartilhar:
          the three carry the SAME state away — as a citation, as a URL and as a file — and the
          export is built from {view, banco, filters, conventions}, of which the filter is only
          one part. Here it was the only solid button of a bar that only describes state,
          and its vertical position varied with the height of the chips. */}
      <div className="fm-tb-acoes">
        <button className="fm-edit-btn" onClick={onOpen}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
               strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 20h4l10-10-4-4L4 16zM14 6l4 4"/>
          </svg>
          Editar filtros
        </button>
      </div>
    </div>
  );
}

window.FilterTriggerBar = FilterTriggerBar;
