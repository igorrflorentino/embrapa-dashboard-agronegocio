// ViewPartners — trading-partner rankings (country or UF). Generic via
// the partnerData contract (real Gold data).
//
// The ranking dimension is switchable between Capital (valor, in the currency ×
// correction of the conventions strip — `data.unit`), Volume (net weight) and Preço
// médio (valor ÷ peso, per kg in that same currency). The metric is sent to the
// producer so the ranking is recomputed SERVER-SIDE (a niche high-unit-price
// buyer tops the price ranking but has a small total value — re-sorting a
// value-ranked page client-side would drop it). See serving/sql.trade_by_partner.
//
// That same comment described the defect and drew the opposite conclusion: it guaranteed that the
// niche buyer would RISE, and the top of "Preço médio" became Lesotho with 1 kg — US$
// 11,00 of trade in all of history. A kilo is not a price. Since v1.59.0 the
// serializer applies a materiality floor BEFORE the top-N cut (the SQL has no LIMIT,
// the serializer's `head` IS the cut), and sends in `belowFloor` whoever was left out, so the
// note below can name them — the REAL niche keeps rising: Estonia, with 3.604 t at
// US$ 2,20/kg, is the top now.

// window.PartialSupportNote — names the partners whose price rests on part of their trade.
import './PartialSupportNote.jsx';

const _PARTNER_METRICS = [
  { id: 'value',  label: 'Capital',     field: 'value',  additive: true },
  { id: 'weight', label: 'Volume',      field: 'weight', additive: true },
  { id: 'price',  label: 'Preço médio', field: 'price',  additive: false },
];

// Below window.PRICED_SHARE_MIN of coverage the note names the partner (seriesUtils.js, where
// the calibration lives). The price divides only the value of the rows that HAVE a weight
// (COMTRADE publishes rows with a value and no quantity), so it describes part of what the
// partner trades. The threshold is shared with the per-product price (v1.108.10).

// '—' for a value that is not there, never a formatted "0": `Number(v || 0)` turned the
// absence into a measurement before any caller could refuse it.
const _nf = (v, d = 0) => {
  const n = v == null ? NaN : Number(v);
  return Number.isFinite(n)
    ? n.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d })
    : '—';
};

function ViewPartners({ summary, conventions, database }) {
  const [metric, setMetric] = window.React.useState('value');
  const banco = window.bancoById(database);
  const data  = window.partnerData(database, summary, metric);
  const spec  = _PARTNER_METRICS.find((m) => m.id === metric) || _PARTNER_METRICS[0];

  // How each metric formats a partner's measure for display. The currency is `data.unit`
  // — the one the server summed, which follows the conventions strip — never a fixed US$:
  // a hard-coded symbol is how this screen kept saying "US$" over whatever was chosen.
  // `null` = no value in this convention (a partner traded only in years the chosen
  // currency cannot value — see ValueGapNote): '—', never a fabricated "0,00 mi".
  const fmtMoney = (v) => v == null ? '—'
    : data.unit + ' ' + (v >= 1000 ? _nf(v / 1000, 1) + ' bi' : _nf(v, v < 10 ? 2 : 0) + ' mi');
  const fmtMetric = (p) => {
    const v = p && p[spec.field];
    if (metric === 'value')  return fmtMoney(v);
    // A partner that reports value and no net weight (COMTRADE has 79 mil such rows) has no
    // tonnage to show: "0 t" would say it shipped nothing.
    if (metric === 'weight') return v == null ? '—' : _nf(v * 1000) + ' t'; // mil t → t (pt-BR)
    return v == null ? '—' : data.unit + ' ' + _nf(v, 2) + '/kg'; // price (unit/kg)
  };

  const partners = data.partners || [];
  // Only in the PRICE ranking: in the additive ones (capital, volume) the sum covers everything the
  // partner trades, and there is no part left out to state.
  // pricedShareLow refuses an unknown share: `null < 0.9` is true in JS, and would name as
  // "low coverage" exactly the partner whose coverage we do not know.
  const parcial = metric !== 'price' ? [] : partners.filter((p) => window.pricedShareLow(p && p.pricedShare));
  const valOf = (p) => (p && p[spec.field]) || 0; // price null → 0 (bar/scale only)
  const max = Math.max(...partners.map(valOf), spec.id === 'price' ? 0.0001 : 1);
  const top = partners[0];

  // top-3 concentration only makes sense for additive metrics (valor, peso); for
  // preço médio (a ratio) show the value range across the ranked partners instead.
  // ratioPresent, not `|| 1`: with no partner at all the top-3 concentration came out "0%",
  // which reads as "perfectly dispersed" — the opposite of "there is nothing to concentrate".
  const sumField = window.sumPresent(partners.map(valOf));
  const kpi3 = spec.additive
    ? {
        label: 'Concentração nos 3 maiores',
        value: window.fmtPct(window.ratioPresent(
          partners.slice(0, 3).reduce((s, p) => s + valOf(p), 0), sumField)),
        sub: `do ${metric === 'value' ? 'fluxo' : 'volume'} total`,
      }
    : {
        label: 'Faixa de preço',
        value: partners.length
          ? `${data.unit} ${_nf(Math.min(...partners.map(valOf).filter((v) => v > 0)), 2)}–${_nf(max, 2)}/kg`
          : '—',
        sub: 'menor – maior',
      };

  return (
    <>
      {/* Honest note when the origin-UF filter cannot apply (country-origin banco). */}
      <window.NotApplicableNote note={data.notApplicable} />
      {/* Distinct error state when the /api/partners fetch FAILED (not "0 parceiros"). */}
      <window.LoadErrorNote error={data.loadError} />

      <div className="kpi-row">
        <window.KpiCardSpark label={`Maior ${data.flowLabel}`} value={top?.name || '—'} sub={fmtMetric(top)} />
        <window.KpiCardSpark label="Parceiros mapeados" value={partners.length} sub={`por ${spec.label.toLowerCase()}`} />
        <window.KpiCardSpark label={kpi3.label} value={kpi3.value} sub={kpi3.sub} />
        <window.KpiCardSpark label="Abrangência geográfica" value={banco?.scope || '—'} sub={banco?.domain || ''} />
      </div>

      <div className="card">
        <window.SectionHeader
          overline={`Ranking · ${data.flowLabel}`}
          title={`Maiores parceiros comerciais · ${spec.label}`}
          action={
            <div className="seg">
              {_PARTNER_METRICS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={'seg-opt ' + (metric === m.id ? 'on' : '')}
                  onClick={() => setMetric(m.id)}
                >
                  <span>{m.label}</span>
                </button>
              ))}
            </div>
          }
        />
        {/* The convention the number REALLY carries, dictated by the server. Without it the
            conventions strip said "IPCA" over a nominal sum, and nobody on the screen
            had a way to know: in a historical ranking the correction weighs more on the
            older flows and can reorder the countries. Volume has no currency. */}
        {/* And the period: each total is ONE number over many years, and the screen stated the currency and the
            correction but not WHICH years (v1.105.0). `sumRange` is the years with a value in the
            convention — hence only in Capital and Preço médio: Volume also sums the years
            the convention does not value, and the same period would say less than what it sums. */}
        {metric !== 'weight' && data.valueLabel && (
          <p className="caption ptn-valuation" style={{ marginBottom: 8 }}>
            {data.valueLabel}
            {window.periodoDaSoma && window.periodoDaSoma(data.sumRange)
              && ` · ${window.periodoDaSoma(data.sumRange)}`}
          </p>
        )}
        {/* Weight does not depend on the currency: the gap only applies to Capital and Preço médio. */}
        {metric !== 'weight' && <window.ValueGapNote gap={data.valueGap} unit={data.unit} />}
        <div className="ptn-list">
          {partners.map((p, i) => (
            <div key={p.name} className="ptn-row">
              <span className="ptn-rank tnum">#{i + 1}</span>
              <span className="ptn-name">{p.name}</span>
              <div className="ptn-bars">
                {metric === 'value' ? (
                  <>
                    <div className="ptn-bar exp" style={{ width: (p.exp / max * 100) + '%' }} title={'Exportação ' + fmtMoney(p.exp)}></div>
                    <div className="ptn-bar imp" style={{ width: (p.imp / max * 100) + '%' }} title={'Importação ' + fmtMoney(p.imp)}></div>
                  </>
                ) : (
                  <div className="ptn-bar exp" style={{ width: (valOf(p) / max * 100) + '%' }} title={fmtMetric(p)}></div>
                )}
              </div>
              <span className="ptn-val tnum">{fmtMetric(p)}</span>
            </div>
          ))}
        </div>
        {/* Whoever the materiality floor took out of the PRICE ranking (only it: value and volume
            are additive, and a tiny partner sinks on its own — a RATIO, however, rises to the
            top with a tiny base). Measured in production: the top was Lesotho with 1 kg,
            US$ 11,00 of trade in all of history. The floor comes from the server, because the
            top-N cut happens there; `belowFloor` is what lets us name them here.
            The magnitude always comes out in kg: by the floor's definition everything here is below
            100 t, and in tonnes Monaco's 1.522 kg became "2 t" — a rounding
            that erases precisely the information for which it left the ranking. */}
        {/* Self-trade leaves the ranking on the SERVER (sql._exclude_self_partner), and vanishes
            silently if nobody says so. It is deterministic — it is always the reporter
            itself —, so a fixed sentence is exact and needs no data in the contract. */}
        <p className="caption" style={{ marginTop: 10 }}>
          O <strong>autocomércio</strong> fica fora deste ranking: a linha em que o
          parceiro é o próprio país declarante registra mercadoria nacional retornada
          (o MDIC lhe dá código de país próprio), e um país não é parceiro de si mesmo.
          Media <strong>US$ 3,50/kg</strong> e ocupava a segunda posição em preço médio.
        </p>
        {/* Collapses above 10 names, through the same atom as the floor note just below.
            Measured in production with every reporter (again on 2026-12-21): in the madeira
            agrupamento this note reaches 19 of the 30 partners shown, and listing them inline
            took five lines, the conclusion buried under its own list. With Brazil alone, the
            screen's default, it names none. The rule and the item format are every price screen's
            (window.PartialSupportNote); this screen alone printed the share with fmtPct, whose
            single decimal reads a share below 0,05% as "0,0%". */}
        <window.PartialSupportNote
          parteDe="do comércio"
          itens={parcial.map((p) => window.partialSupportItem(p.name, p.pricedShare))}
          substantivo="parceiros"
          quantidade="peso"
          base="do comércio de cada um"
          contexto={
            <>
              No comércio desses parceiros, o país declarante registrou parte das
              transações <em>sem</em> quantidade.
            </>
          }
          depois="O restante entra no ranking de Capital, onde o valor é o próprio dado." />
        <window.MaterialityFloorNote
          dropped={data.belowFloor}
          valueKey="weight" labelKey="name"
          fmt={(v) => _nf(v * 1e6, 0) + ' kg'}
          floor={{ minShare: window.PARTNER_PRICE_FLOOR.minShare,
                   minAbs: window.PARTNER_PRICE_FLOOR.minAbs }}
          floorRel={null}
          titulo="Fora do ranking de preço"
          substantivo="parceiros" cada="Cada um"
          base="do peso do recorte"
          porque="comércio pequeno demais para o valor por quilo ser um preço de mercado"
          segue="Continuam nos rankings de Capital e Volume, onde o peso deles é o próprio dado." />
        {metric === 'value' && (
          <div className="ptn-legend">
            <span className="ptn-legend-item"><span className="ptn-legend-dot exp"></span>Exportação</span>
            <span className="ptn-legend-item"><span className="ptn-legend-dot imp"></span>Importação</span>
          </div>
        )}
      </div>
    </>
  );
}

window.ViewPartners = ViewPartners;
