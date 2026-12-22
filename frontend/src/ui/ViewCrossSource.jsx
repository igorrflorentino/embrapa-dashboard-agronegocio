// ViewCrossSource — the "Cruzamento entre fontes" perspective.
// Compares 2–4 annual series drawn from DIFFERENT bancos on a shared time
// axis. All data flows through window.crossSeries (src/data/producers.js); this
// component only orchestrates selection, the visualization toggle and the
// derived analytics. Controlled via { value, onChange } so the selection
// travels in the shared URL / citation (see src/main.jsx + AppShell).

// Default landing selection — the flagship cross-source question: IBGE annual production value
// × MDIC annual export value, with BOTH halves of the PEVS as separate series, never summed: the
// native extraction (`prod_value`, SIDRA 289) and the planted forest (`silv_value`, SIDRA 291).
// Until v1.106.0 the PEVS series summed the two halves (in 2024 that sum read 7.3× the extraction
// value); from then until v1.108.77 the landing showed the extraction alone, and the larger half
// waited in the picker. The silviculture comes THIRD so that the headline pair keeps its place:
// its colours (CS_COLORS, by index) and the "Correlação (par principal)" card, which reads the
// first two series. The common window is per banco (crossCommonWindow), so a second PEVS series
// cannot narrow it. Every link the panel writes carries `xs=` (urlState.js), so a link or a
// citation made before v1.108.77 reopens its own two series; only a link without `xs` opens this.

// window.PartialSupportNote — names the years whose price rests on part of the value.
import './PartialSupportNote.jsx';

window.DEFAULT_CROSS_STATE = {
  series: [
    { b: 'ibge_pevs', m: 'prod_value' },
    { b: 'mdic_comex', m: 'exp_value' },
    { b: 'ibge_pevs', m: 'silv_value' },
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

// What the Cruzamento reads for a selection, computed in ONE place for the two readers that must
// agree (v1.108.42): the view draws it, and the citation (AppShell) describes it. Both ask
// window.crossSeries with the same arguments, so they read the same cached responses, one key per
// series, and the reference names the window, the UF and the convention of the series on screen.
// Until then the reference wrote the active banco's period and the global convention.
//   validas/fora  the pairs the view can draw, and the ones it cannot (crossRefProblem). The
//                 decoder already drops a pair it can judge from the link alone; this is the second
//                 guard, and the only one for a banco whose lack of data is known after its
//                 maturity loads
//   refs          what is drawn: the valid pairs, or the default comparison when none is left
//   common        crossCommonWindow over the refs; `janela` says whether it is known
//   y0/y1         the window in effect: the researcher's years clamped into `common`
//   uf            the UF the series are cut to; '' is Brasil
//   series        one crossSeries result per ref, in the refs' order; no window, no read
window.crossReading = function crossReading(cs) {
  const avaliadas = (cs.series || []).map((r) => ({ r, motivo: window.crossRefProblem(r.b, r.m) }));
  const validas = avaliadas.filter((x) => !x.motivo).map((x) => x.r);
  const fora = avaliadas.filter((x) => x.motivo)
    .map(({ r, motivo }) => ({ ref: `${r.b}:${r.m}`, b: r.b, m: r.m, motivo }));
  const refs = validas.length || !fora.length
    ? validas
    : window.DEFAULT_CROSS_STATE.series.filter((r) => !window.crossRefProblem(r.b, r.m));
  // Common comparable window: the intersection of the bancos' SERVED coverage
  // (/api/source-meta), plus their union. Until v1.108.42 it came from a literal year pair per
  // metric, which froze where it was typed (the landing pair closed at 2024 with 2025 complete).
  // Unknown while that read is on its way (`pending`): the screen waits, never guesses.
  const common = window.crossCommonWindow(refs.map((r) => ({ banco: r.b, metric: r.m })));
  const janela = common.y0 != null && common.y1 != null;
  const clamp = (y) => Math.min(common.y1, Math.max(common.y0, y));
  const y0 = janela ? clamp(cs.y0 || common.y0) : null;
  const y1 = janela ? clamp(cs.y1 || common.y1) : null;
  const uf = cs.uf || '';
  const states = uf ? [uf] : undefined;
  const series = (janela ? refs : []).map((r) => window.crossSeries(r.b, r.m, { y0, y1, states }));
  return { validas, fora, refs, common, janela, y0, y1, uf, series };
};

function ViewCrossSource({ value, onChange }) {
  const cs = value || window.DEFAULT_CROSS_STATE;
  const set = (patch) => onChange && onChange({ ...cs, ...patch });
  const leitura = window.crossReading(cs);

  // Per-UF scoping (the cross views have no global filter bar). '' = Brasil (national). Only the
  // UF-capable series (IBGE PEVS, MDIC COMEX) honour it; a COMTRADE series stays national (noted
  // near the chart). Part of the selection since v1.108.42, like the series, the mode and the
  // window: each series is asked for in it, and the citation and the link carry it. Until then
  // it was the view's own state, and a Cruzamento cut to one UF was cited as national.
  const uf = leitura.uf;
  const setUf = (v) => set({ uf: v || '' });

  // A pair that cannot be drawn is named in the note of the picker and leaves the selection (the
  // effect below), so the hero, the citation and the link stop naming a series nobody sees. With
  // nothing left to draw, the default comparison opens, and the note says so.
  const refKey = (r) => r.b + ':' + r.m;
  const { validas, fora, refs } = leitura;
  const abriuPadrao = !!cs.fallback || (!validas.length && fora.length > 0);
  const ignoradas = [...(cs.ignored || []), ...fora];
  // No deps on purpose: it runs after every render and acts only while something is left to
  // move. The update it sends leaves nothing to move, so it cannot loop.
  React.useEffect(() => {
    if (!fora.length || !onChange) return;
    onChange({ ...cs, series: refs, ignored: ignoradas, fallback: abriuPadrao });
  });
  const selectedKeys = refs.map(refKey);

  const { common, janela } = leitura;
  const semJanela = common.pending ? '…' : '—';
  const effY0 = leitura.y0;
  const effY1 = leitura.y1;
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

  // Each selected ref's series within the window (crossReading). The colour follows the ref's
  // place in the selection.
  const seriesResults = leitura.series
    .map((s, i) => (s ? { ...s, color: CS_COLORS[i % CS_COLORS.length], bancoShort: s.bancoMeta.short } : null))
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
  // it lands (v1.108.42). Read as data, its shell wrote "Não há ano em que todas as séries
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
    // `?? null`, not `|| 0`: an ABSENT extreme became 0, and the zeroed last point published
    // "−100%" of variation and CAGR, a drop nobody measured. Absent, accumPct and
    // cagrPct refuse, and fmtV already writes '—'.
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
  // Also NULLABLE since v1.62.0 (without two comparable pairs there is no correlation). It
  // fixed the matrix cell further down, in this same file, and left the top card
  // with `.toFixed` — which brought the perspectiva down with the window at two years. Fixing one
  // consumer and not sweeping the file for the others was the defect, not the null.
  const corr = items.map(a => items.map(b => window.pearsonByYear(a.points, b.points)));
  const corrColor = window.corrColor;

  // ── Ratio panel: only when exactly 2 series share an identical unit ───
  // A unit the series ANSWERED: two shells on their way both carry '' (v1.108.42).
  const ratioEligible = items.length === 2 && !lendoSeries && !!items[0].unit
    && items[0].unit === items[1].unit;
  // Pair the two series BY YEAR (not array index): align on the years both cover,
  // so an internal gap in either series cannot shift the ratio onto wrong years.
  const ratioSeries = ratioEligible
    ? (() => {
        const num = new Map(items[1].points.map(d => [d.y, d.v]));
        return items[0].points
          .filter(d => num.has(d.y))
          // `(num || 0) / (d.v || 1)` was worse than flattening: with an absent denominator
          // it divided by ONE and fabricated a PEAK the size of the numerator ×100 — an
          // invented signal, looking like a discovery. ratioPresent refuses and it becomes a gap.
          .map(d => ({ y: d.y, v: window.scalePresent(window.ratioPresent(num.get(d.y), d.v), 100) }));
      })()
    : null;
  // The mean of the ratio ignores the years with no defined ratio (null): summing them as 0 would pull
  // the mean down with years nobody measured.
  // NULLABLE, and the two places that display it must know that: `meanPresent` returns
  // null when no point of the ratio exists, and `ratioMean.toFixed(1)` brought down the
  // whole perspectiva. Both go through pctBR/numBR, which already render '—'.
  const ratioMean = ratioSeries ? window.meanPresent(ratioSeries.map(d => d.v)) : null;

  // ── The caveats each series' own convention calls for (v1.108.42) ──────
  // A series corrected by a Brazilian index (the column its response names) whose first value on
  // screen is 1994 or before gets the main screens' HighInflationNote; the Cruzamento returned
  // before it.
  const inflacaoAlta = window.convencaoDaColuna && window.inflacaoAltaNoPeriodo
    ? items
      .map((it) => ({
        conv: window.convencaoDaColuna(it.valueColumn || it.priceBase?.column),
        inicio: it.points.find((p) => p.v != null)?.y ?? null,
      }))
      .find((x) => x.conv && window.inflacaoAltaNoPeriodo(x.conv, x.inicio)) || null
    : null;
  // Declared dollars with no correction: what the Multi-fonte views say. No Cruzamento series is
  // read that way since v1.108.44 (the trade series are corrected by the US CPI); the rule still
  // reads each response, so a series served in declared money keeps its caveat.
  const temDolarNominal = window.serieNominal
    ? items.some((it) => !it.loading && /^US\$/.test(it.unit || '') && window.serieNominal(it))
    : false;
  // The series whose declared trade has no corrected value in some year of the window, wholly or
  // in part (`valueGap`, v1.108.44): a COMEX month can land before the CPI of that month, and the
  // year's corrected sum would skip it in silence. Each is named by its series and index.
  const lacunas = items
    .map((it) => ({
      it, conv: window.convencaoDaColuna && window.convencaoDaColuna(it.valueColumn || it.priceBase?.column),
    }))
    .filter(({ it, conv }) => !it.loading && conv && it.valueGap && (it.valueGap.years || []).length);

  // ── Chart series in the shape each chart expects ──────────────────────
  // COMMON base year of the displayed series (see seriesUtils.commonBaseYear): indexing each
  // one by its own first point flattened everything to zero when that point was missing.
  //
  // Only the series with a year above zero in the window take part in the search (v1.108.50).
  // commonBaseYear asks a year above zero of EVERY series it is given, so a series with none
  // took the base 100 of every other series with it, and the screen said only that no year had
  // a measure in all of them. Two shapes, both measured on prod (2026-12-06, through
  // /api/cross/series): no point at all (the silviculture of Acre, with no row in any year; the
  // landing comparison in the Distrito Federal up to 2016, whose native extraction starts in
  // 2017), and every point at zero (the Massa da silvicultura of Amapá, 0 in each of the 29
  // years of 1997–2025). Each leaves the search and the chart and is named under it, as a
  // product does in the Comparativo entre produtos and a place in the Comparativo entre
  // territórios. Only a series that ANSWERED is judged: one on its way, or whose read failed,
  // has no points yet, and the screen already says why ("Lendo as séries…", LoadErrorNote).
  const respondeu = (it) => !it.loading && !it.loadError;
  const semDados = (it) => respondeu(it) && !it.points.some((p) => Number.isFinite(p.v));
  const zerada = (it) => respondeu(it) && !semDados(it) && !it.points.some((p) => p.v > 0);
  const naBase = items.filter((it) => respondeu(it) && !semDados(it) && !zerada(it));
  const csBaseYear = window.commonBaseYear(naBase.map(it => it.points));
  const nomeDaSerie = (it) => `${it.label} · ${it.bancoShort}`;
  const semDadosNomes = items.filter(semDados).map(nomeDaSerie);
  const zeradaNomes = items.filter(zerada).map(nomeDaSerie);
  // The sentence above the chart says "do gráfico" when the chart does not draw every series.
  const algumaFora = naBase.length < items.length;
  const base100 = naBase.map(it => ({
    name: nomeDaSerie(it),
    color: it.color,
    data: window.indexTo100(it.points, csBaseYear),
  }));
  // The units of the series the chart draws, for the sentence above it.
  const unidadesBase = [...new Set(naBase.map(it => it.unit).filter(Boolean))];
  // No base 100: the series above zero have no year in common, or there is none. A sentence
  // takes the chart's place, which would draw its axes around nothing, and says what the index
  // asks for. One series above zero is always its own base, so `naBase` here is empty or holds
  // at least two.
  const fraseSemBase = csBaseYear != null || !janela ? null
    : window.nenhumAnoDe(effY0, effY1, 'serve de base 100: ', 'não serve de base 100: ')
      + (naBase.length > 0
        ? `o índice precisa de um ano em que ${window.listaComE(naBase.map(nomeDaSerie))} estejam acima de zero ao mesmo tempo.`
        : 'o índice precisa de um ano acima de zero.');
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
                  // What the value is, from the response the unit below already reads: the
                  // legend's phrase (v1.108.42; the month alone since v1.105.0). A quantity, or
                  // a series still on its way, gets none.
                  const serie = blocked ? null : window.crossSeries(b.id, m.id, {});
                  const corr = serie && window.correcaoDaSerie ? window.correcaoDaSerie(serie) : null;
                  const descricao = corr ? `${m.agg}, ${corr}` : m.agg;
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
            above, and draws nothing until they land (v1.108.42). */}
        {lendoSeries ? (
          <p className="caption" style={{ padding: '24px 4px', textAlign: 'center' }}>Lendo as séries…</p>
        ) : (
        <div className="xs-mode-note">
          {mode === 'base100' && (csBaseYear
            ? <>{algumaFora ? 'Cada série do gráfico reindexada' : 'Cada série reindexada'} a <strong>100 em {csBaseYear}</strong> — compara trajetórias independentemente da unidade ({unidadesBase.join(' · ')}).</>
            : fraseSemBase)}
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

        {!lendoSeries && mode === 'base100' && csBaseYear != null && <window.MultiLineChart series={base100} label={`índice (${csBaseYear}=100)`} valueKey="v" height={320} trend showLegend={false} />}
        {!lendoSeries && mode === 'dual' && <window.DualAxisLineChart series={axisSeries} height={320} showLegend={false} />}
        {!lendoSeries && mode === 'panels' && <window.StackedPanels series={axisSeries} />}

        <div className="xs-legend">
          {items.map(it => (
            <span key={it.key} className="xs-legend-item">
              <span className="xs-legend-dot" style={{ background: it.color }}></span>
              <strong>{it.label}</strong>
              <span className="xs-legend-src">
                {/* What the value is, from the series' own response: the index and the month of
                    a corrected series, "valores nominais" for declared money (v1.108.42). "R$ bi
                    · a preços de outubro de 2026" (v1.105.0) did not say by which index, and the
                    trade series did not say they were not corrected at all. Since v1.108.44 they
                    are, by the US CPI, and the same phrase names it. */}
                {[it.bancoShort, it.loading ? '…' : it.unit,
                  window.correcaoDaSerie ? window.correcaoDaSerie(it) : null]
                  .filter(Boolean).join(' · ')}
              </span>
            </span>
          ))}
        </div>
        {/* The series out of the base 100, by name (v1.108.50): with no year above zero in the
            window they have no base of their own, and their rows in the table and the
            correlation matrix read "—". Said in every mode, since the table and the matrix are. */}
        {!lendoSeries && (
          <>
            <window.CollapsingNameList
              titulo="Sem dados na janela"
              itens={semDadosNomes}
              substantivo="séries"
              regra={semDadosNomes.length === 1
                ? 'Nenhum ano da janela selecionada tem dados dessa série, por isso ela fica fora do índice, da variação acumulada, do crescimento médio e da correlação.'
                : 'Nenhum ano da janela selecionada tem dados dessas séries, por isso elas ficam fora do índice, da variação acumulada, do crescimento médio e da correlação.'} />
            <window.CollapsingNameList
              titulo="Nenhum ano acima de zero na janela"
              itens={zeradaNomes}
              substantivo="séries"
              regra={zeradaNomes.length === 1
                ? 'De zero a zero não há variação a medir, por isso ela fica fora do índice, da variação acumulada, do crescimento médio e da correlação.'
                : 'De zero a zero não há variação a medir, por isso elas ficam fora do índice, da variação acumulada, do crescimento médio e da correlação.'} />
          </>
        )}
        {/* The two caveats of the other screens, for the series that need them (v1.108.42):
            corrected values of years up to 1994 are indicative (a Brazilian index: the PEVS
            value), and a nominal dollar series compares years in dollars of different years. */}
        {inflacaoAlta && window.HighInflationNote && (
          <window.HighInflationNote conventions={inflacaoAlta.conv} start={inflacaoAlta.inicio} />
        )}
        {temDolarNominal && window.NominalSeriesNote && <window.NominalSeriesNote />}
        {/* The partial last year, named with its months (v1.108.42), as the Visão geral does. */}
        {mesesParciais.length > 0 && (
          <p className="caption" style={{ padding: '8px 4px 0' }}>
            <strong>{effY1} (parcial):</strong> o ano cobre apenas {mesesParciais.join(' e ')}.
            Os valores de {effY1}, a variação acumulada e o crescimento médio refletem esse ano
            parcial, conforme o período selecionado — a comparação com os anos completos não é
            direta.
          </p>
        )}
        {window.SeriesValueGapNote && lacunas.map(({ it, conv }) => (
          <window.SeriesValueGapNote key={`lacuna-${it.key}`} nome={`${it.label} · ${it.bancoShort}`}
            gap={it.valueGap} correcao={conv.correction} preco={it.family === 'ratio'} />
        ))}
        {/* The price stands on the shipments with both measures; a year where they hold too
            little of the value says so, by name, with the rule every price screen states. */}
        {items.filter((it) => it.precoParcial.length).map((it) => (
          <window.PartialSupportNote
            key={it.key}
            itens={it.precoParcial.map((p) => window.partialSupportItem(p.y, p.pricedShare))}
            substantivo="anos"
            base="do valor do ano"
            contexto="Nesses anos, parte do valor exportado está em embarques sem peso líquido." />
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
                <th className="num">Crescimento médio ao ano</th>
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
            <strong>{effY1}</strong> é o único ano da janela: a variação acumulada e o crescimento
            médio ao ano medem a mudança entre dois anos, e não há um segundo ano para comparar.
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
                          {/* `r` is null when there is no basis to correlate (fewer than two
                              comparable pairs, or zero variance on one side). "0,00" there
                              claimed perfect decorrelation over a single point. */}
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
