import './CollapsingNameList.jsx';

// MaterialityFloorNote — names whoever a materiality floor took out of the comparison.
//
// The project rule forbids invisible filtering: if a number stopped being shown,
// the screen says WHICH ones and WHY. One single component, so that the views that apply
// `window.materialityFloor` do not describe the same refusal in different ways — that is
// how "the right rule existed in one place and did not propagate" became the most frequent
// defect pattern of this codebase.
//
// The STRUCTURE is what must be common and lives here: enumerate ALL the rows (never
// an "e mais N" — whoever looks for a specific name must be able to find it), show the
// concrete magnitude of each so the reader can judge alone, and state the RULE (the
// tests that failed), not a cause that would hold only for part of the list. The pt-BR
// text fragments stay with the caller, because the measure changes gender and unit.
//
// The COLLAPSING of a long list lives in CollapsingNameList.jsx, shared with the
// price-coverage note of ViewPartners.
function MaterialityFloorNote({
  dropped,          // the discarded rows (window.materialityFloor().dropped)
  valueKey,         // the magnitude the floor measured ('areaHa', 'production', …)
  labelKey = 'uf',  // what each row is called ('uf' in the territorial views, 'name'
                    // in the partners ranking, where the rows are countries)
  fmt,              // formatter of that magnitude (v => '205 ha')
  floor,            // { minShare, minAbs } — the calibration applied
  floorRel,         // the relative floor already converted to the unit, or null
  titulo,           // 'Fora da comparação por área'
  base,             // 'da área colhida do recorte'
  substantivo,      // 'UFs' / 'parceiros' — what the count counts, when the long list
                    // collapses and the number appears alone
  cada = 'Cada uma', // agreement: 'Cada uma' (UFs) · 'Cada um' (parceiros)
  porque,           // 'base pequena demais para o rendimento médio representar a UF'
  segue,            // 'Seguem no mapa em cinza, sem cor de intensidade.'
}) {
  if (!dropped || !dropped.length) return null;
  const ordenadas = dropped.slice()
    .sort((a, b) => (b[valueKey] || 0) - (a[valueKey] || 0));
  const itens = ordenadas.map(u => `${u[labelKey] ?? u.uf} (${fmt(u[valueKey] || 0)})`);
  // The sentence states ONLY the tests the floor really applies. materialityFloor accepts
  // one or two (the production floor uses only the relative one, because "is a real producer
  // of this crop" is a relative question; the area one uses both, because the validity of
  // a physical measure also depends on the absolute size of the sample). Announcing a
  // nonexistent test yielded "e de — mil t no total", a threshold nobody applied.
  const provas = [];
  if (floor.minShare > 0) {
    // Enough decimal places for the threshold not to vanish, WHATEVER it is: a
    // fixed number of places loses a small floor (0,01% becomes "0,0%" with one place,
    // 0,001% becomes "0,00%" with two), and "abaixo de zero" reads as a rule that
    // excludes nobody — beside a list of excluded ones. One place per order of
    // magnitude below 1 guarantees at least one significant digit.
    const pct = floor.minShare * 100;
    const casas = pct > 0 ? Math.max(0, Math.ceil(-Math.log10(pct))) : 1;
    provas.push(
      `${window.numBR(pct, casas)}% ${base}${floorRel != null ? ` (${fmt(floorRel)})` : ''}`,
    );
  }
  if (floor.minAbs > 0) provas.push(`${fmt(floor.minAbs)} no total`);
  const regra = (
    <>
      {cada} fica abaixo de{' '}
      {provas.length > 1 ? <>{provas[0]} <em>e</em> de {provas[1]}</> : provas[0]} — {porque}. {segue}
    </>
  );
  return (
    <window.CollapsingNameList
      titulo={titulo} itens={itens} substantivo={substantivo} regra={regra} />
  );
}

window.MaterialityFloorNote = MaterialityFloorNote;
export default MaterialityFloorNote;
