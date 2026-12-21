// PartialSupportNote — the years (or partners, or UFs) whose price or yield stands on part of
// its base, with the rule stated in ONE place.
//
// A price divides value by quantity, and a yield production by area, only over the rows that
// carry both halves (CLAUDE.md, "The two halves of a ratio must cover the same rows"). Where
// those rows hold too little of the base (window.pricedShareLow), the screen names the cases and
// says what the percentage is. Six screens wrote that rule in seven places, differing in their
// parameters (quantity or weight, the base of the share), and Parceiros also in form: its own
// wording, and the share printed with fmtPct, whose single decimal reads a share below 0,05% as
// "0,0%". The title, the rule sentence and the item format (fmtPctSig) live here now.
//
// The caller still writes what only it knows: where the part without both halves is
// (`contexto`), what the percentage is a share of (`base`) and, optionally, a closing sentence
// (`depois`).
import './CollapsingNameList.jsx';

function PartialSupportNote({
  medida = 'preço',          // 'preço' | 'rendimento'
  quantidade = 'quantidade', // a price's other half: 'quantidade', or 'peso' where it is a net weight
  parteDe,                   // the title's base: 'do valor' for a price, 'da produção' for a yield
  base,                      // what the percentage is a share of: 'do valor do ano', 'da produção da UF'
  contexto,                  // JSX: where the part without both halves is
  depois,                    // JSX, optional: a closing sentence
  itens,                     // the names, already formatted (window.partialSupportItem)
  substantivo,               // what the count counts once the list collapses: 'anos', 'UFs'
}) {
  if (!itens || !itens.length) return null;
  const rendimento = medida === 'rendimento';
  const titulo = rendimento
    ? `Rendimento apoiado em parte ${parteDe || 'da produção'}`
    : `Preço apoiado em parte ${parteDe || 'do valor'}`;
  const regra = rendimento ? (
    <>
      O rendimento só pode ser calculado onde produção e área existem juntas, e a porcentagem é
      quanto {base} sustenta o rendimento exibido.
    </>
  ) : (
    <>
      Um preço só pode ser calculado onde valor e {quantidade} existem juntos, e a porcentagem é
      quanto {base} sustenta o preço exibido.
    </>
  );
  return (
    <window.CollapsingNameList
      titulo={titulo}
      itens={itens}
      substantivo={substantivo}
      regra={<>{contexto} {regra}{depois ? <> {depois}</> : null}</>} />
  );
}

// One item of the list: the name and its share, "2019 (72,0%)". fmtPctSig keeps a digit of a
// share below 1% ("0,04%") where fmtPct's single decimal would print "0,0%".
window.partialSupportItem = (nome, parcela) => `${nome} (${window.fmtPctSig(parcela)})`;

window.PartialSupportNote = PartialSupportNote;
export default PartialSupportNote;
