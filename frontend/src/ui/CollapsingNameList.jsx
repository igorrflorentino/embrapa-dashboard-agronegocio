// CollapsingNameList — a note that enumerates names without turning into a wall.
//
// The project rule forbids invisible filtering and, in the same spirit, forbids a caveat
// that does not say ABOUT WHOM: someone looking for a specific name must be able to find
// it, and an "e mais 30" breaks exactly that. But the "enumere todos" rule was
// written for lists of five or six names. Above LISTA_LONGA the enumeration goes into a
// COLLAPSED <details>: the count and the rule stay in view, and the whole list is one
// click away. Collapsing is not omitting.
//
// This used to live INSIDE MaterialityFloorNote, and so the price-coverage note
// (ViewPartners, v1.70.0) was born without it — it enumerated 19 of the 30 partners shown in
// a run-on paragraph, measured in the madeira agrupamento, with the note that collapses right
// below it on the SAME screen. It is the most frequent defect pattern of this codebase: the
// right rule existed in one place and did not propagate. A shared atom is what prevents the
// third repetition.
function CollapsingNameList({
  titulo,       // 'Fora do ranking por produção' · 'Preço apoiado em parte do comércio'
  itens,        // the rows ALREADY FORMATTED: ['Guam (55%)', 'Fiji (81%)', …]
  substantivo,  // 'UFs' / 'parceiros' — what the count counts when the list collapses
  regra,        // the text that states WHY these names are here (JSX)
  marginTop = 10,
  // For names that are not a plain list (v1.108.39): the territorial recorte joins mesorregiões
  // and municípios with " · " and " e ", and has a counted form of its own ("Marajó (PA) ·
  // 15 municípios"). `texto` replaces the comma-joined list; `resumo`, the count left in view
  // once it collapses. `itens` still gives the count that decides whether it collapses.
  texto,
  resumo,
}) {
  if (!itens || !itens.length) return null;
  const lista = texto || itens.join(', ');
  if (itens.length <= LISTA_LONGA) {
    return (
      <p className="caption" style={{ marginTop }}>
        {titulo}: <strong>{lista}</strong>. {regra}
      </p>
    );
  }
  return (
    <div className="caption" style={{ marginTop }}>
      <p style={{ margin: 0 }}>
        {titulo}: <strong>{resumo || `${itens.length}${substantivo ? ` ${substantivo}` : ''}`}</strong>. {regra}
      </p>
      <details style={{ marginTop: 4 }}>
        <summary style={{ cursor: 'pointer' }}>Ver quais</summary>
        <p style={{ margin: '4px 0 0' }}>{lista}</p>
      </details>
    </div>
  );
}

// Above this the enumeration collapses. 10 fits in two lines at the width of a card; 19 (the
// coverage note in madeira) takes five, and 38 (the price floor in COMEX) takes eight.
const LISTA_LONGA = 10;

window.CollapsingNameList = CollapsingNameList;
export default CollapsingNameList;
