// ViewFlows — territorial flows (origin → destination). Generic across
// MDIC / SEFAZ / UN Comtrade via the flowData contract (real Gold data).

function ViewFlows({ summary, conventions, database }) {
  const banco = window.bancoById(database);
  const data  = window.flowData(database, summary);
  // The total comes from the server, summed over ALL the routes before the cut that keeps the diagram
  // legible (v1.105.0). Until then this card summed the drawn nodes — the 40 largest routes,
  // presented as the total. With no known total (loading), '—', never "US$ 0". And a total
  // over several years says WHICH years it sums (`sumRange`, the years with a value in the convention).
  const desenhadas = data.links.length;
  const rotas = Number.isFinite(data.routeCount) ? data.routeCount : desenhadas;
  const subTotal = [
    window.periodoDaSoma ? window.periodoDaSoma(data.sumRange) : null,
    rotas > desenhadas
      ? `${desenhadas} de ${rotas} rotas no diagrama`
      : `${desenhadas} ${desenhadas === 1 ? 'rota mapeada' : 'rotas mapeadas'}`,
  ].filter(Boolean).join(' · ');
  // Largest origin and largest destination also come from the server, over all the routes. The diagram's
  // nodes sum only the drawn routes: measured on 17/11/2026, Mato Grosso showed up with
  // US$ 292,7 bi (40 routes) against US$ 373,9 bi of all of them (−21,7%). Without the field, '—'.
  const topOrigin = data.topOrigin || null;
  const topDest   = data.topDest || null;

  // Magnitude + pt-BR suffix come from the shared autoScaleNum helper (the same
  // one the migrated charts/views use) keyed off the REAL value. The contract
  // (serialize_flow) ships link/node values in MILLIONS of `data.unit`, so the value is
  // converted back before scaling. The earlier fix (M9) scaled the millions figure
  // itself: US$ 77,6 mi (Acre → Peru) rendered "US$ 77,6", and its fixtures were raw
  // US$, which is why it passed. The unit prefix is the contract's display unit; the
  // suffix (bi/mi/mil) stays pt-BR.
  const fmt = (v) => {
    // A route with no value is '—', not "US$ 0" (`Number(v) || 0` made it a measurement).
    const mi = v == null ? NaN : Number(v);
    if (!Number.isFinite(mi)) return '—';
    const n = mi * 1e6; // contract unit: mi → raw
    const { factor, suffix } = window.autoScaleNum(n);
    const scaled = n / factor;
    const txt = scaled.toLocaleString('pt-BR', {
      maximumFractionDigits: scaled < 10 ? 2 : scaled < 100 ? 1 : 0,
    });
    return [data.unit, txt, suffix].filter(Boolean).join(' ');
  };

  return (
    <>
      {/* Honest note when a filter the flow grain cannot honour is active (e.g. the
          origin-UF filter on a country-origin banco like Comtrade). The data layer
          already withholds the param; this surfaces WHY the charts are unchanged. */}
      <window.NotApplicableNote note={data.notApplicable} />
      <window.LoadErrorNote error={data.loadError} />

      <div className="kpi-row">
        <window.KpiCardSpark label="Fluxo total" value={fmt(data.total)} sub={subTotal} />
        <window.KpiCardSpark label={`Maior origem · ${data.originLabel}`} value={topOrigin?.label || '—'} sub={fmt(topOrigin?.value)} />
        <window.KpiCardSpark label={`Maior destino · ${data.destLabel}`} value={topDest?.label || '—'} sub={fmt(topDest?.value)} />
        <window.KpiCardSpark label="Abrangência geográfica" value={banco?.scope || '—'} sub={banco?.domain || ''} />
      </div>

      <div className="card">
        {/* The convention the number REALLY carries, dictated by the server. Until v1.77.0
            this corner said only "US$" and the sum was nominal under any choice of the
            conventions strip. */}
        <window.SectionHeader
          overline={`Diagrama de fluxo · ${data.originLabel} → ${data.destLabel}`}
          title="Para onde a produção vai"
          action={<span className="caption flow-valuation">{data.valueLabel || data.unit}</span>}
        />
        <window.ValueGapNote gap={data.valueGap} unit={data.unit} />
        <window.SankeyChart nodes={data.nodes} links={data.links} unit={data.unit} formatValue={fmt} height={380} />
      </div>

      <div className="card">
        <window.SectionHeader
          overline="Rotas principais"
          title={`Maiores fluxos ${data.originLabel} → ${data.destLabel}`}
        />
        <div className="flow-routes">
          {data.links.slice().sort((a, b) => b.value - a.value).slice(0, 8).map((l, i) => {
            const o = data.nodes.find(n => n.id === l.source);
            const d = data.nodes.find(n => n.id === l.target);
            const max = Math.max(...data.links.map(x => x.value));
            return (
              <div key={i} className="flow-route">
                <span className="flow-route-od">{o?.label} <span className="flow-arrow">→</span> {d?.label}</span>
                <div className="flow-route-bar"><div style={{ width: (l.value / max * 100) + '%' }}></div></div>
                <span className="flow-route-val tnum">{fmt(l.value)}</span>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

window.ViewFlows = ViewFlows;
