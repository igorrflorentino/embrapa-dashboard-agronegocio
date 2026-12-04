// ViewCrossSource — the "Cruzamento entre fontes" perspective.
// Compares 2–4 annual series drawn from DIFFERENT bancos on a shared time
// axis. All data flows through window.crossSeries (src/data/producers.js); this
// component only orchestrates selection, the visualization toggle and the
// derived analytics. Controlled via { value, onChange } so the selection
// travels in the shared URL / citation (see src/main.jsx + AppShell).

// Default landing selection — the flagship cross-source question:
// IBGE annual production value × MDIC annual export value. The PEVS side is the
// native-extraction half only (SIDRA 289); until v1.106.0 it silently summed the
// planted half too, 7.3× the extraction value in 2024. Silviculture is `silv_value`.
window.DEFAULT_CROSS_STATE = {
  series: [
    { b: 'ibge_pevs', m: 'prod_value' },
    { b: 'mdic_comex', m: 'exp_value' },
  ],
  mode: 'base100',   // one of window.CROSS_MODES
  y0: null,          // null → use the common comparable window
  y1: null,
};

// The three ways to draw the selection. The deep-link decoder (urlState.js) clamps `?xm=` to
// these ids: an unknown mode matched none of the three charts, and the card drew nothing
// (v1.108.36).
window.CROSS_MODES = [
  { id: 'base100', label: 'Base 100' },
  { id: 'dual', label: 'Eixo duplo' },
  { id: 'panels', label: 'Painéis' },
];

// How many series the Cruzamento compares at once: the picker's cap, which the decoder also
// applies to a link.
window.CROSS_SERIES_MAX = 4;

// Why the Cruzamento cannot draw a (banco, métrica) pair, or null when it can. A pair that comes
// from OUTSIDE the picker, in a link's `?xs=`, is checked here by strict membership. Not through
// bancoById or metricById: both resolve an unknown banco id to IBGE PEVS, and that is how
// `comex:exp_value` (the catalog's token for MDIC COMEX, whose banco id is `mdic_comex`) became a
// nameless series credited to IBGE PEVS, with no point in any year, that took away the base 100
// of the series beside it (v1.108.36).
//   'banco'      no banco the picker offers has this id
//   'metrica'    the banco offers no series with this id
//   'sem-dados'  the banco has no data yet, and the picker disables its chips. Known only once
//                its maturity loads (/api/source-meta): while it loads the pair is not refused,
//                so nothing is dropped on a guess (crossViewApplies, views.js, reads it alike).
window.crossRefProblem = (b, m) => {
  const banco = (window.visibleBancos ? window.visibleBancos() : []).find((x) => x.id === b);
  if (!banco) return 'banco';
  if (!(banco.metrics || []).some((x) => x.id === m)) return 'metrica';
  const mat = window.maturityMeta ? window.maturityMeta(banco) : null;
  if (mat && mat.id !== 'loading' && !mat.hasData) return 'sem-dados';
  return null;
};

const CS_COLORS = ['var(--viz-1)', 'var(--viz-3)', 'var(--viz-9)', 'var(--viz-10)'];
const CS_MAX = window.CROSS_SERIES_MAX;

function ViewCrossSource({ value, onChange }) {
  const cs = value || window.DEFAULT_CROSS_STATE;
  const set = (patch) => onChange && onChange({ ...cs, ...patch });

  // Per-UF scoping (ephemeral, local — the cross views have no global filter bar).
  // '' = Brasil (national). Only the UF-capable series (IBGE PEVS, MDIC COMEX)
  // honour it; a COMTRADE series stays national (noted near the chart).
  const [uf, setUf] = React.useState('');
  const ufStates = uf ? [uf] : undefined;

  // Only the pairs the view can draw (crossRefProblem). The decoder already drops a pair it can
  // judge from the link alone; this is the second guard, and the only one for a banco whose lack
  // of data is known after its maturity loads. A pair that falls here is named in the note of
  // the picker and leaves the selection (the effect below), so the hero, the citation and the
  // link stop naming a series nobody sees. With nothing left to draw, the default comparison
  // opens, and the note says so.
  const refKey = (r) => r.b + ':' + r.m;
  const avaliadas = (cs.series || []).map((r) => ({ r, motivo: window.crossRefProblem(r.b, r.m) }));
  const validas = avaliadas.filter((x) => !x.motivo).map((x) => x.r);
  const fora = avaliadas.filter((x) => x.motivo)
    .map(({ r, motivo }) => ({ ref: refKey(r), b: r.b, m: r.m, motivo }));
  const refs = validas.length || !fora.length
    ? validas
    : window.DEFAULT_CROSS_STATE.series.filter((r) => !window.crossRefProblem(r.b, r.m));
  const abriuPadrao = !!cs.fallback || (!validas.length && fora.length > 0);
  const ignoradas = [...(cs.ignored || []), ...fora];
  // No deps on purpose: it runs after every render and acts only while something is left to
  // move. The update it sends leaves nothing to move, so it cannot loop.
  React.useEffect(() => {
    if (!fora.length || !onChange) return;
    onChange({ ...cs, series: refs, ignored: ignoradas, fallback: abriuPadrao });
  });
  const selectedKeys = refs.map(refKey);

  // Common comparable window: the intersection of the bancos' SERVED coverage
  // (/api/source-meta), plus their union. Until v1.108.39 it came from a literal year pair per
  // metric, which froze where it was typed (the landing pair closed at 2024 with 2025 complete).
  // Unknown while that read is on its way (`pending`): the screen waits, never guesses.
  const common = window.crossCommonWindow(refs.map(r => ({ banco: r.b, metric: r.m })));
  const janela = common.y0 != null && common.y1 != null;
  const semJanela = common.pending ? '…' : '—';
  const clamp = (y) => Math.min(common.y1, Math.max(common.y0, y));
  const effY0 = janela ? clamp(cs.y0 || common.y0) : null;
  const effY1 = janela ? clamp(cs.y1 || common.y1) : null;
  const yearOpts = [];
  if (janela) for (let y = common.y0; y <= common.y1; y++) yearOpts.push(y);

  // A partial latest year stays in the window — the numbers keep the period chosen — and is
  // MARKED, with the Visão geral's rule (window.anoParcial): COMEX publishes month by month,
  // so a window reaching its current year sets some months against full years.
  const bancosSel = [...new Set(refs.map(r => r.b))];
  const parciais = (y) => (y == null || !window.anoParcial ? [] : bancosSel
    .map(b => ({ banco: b, p: window.anoParcial(b, y) }))
    .filter(x => x.p));
  const rotuloAno = (y) => (y == null ? semJanela : parciais(y).length ? `${y} (parcial)` : `${y}`);
  const parciaisFim = parciais(effY1);

  // Resolve each selected ref to an aligned series within the window. No window, no read.
  const seriesResults = (janela ? refs : [])
    .map((r, i) => {
      const s = window.crossSeries(r.b, r.m, { y0: effY0, y1: effY1, states: ufStates });
      if (!s) return null;
      return { ...s, color: CS_COLORS[i % CS_COLORS.length], bancoShort: s.bancoMeta.short };
    })
    .filter(Boolean);

  // "10 meses no MDIC COMEX": the partial year's months, per banco, for the note.
  const mesesParciais = parciaisFim.map(({ banco, p }) => {
    const short = seriesResults.find(s => s.banco === banco)?.bancoShort
      || (window.bancoById && window.bancoById(banco)?.short) || banco;
    return p.meses ? `${p.meses} ${p.meses === 1 ? 'mês' : 'meses'} no ${short}` : `parte dos meses no ${short}`;
  });

  // '' is a series with no unit yet (on its way, or answered with nothing), not a unit: counted,
  // it disabled the Eixo duplo for a third "unit" while one series loaded.
  const units = [...new Set(seriesResults.map(s => s.unit).filter(Boolean))];
  const families = [...new Set(seriesResults.map(s => s.family))];
  // Any selected series whose /api/cross/series fetch FAILED (settled error) → surface it
  // instead of plotting an empty line as legitimate "sem sobreposição".
  const anyLoadError = seriesResults.some((s) => s.loadError);
  // A series still on its way has no points and no unit yet, and nothing is read off it until
  // it lands (v1.108.39). Read as data, its shell wrote "Não há ano em que todas as séries
  // tenham medida", and two of them matched units ('' === '') into a ratio "em [vazio]".
  const lendoSeries = seriesResults.some((s) => s.loading);

  // ── Toggle a (banco, metric) ref in/out of the selection ──────────────
  const toggleRef = (b, m) => {
    const k = b + ':' + m;
    const exists = selectedKeys.includes(k);
    let next;
    if (exists) {
      if (refs.length <= 1) return;       // keep at least one series
      next = refs.filter(r => refKey(r) !== k);
    } else {
      if (refs.length >= CS_MAX) return;  // cap at 4
      next = [...refs, { b, m }];
    }
    // New selection ⇒ let the window recompute from the new overlap. The researcher's own
    // selection replaces the link's, so the note on what the link asked for goes with it.
    set({ series: next, y0: null, y1: null, ignored: null, fallback: false });
  };

  // ── Price coverage (v1.108.36) ────────────────────────────────────────
  // The export price divides the value and the weight of the SAME shipments (v1.108.13), and
  // each of its points carries `pricedShare`, the share of the year's export value behind it.
  // Below window.PRICED_SHARE_MIN the screen names the year, as the Perfil do produto and the
  // Preço: porteira vs. FOB do. Only `mdic_comex:exp_price` carries the share, and a selection
  // holds each pair once, so at most one series is named. A share with no price is moot: the
  // year has no price to qualify. None falls below it today: measured 2026-12-04, the 781
  // points of Brasil and the 27 UFs stand on 100% of the value.
  const apoioBaixo = (p) => !!p && p.v != null && window.pricedShareLow(p.pricedShare);

  // ── Per-series metrics (variação acumulada, CAGR) ─────────────────────
  const items = seriesResults.map(s => {
    const pts = s.points;
    // `?? null`, não `|| 0`: um extremo AUSENTE virava 0, e o último ponto zerado publicava
    // "−100%" de variação e de CAGR, uma queda que ninguém mediu. Ausente, accumPct e
    // cagrPct recusam, e fmtV já escreve '—'.
    // One span for both columns: a series with one year in the window has none, and both
    // refuse instead of reading "+0%" (v1.108.25).
    const p0 = pts[0], pT = pts[pts.length - 1];
    const v0 = p0?.v ?? null, vT = pT?.v ?? null;
    const anos = window.spanYears(pts);
    return {
      ...s, v0, vT, cagr: window.cagrPct(v0, vT, anos), accum: window.accumPct(v0, vT, anos),
      // The table's first and last year are points of the series too: a price there that
      // stands on part of the value says so beside the number.
      apoio0: apoioBaixo(p0) ? p0.pricedShare : null,
      apoioT: apoioBaixo(pT) ? pT.pricedShare : null,
      precoParcial: pts.filter(apoioBaixo),
    };
  });

  // ── Pairwise correlation on YoY growth, aligned BY YEAR (point.y), not array
  //    index — a series with an internal year gap would otherwise correlate
  //    misaligned years (shared helpers · seriesUtils.js). ─
  // Também ANULÁVEL desde a v1.62.0 (sem dois pares comparáveis não há correlação). Ela
  // corrigiu a célula da matriz lá embaixo, neste mesmo arquivo, e deixou o card do topo
  // com `.toFixed` — que derrubava a perspectiva com a janela em dois anos. Corrigir um
  // consumidor e não varrer o arquivo atrás dos outros foi o defeito, não o null.
  const corr = items.map(a => items.map(b => window.pearsonByYear(a.points, b.points)));
  const corrColor = window.corrColor;

  // ── Ratio panel: only when exactly 2 series share an identical unit ───
  // A unit the series ANSWERED: two shells on their way both carry '' (v1.108.39).
  const ratioEligible = items.length === 2 && !lendoSeries && !!items[0].unit
    && items[0].unit === items[1].unit;
  // Pair the two series BY YEAR (not array index): align on the years both cover,
  // so an internal gap in either series cannot shift the ratio onto wrong years.
  const ratioSeries = ratioEligible
    ? (() => {
        const num = new Map(items[1].points.map(d => [d.y, d.v]));
        return items[0].points
          .filter(d => num.has(d.y))
          // `(num || 0) / (d.v || 1)` era pior que achatar: com denominador ausente
          // dividia por UM e fabricava um PICO do tamanho do numerador ×100 — um sinal
          // inventado, com cara de descoberta. ratioPresent recusa e vira lacuna.
          .map(d => ({ y: d.y, v: window.scalePresent(window.ratioPresent(num.get(d.y), d.v), 100) }));
      })()
    : null;
  // A média da razão ignora os anos sem razão definida (null): somá-los como 0 puxaria
  // a média para baixo com anos que ninguém mediu.
  // ANULÁVEL, e os dois lugares que o exibem têm de saber disso: `meanPresent` devolve
  // null quando nenhum ponto da razão existe, e `ratioMean.toFixed(1)` derrubava a
  // perspectiva inteira. Ambos passam por pctBR/numBR, que já renderizam '—'.
  const ratioMean = ratioSeries ? window.meanPresent(ratioSeries.map(d => d.v)) : null;

  // ── Chart series in the shape each chart expects ──────────────────────
  // Ano-base COMUM às séries exibidas (ver seriesUtils.commonBaseYear): indexar cada
  // uma pelo seu próprio primeiro ponto achatava tudo em zero quando esse ponto faltava.
  const csBaseYear = window.commonBaseYear(items.map(it => it.points));
  const base100 = items.map(it => ({
    name: `${it.label} · ${it.bancoShort}`,
    color: it.color,
    data: window.indexTo100(it.points, csBaseYear),
  }));
  const axisSeries = items.map(it => ({
    label: it.label, color: it.color, unit: it.unit, bancoShort: it.bancoShort, data: it.points,
  }));

  const MODES = window.CROSS_MODES;
  // A mode outside the three drew no chart at all; the decoder clamps a link's, and this holds
  // any other way in.
  const mode = MODES.some((o) => o.id === cs.mode) ? cs.mode : 'base100';
  const dualTooManyUnits = mode === 'dual' && units.length > 2;

  const fmtV = (v, unit) => (v == null ? '—' : v.toLocaleString('pt-BR', { maximumFractionDigits: v < 10 ? 2 : v < 1000 ? 1 : 0 }) + ' ' + unit);
  // Under a price in the table, the share of the value behind it when it is too little to go
  // unsaid (the "apoiado em X% do valor" of the other price screens). Null otherwise.
  const apoioDoPreco = (parcela) => (parcela == null ? null : (
    <div className="caption">apoiado em {window.fmtPctSig(parcela)} do valor</div>
  ));

  // One ignored pair of a link, as the note lists it: the series by its name when the registry
  // knows it, else the pair exactly as the link wrote it, and the reason.
  const bancoDoPar = (id) => (window.visibleBancos ? window.visibleBancos() : []).find((b) => b.id === id);
  const MOTIVOS = {
    banco: () => 'nenhum banco com esse nome',
    metrica: (x) => `o ${bancoDoPar(x.b)?.short || x.b} não oferece essa série`,
    'sem-dados': () => 'banco ainda sem dados',
    repetida: () => 'repetida',
    limite: () => `além do limite de ${CS_MAX} séries`,
  };
  const descreveIgnorada = (x) => {
    const banco = bancoDoPar(x.b);
    const metrica = banco && (banco.metrics || []).find((mm) => mm.id === x.m);
    const nome = metrica ? `${metrica.label} · ${banco.short}` : x.ref;
    return `${nome} (${MOTIVOS[x.motivo] ? MOTIVOS[x.motivo](x) : x.motivo})`;
  };

  return (
    <>
      <window.LoadErrorNote error={anyLoadError} />
      {/* KPI strip */}
      <div className="kpi-row">
        <window.KpiCardSpark label="Séries comparadas" value={`${refs.length} / ${CS_MAX}`}
          sub={`de ${bancosSel.length} ${bancosSel.length === 1 ? 'banco' : 'bancos'}`} />
        <window.KpiCardSpark label="Janela comparável" value={janela ? `${effY0}–${effY1}` : semJanela}
          sub={janela
            ? `fontes cobrem ${common.union[0]}–${common.union[1]}${parciaisFim.length ? ` · ${effY1} (parcial)` : ''}`
            : common.pending ? 'lendo os anos de cada fonte' : 'anos das fontes indisponíveis'} />
        <window.KpiCardSpark label="Famílias de unidade" value={janela ? families.length : semJanela}
          sub={families.map(f => window.METRIC_FAMILIES[f]?.label || f).join(' · ')} />
        <window.KpiCardSpark label={ratioEligible ? 'Razão média (par)' : 'Correlação (par principal)'}
          value={ratioEligible
            ? window.pctBR(ratioMean, 1)
            : (items.length >= 2 ? (lendoSeries ? '…' : window.numBR(corr[0][1], 2)) : '—')}
          sub={ratioEligible ? `${items[1].label} ÷ ${items[0].label}` : 'variação interanual'} />
      </div>

      {/* Series picker */}
      <div className="card">
        <window.SectionHeader
          overline="Montagem do cruzamento"
          title="Selecione as séries a comparar"
          action={<span className="caption">{refs.length} de {CS_MAX} · mín. 1</span>}
        />
        {/* What a link asked for and the Cruzamento cannot draw, by name and reason
            (v1.108.36). Until then such a pair was drawn as a series with no point in any
            year, and took the base 100 of the others with it. */}
        <window.CollapsingNameList
          titulo="Séries do link que ficaram de fora"
          itens={ignoradas.map(descreveIgnorada)}
          substantivo="séries"
          marginTop={0}
          regra={
            <>
              O cruzamento só desenha as séries que o seletor abaixo permite escolher, no máximo{' '}
              {CS_MAX} de cada vez e sem repetição.
              {abriuPadrao ? ' Nenhuma série do link pôde ser desenhada, e o painel abriu a comparação padrão.' : ''}
            </>
          } />
        <div className="xs-picker">
          {/* Only bancos that can actually contribute a comparable series: a banco with
              NO metrics (e.g. PAM — not cross-wired) is hidden entirely; a banco with
              metrics but no data yet (e.g. SEFAZ, planejado) keeps its card but its chips
              are disabled — the user only picks what they can really compare. */}
          {(window.visibleBancos ? window.visibleBancos() : (window.BANCOS || []))
            .filter(b => (b.metrics || []).length)
            .map(b => {
            const bancoHasData = window.maturityMeta ? window.maturityMeta(b).hasData : b.status === 'live';
            return (
            <div key={b.id} className="xs-bank">
              <div className="xs-bank-head">
                <window.Icon name="database" size={14} />
                <span className="xs-bank-short">{b.short}</span>
                {!bancoHasData && <span className="xs-bank-tag">{window.bancoAvailability(b)}</span>}
              </div>
              <div className="xs-bank-metrics">
                {(b.metrics || []).map(m => {
                  const k = b.id + ':' + m.id;
                  const on = selectedKeys.includes(k);
                  const idx = selectedKeys.indexOf(k);
                  const atCap = !on && refs.length >= CS_MAX;
                  const blocked = !bancoHasData;        // no data yet → not pickable
                  const dis = atCap || blocked;
                  // The month a corrected series is at, from the response the unit below
                  // already reads (v1.105.0). Only a corrected series carries one.
                  const serie = blocked ? null : window.crossSeries(b.id, m.id, {});
                  const pb = serie && serie.priceBase;
                  const descricao = pb && window.precosDe ? `${m.agg}, ${window.precosDe(pb)}` : m.agg;
                  return (
                    <button key={k}
                      className={'xs-chip' + (on ? ' on' : '') + (dis ? ' disabled' : '')}
                      disabled={blocked}
                      onClick={() => !dis && toggleRef(b.id, m.id)}
                      style={on ? { background: CS_COLORS[idx % CS_COLORS.length], borderColor: CS_COLORS[idx % CS_COLORS.length], color: '#fff' } : null}
                      title={blocked
                        ? `${b.short} ainda não tem dados — disponível quando o banco for liberado.`
                        : `${descricao} · ${window.METRIC_FAMILIES[m.family]?.label || m.family}`}>
                      <span className="xs-chip-label">{m.label}</span>
                      <span className="xs-chip-unit tnum">{blocked ? m.unit : (serie?.unit || m.unit)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            );
          })}
        </div>
      </div>

      {/* Overlay chart + controls */}
      <div className="card">
        <window.SectionHeader
          overline="Sobreposição no tempo"
          title="Evolução histórica comparada"
          action={
            <div className="xs-controls">
              <window.UfScopePicker value={uf} onChange={setUf} />
              {janela && (
              <div className="xs-years">
                <select className="xs-select" value={effY0} aria-label="Ano inicial"
                  onChange={(e) => set({ y0: Math.min(Number(e.target.value), effY1) })}>
                  {yearOpts.filter(y => y <= effY1).map(y => <option key={y} value={y}>{rotuloAno(y)}</option>)}
                </select>
                <span className="xs-years-sep">→</span>
                <select className="xs-select" value={effY1} aria-label="Ano final"
                  onChange={(e) => set({ y1: Math.max(Number(e.target.value), effY0) })}>
                  {yearOpts.filter(y => y >= effY0).map(y => <option key={y} value={y}>{rotuloAno(y)}</option>)}
                </select>
              </div>
              )}
              <div className="seg xs-seg">
                {MODES.map(o => {
                  // 'Eixo duplo' can only render with ≤2 distinct unit families; disable it
                  // (with a reason) when the selection spans more, instead of offering a mode
                  // that would draw nothing.
                  const incompatible = o.id === 'dual' && units.length > 2;
                  return (
                    <button key={o.id}
                      className={'seg-opt ' + (mode === o.id ? 'on' : '') + (incompatible ? ' disabled' : '')}
                      disabled={incompatible}
                      title={incompatible ? 'Eixo duplo exige no máximo 2 famílias de unidade entre as séries selecionadas.' : undefined}
                      onClick={() => !incompatible && set({ mode: o.id })}>{o.label}</button>
                  );
                })}
              </div>
            </div>
          }
        />

        {!janela ? (
          <p className="caption" style={{ padding: '24px 4px', textAlign: 'center' }}>
            {common.pending
              ? <>Lendo os anos cobertos por cada fonte…</>
              : <>Não foi possível ler os anos cobertos pelas fontes selecionadas, e sem eles não há
                  janela comum para comparar. Recarregue a página para tentar de novo.</>}
          </p>
        ) : (
        <>
        {/* The series on their way: the screen says it is reading, as it does for the years
            above, and draws nothing until they land (v1.108.39). */}
        {lendoSeries ? (
          <p className="caption" style={{ padding: '24px 4px', textAlign: 'center' }}>Lendo as séries…</p>
        ) : (
        <div className="xs-mode-note">
          {mode === 'base100' && (csBaseYear
            ? <>Cada série reindexada a <strong>100 em {csBaseYear}</strong> — compara trajetórias independentemente da unidade ({units.join(' · ')}).</>
            : <>Não há ano em que <strong>todas</strong> as séries tenham medida, então não existe base 100 comparável entre elas.</>)}
          {mode === 'dual' && !dualTooManyUnits && <>Cada unidade no seu próprio eixo: <strong>{units[0]}</strong> à esquerda{units[1] ? <> · <strong>{units[1]}</strong> à direita</> : ''}. Escalas independentes — compare formato, não nível.</>}
          {mode === 'dual' && dualTooManyUnits && <>Eixo duplo comporta 2 unidades; a seleção tem {units.length} ({units.join(' · ')}). Use <strong>Base 100</strong> ou <strong>Painéis</strong> para ver todas com fidelidade.</>}
          {mode === 'panels' && <>Um painel por série, alinhados no eixo de tempo — leitura fiel das unidades nativas, sem forçar escala comum.</>}
        </div>
        )}

        {uf && refs.some(r => r.b === 'un_comtrade') && (
          <div className="xs-mode-note">
            <strong>Nota:</strong> séries do <strong>UN Comtrade</strong> são por país de origem — o
            recorte por UF não se aplica a elas, que permanecem nacionais ({uf} afeta só IBGE/MDIC).
          </div>
        )}

        {!lendoSeries && mode === 'base100' && <window.MultiLineChart series={base100} label={`índice (${csBaseYear ?? '—'}=100)`} valueKey="v" height={320} trend showLegend={false} />}
        {!lendoSeries && mode === 'dual' && <window.DualAxisLineChart series={axisSeries} height={320} showLegend={false} />}
        {!lendoSeries && mode === 'panels' && <window.StackedPanels series={axisSeries} />}

        <div className="xs-legend">
          {items.map(it => (
            <span key={it.key} className="xs-legend-item">
              <span className="xs-legend-dot" style={{ background: it.color }}></span>
              <strong>{it.label}</strong>
              <span className="xs-legend-src">
                {it.bancoShort} · {it.loading ? '…' : it.unit}
                {/* The month a corrected series is at (v1.105.0): "R$ bi" alone does not say
                    whose reais. Only PEVS's production value is corrected here. */}
                {it.priceBase && window.precosDe ? ` · ${window.precosDe(it.priceBase)}` : ''}
              </span>
            </span>
          ))}
        </div>
        {/* The partial last year, named with its months (v1.108.39), as the Visão geral does. */}
        {mesesParciais.length > 0 && (
          <p className="caption" style={{ padding: '8px 4px 0' }}>
            <strong>{effY1} (parcial):</strong> o ano cobre apenas {mesesParciais.join(' e ')}.
            Os valores de {effY1}, a variação acumulada e o CAGR refletem esse ano parcial, conforme o
            período selecionado — a comparação com os anos completos não é direta.
          </p>
        )}
        {/* The price stands on the shipments with both measures; a year where they hold too
            little of the value says so, by name, with the wording of the other price screens. */}
        {items.filter((it) => it.precoParcial.length).map((it) => (
          <window.CollapsingNameList
            key={it.key}
            titulo="Preço apoiado em parte do valor"
            itens={it.precoParcial.map((p) => `${p.y} (${window.fmtPctSig(p.pricedShare)})`)}
            substantivo="anos"
            regra={
              <>
                Nesses anos, parte do valor exportado está em embarques sem peso líquido. Um
                preço só pode ser calculado onde valor e quantidade existem juntos, e a
                porcentagem é quanto do valor do ano sustenta o preço exibido.
              </>
            } />
        ))}
        </>
        )}
      </div>

      {/* Comparative metrics */}
      {janela && (
      <div className="card">
        <window.SectionHeader
          overline={`Métricas comparativas · ${rotuloAno(effY0)}–${rotuloAno(effY1)}`}
          title="Crescimento de cada série na janela"
        />
        <div className="pc-table-wrap">
          <table className="pc-table">
            <thead>
              <tr>
                <th>Série</th>
                <th>Fonte</th>
                <th className="num">{rotuloAno(effY0)}</th>
                <th className="num">{rotuloAno(effY1)}</th>
                <th className="num">Variação acumulada</th>
                <th className="num">CAGR (a.a.)</th>
              </tr>
            </thead>
            <tbody>
              {items.map(it => (
                <tr key={it.key}>
                  <td><span className="pc-row-dot" style={{ background: it.color }}></span>{it.label}</td>
                  <td>{it.bancoShort}</td>
                  {/* A series on its way has no value yet, and '—' would say it has none. */}
                  <td className="num tnum">{it.loading ? '…' : <>{fmtV(it.v0, it.unit)}{apoioDoPreco(it.apoio0)}</>}</td>
                  <td className="num tnum">{it.loading ? '…' : <>{fmtV(it.vT, it.unit)}{apoioDoPreco(it.apoioT)}</>}</td>
                  <td className="num tnum" style={{ color: window.deltaColor(it.accum) }}>{it.loading ? '…' : window.fmtSigned(it.accum, 0)}</td>
                  <td className="num tnum" style={{ color: window.deltaColor(it.cagr) }}>{it.loading ? '…' : window.fmtSigned(it.cagr, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* A window of one year (both selectors on it) has no span: the growth columns refuse,
            and the table says why (v1.108.25). */}
        {effY0 === effY1 && (
          <p className="caption" style={{ margin: '8px 2px 0' }}>
            <strong>{effY1}</strong> é o único ano da janela: a variação acumulada e o CAGR medem a
            mudança entre dois anos, e não há um segundo ano para comparar.
          </p>
        )}
      </div>
      )}

      {/* Ratio / coefficient panel — same unit, exactly 2 series */}
      {ratioEligible && (
        <div className="card">
          <window.SectionHeader
            overline="Razão entre séries"
            title={`${items[1].label} como % de ${items[0].label}`}
            action={<span className="caption">média {window.pctBR(ratioMean, 1)}</span>}
          />
          <window.MultiLineChart
            series={[{ name: 'razão (%)', color: 'var(--embrapa-blue)', data: ratioSeries }]}
            label="%" valueKey="v" height={240} />
          <p className="caption xs-ratio-note">
            Ambas as séries estão em <strong>{items[0].unit}</strong>, então a razão é direta.
            Quando uma fonte é produção e a outra exportação, esta curva é o
            <strong> coeficiente de exportação</strong> — quanto do produzido seguiu para fora.
          </p>
        </div>
      )}

      {/* Correlation matrix — 2+ series */}
      {items.length >= 2 && (
        <div className="card">
          <window.SectionHeader
            overline="Correlação cruzada · variação interanual"
            title="Quão sincronizadas são as fontes"
            action={<span className="caption">Pearson · −1 a +1</span>}
          />
          <div className="pc-corr-wrap">
            <table className="pc-corr">
              <thead>
                <tr>
                  <th></th>
                  {items.map(it => (
                    <th key={it.key} title={`${it.label} · ${it.bancoShort}`}>
                      <span className="pc-corr-dot" style={{ background: it.color }}></span>{it.bancoShort}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((rowIt, i) => (
                  <tr key={rowIt.key}>
                    <th title={`${rowIt.label} · ${rowIt.bancoShort}`}>
                      <span className="pc-corr-dot" style={{ background: rowIt.color }}></span>{rowIt.label}
                    </th>
                    {items.map((colIt, j) => {
                      const r = corr[i][j];
                      return (
                        <td key={colIt.key} className="tnum"
                          style={{ background: i === j ? 'var(--bg-surface-2)' : corrColor(r), color: Number.isFinite(r) && Math.abs(r) > 0.6 ? '#fff' : 'var(--fg-1)' }}>
                          {/* `r` é null quando não há base para correlacionar (menos de dois
                              pares comparáveis, ou variância zero num dos lados). "0,00" ali
                              afirmava descorrelação perfeita sobre um único ponto. */}
                          {i === j ? '—'
                            : rowIt.loading || colIt.loading ? '…'
                              : !Number.isFinite(r) ? '—' : r.toFixed(2).replace('.', ',')}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="caption pc-corr-note">
              Verde: fontes que sobem e descem juntas no mesmo ano. Vermelho: movimentos opostos.
            </p>
          </div>
        </div>
      )}
    </>
  );
}

window.ViewCrossSource = ViewCrossSource;
