// ViewPartners — trading-partner rankings (country or UF). Generic via
// the partnerData contract (real Gold data).
//
// The ranking dimension is switchable between Capital (valor, in the currency ×
// correction of the conventions strip — `data.unit`), Volume (peso líquido) and Preço
// médio (valor ÷ peso, per kg in that same currency). The metric is sent to the
// producer so the ranking is recomputed SERVER-SIDE (a niche high-unit-price
// buyer tops the price ranking but has a small total value — re-sorting a
// value-ranked page client-side would drop it). See serving/sql.trade_by_partner.
//
// Esse mesmo comentário descrevia o defeito e tirava a conclusão oposta: garantiu que o
// comprador de nicho SUBISSE, e o topo de "Preço médio" virou o Lesoto com 1 kg — US$
// 11,00 de comércio em toda a história. Um quilo não é um preço. Desde a v1.59.0 o
// serializer aplica um piso de materialidade ANTES do corte top-N (o SQL não tem LIMIT,
// o `head` do serializer É o corte), e manda em `belowFloor` quem ficou de fora, para a
// nota abaixo nomeá-los — o nicho REAL continua subindo: a Estônia, com 3.604 t a
// US$ 2,20/kg, é o topo agora.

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
  // Só no ranking de PREÇO: nos aditivos (capital, volume) a soma cobre tudo o que o
  // parceiro comercia, e não há parte nenhuma de fora para enunciar.
  // pricedShareLow refuses an unknown share: `null < 0.9` is true in JS, and would name as
  // "low coverage" exactly the partner whose coverage we do not know.
  const parcial = metric !== 'price' ? [] : partners.filter((p) => window.pricedShareLow(p && p.pricedShare));
  const valOf = (p) => (p && p[spec.field]) || 0; // price null → 0 (bar/scale only)
  const max = Math.max(...partners.map(valOf), spec.id === 'price' ? 0.0001 : 1);
  const top = partners[0];

  // top-3 concentration only makes sense for additive metrics (valor, peso); for
  // preço médio (a ratio) show the value range across the ranked partners instead.
  // ratioPresent, não `|| 1`: sem parceiro algum a concentração top-3 saía "0%",
  // que se lê como "perfeitamente disperso" — o oposto de "não há o que concentrar".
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
        {/* A convenção que o número REALMENTE carrega, dita pelo servidor. Sem ela a
            faixa de convenções dizia "IPCA" sobre uma soma nominal, e ninguém na tela
            tinha como saber: num ranking histórico a correção pesa mais nos fluxos
            antigos e pode reordenar os países. Volume não tem moeda. */}
        {/* E o período: cada total é UM número sobre muitos anos, e a tela dizia a moeda e a
            correção mas não QUAIS anos (v1.105.0). `sumRange` são os anos com valor na
            convenção — por isso só no Capital e no Preço médio: o Volume soma também os anos
            que a convenção não valora, e o mesmo período diria menos do que ele soma. */}
        {metric !== 'weight' && data.valueLabel && (
          <p className="caption ptn-valuation" style={{ marginBottom: 8 }}>
            {data.valueLabel}
            {window.periodoDaSoma && window.periodoDaSoma(data.sumRange)
              && ` · ${window.periodoDaSoma(data.sumRange)}`}
          </p>
        )}
        {/* O peso não depende da moeda: a lacuna só vale para Capital e Preço médio. */}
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
        {/* Quem o piso de materialidade tirou do ranking de PREÇO (só ele: valor e volume
            são aditivos, e um parceiro minúsculo afunda sozinho — já uma RAZÃO sobe ao
            topo com a base minúscula). Medido em produção: o topo era o Lesoto com 1 kg,
            US$ 11,00 de comércio em toda a história. O piso vem do servidor, porque o
            corte top-N acontece lá; `belowFloor` é o que permite nomeá-los aqui.
            A grandeza sai sempre em kg: por definição do piso tudo aqui está abaixo de
            100 t, e em toneladas os 1.522 kg de Mônaco viravam "2 t" — um arredondamento
            que apaga justamente a informação pela qual ele saiu do ranking. */}
        {/* O autocomércio sai do ranking no SERVIDOR (sql._exclude_self_partner), e some
            em silêncio se ninguém disser. É determinístico — é sempre o próprio
            declarante —, então uma frase fixa é exata e não precisa de dado no contrato. */}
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
