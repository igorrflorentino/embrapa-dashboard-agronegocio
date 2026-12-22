// ViewSeasonality — month × year patterns. Generic via the monthlyData
// contract (real Gold data).

// The contract (serialize_monthly) ships VALUES in MILLIONS of `data.unit`. Every card and
// chart here formats with the shared pt-BR magnitude ladder (bi/mi/mil), which reads a
// number as RAW units — so the values are converted back ONCE, here, before anything reads
// them. Until v1.77.0 they were not: US$ 3,09 mi rendered "US$ 3,09" on the cards, the
// heatmap and the Capital axis alike (the same defect ViewFlows had). Weight stays in the
// contract's `mil t`: its unit label already carries the magnitude.
//
// A `null` cell is a month the chosen convention cannot value ("€ sem correção" before
// 1999): it stays null — a gap in the heatmap, out of the averages server-side — because
// `Number(null) * 1e6` would draw it as a measured zero (v1.78.0).
const _MI = 1e6;
const _toRaw = (v) => {
  const n = v == null ? NaN : Number(v);
  return Number.isFinite(n) ? n * _MI : null;
};

// The years in which the guard of COMEX's single zero rule acted here (data contract §4.3,
// `guardedYears`): a code the Curadoria hid operated in them, among the selected UFs and in the
// flow, in months the annual cells do not say, and some month there has no visible row. The source
// registered those operations and the panel does not sum them, so a month with no operation in the
// other codes is empty and out of the averages, and a year with none is not drawn. A gap is never
// silent: this names them. With a basket the hidden code belongs to the agrupamento of one of its
// products; with none (`summary.basket == null`, no `codes` sent), to any agrupamento.
function AnosComCodigoIndisponivel({ anos, desenhados, comCesta }) {
  if (!Array.isArray(anos) || !anos.length) return null;
  const noMapa = new Set(desenhados || []);
  const fora = anos.filter((y) => !noMapa.has(y));
  const um = anos.length === 1;
  const mes = 'o mês sem operação nos demais códigos fica vazio e fora das médias';
  const foraDoMapa = (lista, sujeito) => `${sujeito} ${lista.length === 1 ? 'fica' : 'ficam'}`
    + ' fora do mapa de calor';
  let efeito = mes;
  if (fora.length === anos.length) efeito = foraDoMapa(fora, um ? 'esse ano' : 'esses anos');
  else if (fora.length) efeito = `${mes}, e ${foraDoMapa(fora, window.faixasAnosBR(fora))}`;
  const codigos = comCesta ? 'códigos do agrupamento de um produto da cesta' : 'códigos';
  return (
    <p className="caption season-codigo-indisponivel">
      <strong>Código oculto em {window.faixasAnosBR(anos)}</strong>:{' '}
      {um ? 'nesse ano' : 'nesses anos'} houve operações com {codigos} que a Curadoria ocultou, e o
      painel não soma essas operações. Um zero as negaria: {efeito}.
    </p>
  );
}

function ViewSeasonality({ summary, conventions, database }) {
  const data  = window.monthlyData(database, summary);

  // Defensive guards: a real /api/monthly empty frame can ship monthlyAvg: []
  // (or fewer than 12 values). Math.max(...[]) is -Infinity and [].indexOf(...) is
  // -1, so monthlyAvg[-1] = undefined and fmt(undefined).toLocaleString throws —
  // sending the whole perspective to the error boundary instead of an honest
  // empty state. Pad to 12 zeros and clamp the indices so the math always survives.
  const avg = (Array.isArray(data.monthlyAvg) && data.monthlyAvg.length === 12
    ? data.monthlyAvg
    : Array.from({ length: 12 }, (_, m) => (data.monthlyAvg && data.monthlyAvg[m]) || 0)
  ).map((v) => _toRaw(v) || 0);
  const matrix = Object.fromEntries(
    Object.entries(data.matrix || {}).map(([y, row]) => [y, (row || []).map(_toRaw)]));
  // Volume (net weight) profile — the second seasonal metric, same 12-month shape.
  const wavg = Array.isArray(data.weightMonthlyAvg) && data.weightMonthlyAvg.length === 12
    ? data.weightMonthlyAvg
    : Array.from({ length: 12 }, (_, m) => (data.weightMonthlyAvg && data.weightMonthlyAvg[m]) || 0);
  const hasWeight = wavg.some(v => v > 0);
  const years = Array.isArray(data.years) ? data.years : [];
  const hasData = avg.some(v => v > 0);
  // The years in which the guard acted (COMEX's single zero rule), named under the heat map's
  // header, and whether the profile is a basket's: the request sends `codes` only then.
  const guardados = data.zeroRule && Array.isArray(data.guardedYears) ? data.guardedYears : [];
  const comCesta = !!(summary && summary.basket != null);

  const peakIdx = Math.max(0, avg.indexOf(Math.max(...avg)));
  const lowIdx  = Math.max(0, avg.indexOf(Math.min(...avg)));
  // `avg[lowIdx] || 1` protected nothing: with a ZERO trough the ratio became "peak ÷ 1",
  // an invented multiple the size of the peak itself. With no positive trough there is no
  // amplitude — ratioPresent returns null and the card shows '—'.
  const amplitude = window.ratioPresent(avg[peakIdx], avg[lowIdx]);
  const fmt = (v) => {
    const n = v == null ? NaN : Number(v);
    if (!Number.isFinite(n)) return 'sem valor nesta convenção';
    const { factor, suffix } = window.autoScaleNum(n);
    const scaled = n / factor;
    return [data.unit, scaled.toLocaleString('pt-BR', { maximumFractionDigits: scaled < 10 ? 2 : scaled < 100 ? 1 : 0 }), suffix]
      .filter(Boolean).join(' ');
  };
  const yearSpan = years.length ? `${years[0]}–${years[years.length - 1]}` : '—';

  if (!hasData) {
    return (
      <>
        <window.NotApplicableNote note={data.notApplicable} />
        {/* A failed fetch also lands here (empty data) — show the honest error instead of
            claiming "sem dados sazonais", which would be a false analytical statement. */}
        <window.LoadErrorNote error={data.loadError} />
        {!data.loadError && (
          <div className="card subtle">
            <window.SectionHeader overline="Mapa de calor · mês × ano" title="Sem dados sazonais para esta seleção" />
            <p className="caption" style={{ padding: '16px 4px' }}>
              Não há série mensal disponível para o banco e os filtros atuais. Ajuste o período ou
              os produtos, ou selecione um banco com granularidade mensal.
            </p>
            {/* A window whose every year a hidden code holds has no month to draw: say why. Here
                no year is drawn, so each one the guard holds is out of the heat map. */}
            <AnosComCodigoIndisponivel anos={guardados} desenhados={[]} comCesta={comCesta} />
          </div>
        )}
      </>
    );
  }

  return (
    <>
      {/* A filter the read cannot apply comes back in `notApplicable`, said above the charts.
          The origin UF is not one of them: the seasonality mart keeps the origin in its grain,
          and the BFF reads it by the selected UFs. */}
      <window.NotApplicableNote note={data.notApplicable} />

      <div className="kpi-row">
        <window.KpiCardSpark label="Mês de pico" value={window.MONTH_LABELS[peakIdx]} sub={fmt(avg[peakIdx]) + ' (média)'} />
        <window.KpiCardSpark label="Mês de vale" value={window.MONTH_LABELS[lowIdx]} sub={fmt(avg[lowIdx]) + ' (média)'} />
        <window.KpiCardSpark label="Amplitude sazonal" value={amplitude == null ? '—' : '×' + window.numBR(amplitude, 2)} sub="pico ÷ vale" />
        <window.KpiCardSpark label="Cobertura" value={years.length + ' anos'} sub={yearSpan} />
      </div>

      <div className="card">
        {/* The convention the number REALLY carries, dictated by the server — even
            when the monthly base does not yet have the chosen correction and the server serves the
            nominal: the label says so, instead of the screen claiming a correction that did not happen. */}
        <window.SectionHeader
          overline="Mapa de calor · mês × ano"
          title="Padrão sazonal ao longo dos anos"
          action={<span className="caption season-valuation">{data.valueLabel || data.unit}</span>}
        />
        <window.ValueGapNote gap={data.valueGap} unit={data.unit} alvo="médias" />
        {/* COMEX's single zero rule (data contract §4.3): the months the source has not published
            are empty, and a month with no operation is 0 and enters the averages below — except
            in the years the guard holds, which the note after it names. */}
        {data.zeroRule && (
          <p className="caption">
            Os meses que a fonte ainda não publicou ficam vazios; um mês sem operação registrada é
            zero e entra na média{guardados.length ? ', exceto nos anos com código oculto' : ''}.
          </p>
        )}
        <AnosComCodigoIndisponivel anos={guardados} desenhados={years} comCesta={comCesta} />
        <window.MonthYearHeatmap matrix={matrix} years={years} unit={data.unit} formatValue={fmt} />
      </div>

      <div className="card">
        <window.SectionHeader
          overline="Perfil sazonal médio"
          title="Média de cada mês no período"
          action={<span className="caption">{hasWeight ? `Volume (${data.weightUnit || 'mil t'}) · Capital (${data.unit})` : data.unit}</span>}
        />
        {hasWeight ? (
          <>
            {/* Dual metric: Volume (peso) on the left axis, Capital on the right — the
                two move together but on very different scales. */}
            <window.DualAxisLineChart
              height={300}
              showLegend={false}
              series={[
                { label: 'Volume', color: 'var(--viz-3)', unit: data.weightUnit || 'mil t',
                  data: wavg.map((v, m) => ({ y: window.MONTH_LABELS[m], v })) },
                { label: 'Capital', color: 'var(--viz-2)', unit: data.unit || 'US$',
                  data: avg.map((v, m) => ({ y: window.MONTH_LABELS[m], v })) },
              ]}
            />
            <div className="pc-legend">
              <span className="pc-legend-item"><span className="pc-legend-dot" style={{ background: 'var(--viz-3)' }}></span>Volume ({data.weightUnit || 'mil t'})</span>
              <span className="pc-legend-item"><span className="pc-legend-dot" style={{ background: 'var(--viz-2)' }}></span>Capital ({data.unit})</span>
            </div>
          </>
        ) : (
          <window.BarChart
            data={avg.map((v, m) => ({ name: window.MONTH_LABELS[m], value: v }))}
            valueKey="value" color="var(--viz-3)" height={300} />
        )}
      </div>
    </>
  );
}

window.ViewSeasonality = ViewSeasonality;
