// csvExport.js — exports the data behind the ACTIVE view, honouring the
// active filters (period, basket, states, value range, quality flags).
// "Exactly what the view shows" — e.g. if the period filter excludes
// pre-2002, the file starts at 2002. Builds a CSV string and triggers a
// client-side download. (In the Cloud Run deploy, the same filtered slice
// is what's held in memory; this writes it out verbatim.)

// What a count column is called (window.countColumn): one per thing counted.
import './countUnits.js';

(function () {
  // A view is exportable when its registry entry (views.js) declares
  // `exportable: true` — i.e. it has an applyFilters-backed tabular slice.
  // Selfdata preview views (fluxos, parceiros, sazonalidade), the cross-source
  // perspectives and the docs views omit the flag, so the export button is
  // hidden for them (see window.canExportView). Single source of truth: the
  // registry, not a parallel id list here.
  window.canExportView = (view) => !!(window.viewById && window.viewById(view)?.exportable);

  function toCSV(headers, rows) {
    const esc = (v) => {
      if (v == null) return '';
      let s = String(v);
      // Spreadsheet formula-injection guard (CWE-1236): a cell beginning with = + @ or a
      // control char (tab/CR) is executed as a formula by Excel/LibreOffice. Researcher-
      // editable commodity/region names flow into this CSV, so neutralize the trigger with a
      // leading apostrophe — but leave plain numbers (incl. negatives) untouched so an
      // exported numeric column stays numeric.
      if (!/^[-+]?\d[\d.,\s]*$/.test(s) && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const head = headers.join(';');                 // pt-BR friendly delimiter
    const body = rows.map(r => r.map(esc).join(';')).join('\n');
    return '\uFEFF' + head + '\n' + body;           // BOM for Excel UTF-8
  }

  function download(filename, csv) {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // What the number IS, in one readable column (v1.105.0). `valor_BRL` came out identical for
  // a nominal and a corrected export: the header named the currency and said nothing of the
  // correction, and a downloaded table has no conventions strip beside it. One value for the
  // whole file, because a file is exported under one convention:
  //   "IPCA · Brasil, a preços de outubro de 2026" · "Sem correção pela inflação (…)".
  // The month is named only when every value in the file is at the same one: a sub-UF
  // selection sums the município cube (read from the analytical base directly) and a narrowed
  // basket the UF cube (a read of its own), and across a build either can come back at a
  // different month than the snapshot (PriceBaseSkewNote). Two months → the phrase that names
  // none, never one picked for the other.
  function textoDaCorrecao(conv, database, f) {
    const corr = (conv && conv.correction) || 'Nominal';
    if (corr === 'Nominal') return 'Sem correção pela inflação (valores de cada ano)';
    const alvo = { ...conv, currency: (conv && conv.currency) || 'BRL', correction: corr };
    const indice = window.correctionChip ? window.correctionChip(alvo) : corr;
    const bases = [
      window.priceBaseFor ? window.priceBaseFor(database, alvo) : null,
      f && f.muniPriceBase,
      f && f.geoPriceBase,
      // The selected UFs' per-product series (v1.108.3): a read of its own, like the cubes.
      f && f.productPriceBase,
    ].filter(Boolean);
    const pb = new Set(bases.map((b) => b.month)).size === 1 ? bases[0] : null;
    const precos = window.precosDe ? window.precosDe(pb) : 'a preços do mês mais recente do índice';
    // A Brazilian index under US$/€ (reachable by URL only since v1.88.0) also converts at one
    // PTAX day, and that day belongs in the file too.
    const cruzada = !!(window.CORRECTION_ECONOMY && window.CORRECTION_ECONOMY[corr])
      && window.deflatesOwnCurrency && !window.deflatesOwnCurrency(alvo.currency, corr);
    const cambio = cruzada && window.cambioDe ? `, ${window.cambioDe(pb)}` : '';
    return `${indice}, ${precos}${cambio}`;
  }

  // The trailing `correcao_monetaria` column, on every file that carries a value column.
  function comCorrecaoMonetaria(built, texto) {
    if (!built || !built.headers.some((h) => h.startsWith('valor_'))) return built;
    return {
      ...built,
      headers: [...built.headers, 'correcao_monetaria'],
      rows: built.rows.map((r) => [...r, texto]),
    };
  }

  // How a number is written (v1.108.38): with at least four significant digits — in whole units
  // while they keep four, with the decimals that keep four below a thousand. Zero is written 0.
  // `Math.round` erased everything below one unit: in nominal R$, PAM's soja is worth R$ 0,003 to
  // R$ 0,15 a year from 1974 to 1982 (the old currencies carried to reais), and the file wrote 0
  // for that value and for its price, a measurement the data does not have — the zero fmtPctSig
  // already kept out of the share column. `casas` is a floor: the price has always carried four
  // decimals. The decimal mark is the comma, as the price and the share already write it.
  const ALGARISMOS = 4;
  function numeroCsv(x, casas = 0) {
    if (!Number.isFinite(x)) return '';
    const abs = Math.abs(x);
    const faltam = abs > 0 ? ALGARISMOS - 1 - Math.floor(Math.log10(abs)) : 0;
    const decimais = Math.min(20, Math.max(casas, faltam));
    return decimais === 0
      ? Math.round(x)
      : x.toLocaleString('pt-BR', { maximumFractionDigits: decimais, useGrouping: false });
  }

  // The sub-UF recorte as a file states it: the long form of geoDrill.recorteTerritorial, which
  // names every facet and every município the data covers (v1.108.39). A file has no chip
  // beside it, so it never counts: until v1.108.39, three facets or more read "3 recortes (PA)"
  // here. Under a selection of municípios alone it names them (v1.108.38), each with its UF, as
  // Comparativo entre territórios names them: there are five "Bom Jesus". Null when nothing
  // narrows.
  function textoDoRecorte(summary) {
    const mesh = (window.geoMesh && window.geoMesh()) || [];
    const formas = window.recorteTerritorial ? window.recorteTerritorial(summary || {}, mesh) : null;
    return formas ? formas.longa : null;
  }

  // Whose products the per-UF rows sum, for the escopo_produto column: the researcher's basket
  // when it narrows the banco (applyFilters' basketNarrows), else the banco's whole set. Until
  // 2026-12-12 the column read "cesta selecionada" on every file, a basket or not: the geo and
  // concentration CSVs of a banco opened with no basket named a basket nobody had chosen.
  function escopoProduto(f) {
    return f.basketNarrows ? 'cesta selecionada' : 'todos os produtos';
  }

  // Why a selection holds no product (applyFilters' emptySelection, v1.108.31), as the reason a
  // file refuses. One reason, one sentence (CsvExportModal), as on the screen.
  const MOTIVO_SEM_PRODUTO = {
    none: 'sem-produto',
    'not-in-banco': 'produtos-de-outro-banco',
    'outside-origin': 'produtos-fora-da-origem',
  };

  function buildRows(ctx) {
    const conv = ctx.conventions || window.DEFAULT_CONVENTIONS;
    const f = window.applyFilters(ctx.summary || {}, ctx.database);
    // A perspective that reads the selection (views.js `readsBasket`) shows one sentence instead
    // of its numbers when the selection holds no product (MainScreen), and its file refuses with
    // the same reason. Until v1.108.31, under PPM with `pb=-`, the files drawn from the UF grid
    // (Geografia, Concentração) carried the whole banco with "cesta selecionada" in every row's
    // escopo_produto; the yearly series (Visão geral, Valor × Volume) wrote 52 years with no value
    // and quantity 0; the per-product files refused as if the period or the geography had
    // emptied them.
    const semProduto = f && MOTIVO_SEM_PRODUTO[f.emptySelection];
    if (semProduto && window.viewById && window.viewById(ctx.view)?.readsBasket) {
      return { headers: [], rows: [], motivo: semProduto };
    }
    return comCorrecaoMonetaria(buildViewRows(ctx, f), textoDaCorrecao(conv, ctx.database, f));
  }

  // Build the rows for the active view from the FILTERED datasets.
  function buildViewRows(ctx, f) {
    const { view, summary, conventions, database } = ctx;
    const conv = conventions || window.DEFAULT_CONVENTIONS;
    // The sub-UF recorte (meso / micro / intermediária / imediata) narrows the rows
    // WITHOUT removing a UF, so a state's row silently carries a fraction of that state
    // and nothing in the file says so. This header promises "exactly what the view
    // shows"; a downloaded table has no permalink or chip beside it to make up the
    // difference, so it has to carry the recorte itself — the geographic sibling of the
    // escopo_produto column that already rides along.
    // Which half of the PEVS survey the rows cover. A downloaded table has no chip and
    // no permalink beside it, so an axis that changes what a number MEANS has to ride in
    // the file — the same reason escopo_produto and recorte_geografico already do.
    // The recorte by industrialization level also leaves with the product, in the file.
    const nivel = (() => {
      const opts = (window.nivelOptionsFor && window.nivelOptionsFor(database)) || null;
      if (!opts) return null;
      const sel = (summary || {}).niveis;
      if (!sel || !sel.length || sel.length >= opts.length) return 'todos os níveis';
      return sel.map((v) => (opts.find((o) => o.value === v) || {}).label || v).join(' + ');
    })();
    const origem = (() => {
      const opts =
        (window.tabelaOptionsFor && window.tabelaOptionsFor(database)) || null;
      if (!opts) return null;                       // no table filter for this banco
      const raw = (summary || {}).tabela;
      if (!raw || raw === 'all') return 'ambas as metades';
      return (opts.find((o) => o.value === raw) || {}).label || raw;
    })();
    const recorte = textoDoRecorte(summary) || 'sem recorte sub-UF';
    // The trade axes the numbers were read under — the flow (COMEX, UN COMTRADE), the reporter
    // and the partner (UN COMTRADE) — from the resolver behind the filter strip (window.
    // axisScopeChips), so a file says what the chips say (v1.108.38). Several countries, which a
    // chip only counts ("2 países", "2 de 246"), go by name, as the UFs do.
    const eixos = (window.axisScopeChips
      && window.axisScopeChips(summary || {}, window.bancoById ? window.bancoById(database) : null)) || {};
    const nomeado = (e) => (e.names || []).join(', ') || e.label;
    // ONE list of the axes that close a row, for every file whose numbers were read under them
    // (v1.108.38): the PEVS half, the industrialization level, the flow and the partner, in this
    // order. The server narrows every series and grid read by all four. Until v1.108.38 the
    // grid files carried the half and the level and the series files carried neither, though
    // the series follow both; and no file said the flow or the partner, so a file of the imports
    // read the same as one of the exports. The quality file takes none of them: the quality
    // reads are the whole banco's, whatever the half, the level, the flow or the partner.
    // Each column says where the ROW's numbers come from. A row that sums products sums what
    // the filter chose, so these cells say the filter; the per-product file's rows are one
    // product each, and there tabela_sidra names that product's own half (eixosDoProduto).
    const eixosDaLinha = [
      ...(origem ? [['tabela_sidra', origem]] : []),
      ...(nivel ? [['nivel_industrializacao', nivel]] : []),
      ...(eixos.flow ? [['fluxo', eixos.flow.label]] : []),
      ...(eixos.parceiro ? [['parceiro', nomeado(eixos.parceiro)]] : []),
    ];
    const eixosHeaders = eixosDaLinha.map(([coluna]) => coluna);
    const eixosCells = eixosDaLinha.map(([, valor]) => valor);
    // Whose numbers a series file holds, in its abrangencia_geografica column: ONE rule for the
    // aggregate series and the per-product ones (v1.108.38). A downloaded table has no chip
    // beside it, and until v1.108.3 a file exported under a UF filter carried Brazil's numbers
    // unlabelled; until v1.108.38 the per-product file said "Brasil" over the world's numbers
    // when every reporter was chosen, and the aggregate file had no such column at all.
    //   - UN COMTRADE: the reporter's — Brasil, every reporter ("Mundo") or the countries chosen.
    //   - A sub-UF recorte (`recorteDaSerie`): the recorte's. Only the aggregate reaches one; the
    //     per-product series go no finer than a whole UF, and their file refuses it.
    //   - A UF subset: the UFs', when the series are theirs (`porUf`). Without series per UF the
    //     banco gives Brazil's, and the column says so instead of naming the UFs over them. A
    //     whole region goes by its name, as the filter says it ("Nordeste"), and every other UF
    //     by abbreviation, in one prose list ("Nordeste e MG", "AM e PA"): the file never counts,
    //     and the ABNT citation writes this very text (filterSummary.ufsLongText, v1.108.61).
    //   - Otherwise Brazil's.
    const abrangenciaDe = (porUf, recorteDaSerie) => {
      if (eixos.reporter) return nomeado(eixos.reporter);
      if (recorteDaSerie) return recorteDaSerie;
      if (!f.productUfRequested) return 'Brasil';
      if (!porUf) return 'Brasil (este banco não tem séries por UF)';
      const ufs = [...((summary || {}).states || [])];
      return (window.filterSummary && window.filterSummary.ufsLongText(ufs))
        || ufs.sort().join(', ');
    };
    // A sub-UF narrowing still on its way, or failed for good, leaves applyFilters without
    // the selection's numbers: the series falls back to the national one, the grid to
    // nothing. The cases that read them refuse with the reason (v1.108.1) — a file is
    // worse than a screen here, since it would carry the national series under its own
    // recorte_geografico column, with no chip or note beside it.
    const recorteNaoResolvido = f.subUfLoadError ? 'falha-recorte'
      : f.subUfLoading ? 'carregando-recorte' : null;
    const recusaRecorte = (subject) => ({ headers: [], rows: [], subject, motivo: recorteNaoResolvido });
    // A product basket narrowed together with a UF subset needs the basket's UF cube: until it
    // lands the series sums ALL products over the selected UFs (the screen holds it at "…"),
    // and after it failed nothing is coming (v1.108.2). Checked after the sub-UF reasons.
    const cestaUfNaoResolvida = f.geoComboLoadError ? 'falha-cesta-uf'
      : f.geoComboPending ? 'carregando-cesta-uf' : null;
    // An active basket's UF grid, with or without a UF subset (v1.108.26): until its cube lands,
    // or after it failed, it has no row, and the screens hold their maps and rankings. The files
    // drawn from that grid refuse with the reason too. Until then they wrote the whole banco's
    // grid with "todos os produtos" in the escopo_produto column, a caveat a spreadsheet does not
    // carry along: the rows read as the basket's.
    const cestaPorUfNaoResolvida = f.basketGeoLoadError ? 'falha-cesta-por-uf'
      : f.basketGridPending ? 'carregando-cesta-por-uf' : null;
    const PRODS = f.products;
    const nameOf = (c) => (PRODS.find(p => p.code === c) || {}).name || c;

    // value/qty display transforms (same as the views use)
    const dispV = (vBi) => window.applyConv(vBi, conv);
    // The VALUE cell of a year the chosen convention does not cover comes out EMPTY, not
    // zero. In a CSV zero is worse than on screen: it is quotable, goes into a spreadsheet and becomes an
    // average without anyone seeing the gap. `Math.round(null * 1e9)` gave exactly 0.
    // A present value keeps four significant digits (numeroCsv, v1.108.38).
    const celulaValor = (v, escala) => {
      const abs = window.scalePresent(v, escala);
      return abs == null ? '' : numeroCsv(dispV(abs));
    };
    // The QUANTITY follows the same rule (v1.108.10). A year with no quantity in the product's
    // unit (in UN Comtrade, that year's rows are in another unit or carry none) was written as
    // 0: `(d.q || 0)` put a measurement nobody made into the file. Every quantity of every file
    // goes through here, the counts and Comparativo entre territórios included (v1.108.38).
    const celulaQtd = (q, escala) => {
      const abs = window.scalePresent(q, escala);
      return abs == null ? '' : numeroCsv(abs);
    };
    // The per-product price, computed as the Perfil do produto computes it (v1.108.10): the
    // value and the quantity of the rows that have BOTH measures, per unit of the `unidade`
    // column. Dividing `valor` by `quantidade` in the file would redo the defect the screen
    // fixed: the value adds every row of the year, the quantity only those in the product's unit.
    const celulaPreco = (d, escala) => {
      const num = window.scalePresent(d.vPriced, 1e6);
      const den = window.scalePresent(d.qPriced, escala);
      const p = window.ratioPresent(num == null ? null : dispV(num), den);
      // Four decimals, as always, and the ones a smaller price needs to keep four digits.
      return p == null ? '' : numeroCsv(p, 4);
    };
    // How much of the year's value stands behind that price — what the screen names below 90%.
    // fmtPctSig, not toFixed(2): a share of 0.003% would be written "0,00%", a zero.
    const celulaParcela = (d) => {
      const c = window.ratioPresent(d.vPriced, d.v);
      return c == null ? '' : window.fmtPctSig(c, 2);
    };
    // One count column per group the basket holds, named by what it counts
    // (window.countColumn: efetivo_cabecas, qtd_ovos, qtd_frutos…). Until v1.108.0 a single
    // qtd_contagem_un column carried the herd's heads plus a year's eggs. A group whose
    // products count different things has no unit, so it gets no column, as it gets no map.
    const countCols = (f.countGroups || []).filter((g) => !g.mixed);
    const countHeaders = countCols.map((g) => window.countColumn(g));
    const countCells = (row) => countCols.map((g) => celulaQtd(row[g.key], 1e6)); // mi un → un

    switch (view) {
      case 'value':
      case 'overview': {
        if (recorteNaoResolvido) return recusaRecorte('serie_agregada');
        if (cestaUfNaoResolvida) {
          return { headers: [], rows: [], subject: 'serie_agregada', motivo: cestaUfNaoResolvida };
        }
        // annual aggregate series (value + qty per family)
        const headers = ['ano', `valor_${conv.currency}`, 'qtd_massa_t', 'qtd_volume_m3', ...countHeaders,
          'abrangencia_geografica', ...eixosHeaders];
        // The series is the UFs' or the recorte's only when it was summed from their grid
        // (applyFilters' tsFromGrid); otherwise it is the national one.
        const abrangencia = abrangenciaDe(f.tsFromGrid,
          f.subUfActive && f.tsFromGrid ? textoDoRecorte(summary) : null);
        const rows = f.ts.map(d => [
          d.y,
          celulaValor(d.v, 1e9),
          celulaQtd(d.q_mass, 1e3),
          celulaQtd(d.q_vol, 1e6),
          ...countCells(d),
          abrangencia,
          ...eixosCells,
        ]);
        return { headers, rows, subject: 'serie_agregada' };
      }
      case 'product_profile':
      case 'product_compare': {
        // The per-product series go no finer than a whole UF, so a sub-UF recorte cannot apply
        // to them in ANY of its states: the file would carry numbers from outside the chosen
        // municípios, with no chip or note beside it. Until v1.108.2 it carried the national
        // ones. Waiting would not help, so loading and failure refuse the same way the resolved
        // recorte does — "carregando-recorte" promises a file that never comes.
        if (f.subUfRequested) {
          return { headers: [], rows: [], subject: 'series_por_produto', motivo: 'recorte-nao-se-aplica' };
        }
        // Under a UF subset the series are the selected UFs' (v1.108.3). While their read is on
        // its way, or after it failed, applyFilters holds them empty: there is nothing the file
        // could carry, and the national series would be Brazil's in a file exported under a UF
        // filter. Failure first: a failed read never stops "loading".
        if (f.productUfLoadError) {
          return { headers: [], rows: [], subject: 'series_por_produto', motivo: 'falha-series-uf' };
        }
        if (f.productUfLoading) {
          return { headers: [], rows: [], subject: 'series_por_produto', motivo: 'carregando-series-uf' };
        }
        // Whose series these are (abrangenciaDe, the aggregate file's rule too): under a UF
        // subset they are the UFs' unless the banco has no series per UF.
        const abrangencia = abrangenciaDe(!f.productUfUnavailable, null);
        // per-product annual series. productTS.q is in mil t for mass but mi m³ for
        // volume — scaling both by 1e3 (the old code) mixed t and mil m³ under one
        // unitless "quantidade" header. Scale per family to its base unit (mass→t,
        // volume→m³) and emit the unit explicitly so the column is unambiguous.
        const headers = ['ano', 'codigo', 'produto', `valor_${conv.currency}`, 'quantidade', 'unidade',
          `preco_implicito_${conv.currency}`, 'parcela_do_valor_no_preco', 'familia', 'abrangencia_geografica',
          ...eixosHeaders];
        // Per-family base unit + multiplier: mass mil t→t, volume mi m³→m³, count mi un→ONE
        // of the thing counted. The old binary (volume?1e6:1e3 / m³:t) mislabelled a livestock
        // headcount as TONNES and scaled it 1000× wrong; map by family so the column is always
        // correct. A count's unit is what the product counts (countNameOf: "cabeças", "ovos",
        // "frutos", or "unidade não identificada"): until v1.108.7 every count said "un".
        // These are the three families the per-product series carries a quantity for (the
        // serializer's _QTY_TRACK). Any other family arrives without one: energia and área, which
        // the series has no scale for, and a family the source left unidentified ('desconhecida':
        // UN COMTRADE 440335, published "Sem unidade (N/A)"). The file then has no number to write
        // and no unit to name. Until v1.108.14 such a product fell back to mass, and its
        // `unidade` said `t`, a guess: the unit is the one the file's quantity is in, or empty.
        const FAM_Q = { mass: { mul: 1e3, unit: () => 't' }, volume: { mul: 1e6, unit: () => 'm³' },
                        count: { mul: 1e6, unit: (p) => window.countNameOf(p) } };
        // The family by the name the panel gives it (window.UNIT_FAMILIES: Massa, Volume,
        // Contagem…), since the file is read by the researcher; until v1.108.14 the column carried
        // the internal ids (mass, volume, count). A family the registry has no name for, like
        // 'desconhecida', has none on any screen either: its cell stays empty.
        const familiaDe = (fam) => ((window.UNIT_FAMILIES || {})[fam] || {}).label || '';
        // tabela_sidra has ONE definition in every file: the half, or the halves, the row's
        // numbers come from (v1.108.38). A row here is one product, and a product belongs to one
        // half, so the cell names THAT half, with the filter's labels. Under both halves madeira
        // em tora, lenha and carvão vegetal come out twice under one name (3435/3457, 3434/3456,
        // 3433/3455), and "ambas as metades" on every row left the code as the only way to tell
        // them apart. Under one half every row says that half, which the filter guarantees. A
        // product whose half the payload does not carry says the chosen half, or nothing under
        // both: the file does not guess a half. The level stays the filter's: the products list
        // carries no level, and a level never makes two rows share a name.
        const opcoesMetade = origem ? window.tabelaOptionsFor(database) : null;
        const filtroMetade = (summary || {}).tabela;
        const metadeDe = (prod) => {
          const propria = (opcoesMetade || []).find((o) => o.value !== 'all' && o.value === prod.tabela);
          if (propria) return propria.label;
          return filtroMetade && filtroMetade !== 'all' ? origem : '';
        };
        const eixosDoProduto = (prod) => eixosDaLinha.map(([coluna, valor]) =>
          (coluna === 'tabela_sidra' ? metadeDe(prod) : valor));
        const rows = [];
        Object.entries(f.productTS).forEach(([code, series]) => {
          const prod = PRODS.find(p => p.code === code) || {};
          const escala = FAM_Q[prod.family] || null;
          const qUnit = escala ? escala.unit(prod) : '';
          const familia = familiaDe(prod.family);
          const eixosDaSerie = eixosDoProduto(prod);
          // With no scale, a quantity that did arrive is not written either: under a guessed
          // multiplier it would be a number in no known unit, and the price and its share with it.
          series.forEach(d => rows.push([
            d.y, code, nameOf(code),
            celulaValor(d.v, 1e6),
            escala ? celulaQtd(d.q, escala.mul) : '',
            qUnit,
            escala ? celulaPreco(d, escala.mul) : '',
            escala ? celulaParcela(d) : '',
            familia,
            abrangencia,
            ...eixosDaSerie,
          ]));
        });
        // The units the file's rows are in, for the confirmation window: this file carries
        // them in a column, where the other files carry them in the header (qtd_massa_t).
        // An empty cell names no unit, so it is not listed.
        const iUnidade = headers.indexOf('unidade');
        const unidades = [...new Set(rows.map((r) => r[iUnidade]).filter(Boolean))];
        return { headers, rows, subject: 'series_por_produto', unidades };
      }
      case 'territory_compare': {
        // The comparison's OWN places (chosen on the screen, not the geography filter),
        // from main.jsx's state; the default three when nothing was chosen, like the screen.
        // Every metric in one file, each in its base unit, so the file does not depend on
        // which toggle happened to be on.
        const tcm = window.territoryCompare;
        const sel = tcm ? tcm.selectionOf(ctx.territoryCompare, database, summary) : [];
        const headers = ['ano', 'territorio', 'nivel', 'codigo', `valor_${conv.currency}`,
          'massa_t', 'volume_m3', ...countHeaders]
          .concat(eixosHeaders);
        // Three refusals the generic "sem linhas" would explain wrongly: nothing chosen (its
        // advice to widen the geography does nothing here), a place whose read failed, and
        // a place still loading — in both of the last two the file would silently leave the
        // place out. Failure is checked first: a failed read never stops "loading", so
        // "aguarde" would be advice that never comes true.
        if (!tcm || !sel.length) {
          return { headers, rows: [], subject: 'comparativo_territorios', motivo: 'sem-territorios' };
        }
        const by = Object.fromEntries(['value', 'mass', 'volume', ...countCols.map((g) => g.id)].map((m) => (
          [m, tcm.build({ database, summary, selection: sel, metric: m })])));
        if (Object.values(by).some((b) => b.loadError)) {
          return { headers, rows: [], subject: 'comparativo_territorios', motivo: 'falha-territorios' };
        }
        if (Object.values(by).some((b) => b.loading)) {
          return { headers, rows: [], subject: 'comparativo_territorios', motivo: 'carregando' };
        }
        const rows = [];
        by.value.items.forEach((it, i) => {
          if (it.loading || it.loadError || it.unavailable) return;
          it.points.forEach((pt, j) => {
            const q = (m) => ((by[m].items[i].points[j] || {}).v);
            rows.push([
              pt.y, it.label, it.levelLabel, it.code,
              celulaValor(pt.v, 1e6),
              celulaQtd(q('mass'), 1e3),     // mil t → t
              celulaQtd(q('volume'), 1e6),   // mi m³ → m³
              ...countCols.map((g) => celulaQtd(q(g.id), 1e6)),  // mi un → un
              ...eixosCells,
            ]);
          });
        });
        return { headers, rows, subject: 'comparativo_territorios' };
      }
      case 'geo': {
        // The geo snapshot is a SINGLE year (ufLatestYear), not the whole window: an `ano`
        // column (flagged parcial) says which, so the file carries the caveat the UI shows ("no
        // invisible filtering"). The rows are the basket's once its grid is here, and the file
        // waits for it (cestaPorUfNaoResolvida): the escopo column says whose they are.
        const ano = f.ufYearPartial ? `${f.ufLatestYear} (parcial)` : (f.ufLatestYear ?? '');
        const escopo = escopoProduto(f);
        // CONF-4: this always exported the per-UF table even when the researcher had
        // the Granularidade control set to Região or Município — a recorte of 14
        // municípios on screen downloaded as a single PA row. ViewGeography mirrors
        // its own local scope/rows here (window.geoExportScope/geoExportMunis) so the
        // file matches what's actually on screen, exactly like the "no invisible
        // filtering" rule this view already applies everywhere else. Absent/unknown
        // scope (export triggered from elsewhere, or before the view ever mounted)
        // falls back to the per-UF table — the original, always-available shape.
        const geoScope = window.geoExportScope || 'uf';
        if (recorteNaoResolvido) return recusaRecorte('distribuicao_geografica');
        // The município file reads the view's own município rows, which carry the basket: only
        // the files drawn from the UF grid wait for the basket's.
        if (cestaPorUfNaoResolvida && geoScope !== 'municipio') {
          return { headers: [], rows: [], motivo: cestaPorUfNaoResolvida,
                   subject: geoScope === 'region' ? 'distribuicao_por_regiao' : 'distribuicao_geografica' };
        }
        if (geoScope === 'region') {
          const headers = ['ano', 'regiao', `valor_${conv.currency}`, 'qtd_massa_t', 'qtd_volume_m3', ...countHeaders, 'escopo_produto', 'recorte_geografico'].concat(eixosHeaders);
          const rows = (f.regionData || []).map(r => [
            ano, r.label || r.id,
            celulaValor(r.value, 1e6),
            celulaQtd(r.q_mass, 1e3),
            celulaQtd(r.q_vol, 1e6),
            ...countCells(r),
            escopo, recorte, ...eixosCells,
          ]);
          return { headers, rows, subject: 'distribuicao_por_regiao' };
        }
        if (geoScope === 'municipio') {
          // The view's own município read (a single state with no sub-UF facet) has the same
          // three states, and an empty list is a measurement only when it has neither.
          const leitura = window.geoExportMuniRead || {};
          if (leitura.loadError || leitura.loading) {
            return { headers: [], rows: [], subject: 'distribuicao_por_municipio',
                     motivo: leitura.loadError ? 'falha-recorte' : 'carregando-recorte' };
          }
          const munis = Array.isArray(window.geoExportMunis) ? window.geoExportMunis : [];
          const headers = ['ano', 'municipio', 'uf', `valor_${conv.currency}`, 'qtd_massa_t', 'qtd_volume_m3', ...countHeaders, 'escopo_produto', 'recorte_geografico'].concat(eixosHeaders);
          const rows = munis.map(m => [
            ano, m.city, m.uf,
            celulaValor(m.value, 1e6),
            celulaQtd(m.q_mass, 1e3),
            celulaQtd(m.q_vol, 1e6),
            ...countCells(m),
            escopo, recorte, ...eixosCells,
          ]);
          return { headers, rows, subject: 'distribuicao_por_municipio' };
        }
        const headers = ['ano', 'uf', 'nome', 'regiao', `valor_${conv.currency}`, 'qtd_massa_t', 'qtd_volume_m3', ...countHeaders, 'escopo_produto', 'recorte_geografico'].concat(eixosHeaders);
        const rows = f.ufData.map(u => [
          ano, u.uf, u.name, u.region,
          celulaValor(u.value, 1e6),
          celulaQtd(u.q_mass, 1e3),
          celulaQtd(u.q_vol, 1e6),
          ...countCells(u),
          escopo, recorte, ...eixosCells,
        ]);
        return { headers, rows, subject: 'distribuicao_geografica' };
      }
      case 'concentration': {
        if (recorteNaoResolvido) return recusaRecorte('concentracao');
        if (cestaPorUfNaoResolvida) {
          return { headers: [], rows: [], subject: 'concentracao', motivo: cestaPorUfNaoResolvida };
        }
        const ano = f.ufYearPartial ? `${f.ufLatestYear} (parcial)` : (f.ufLatestYear ?? '');
        const escopo = escopoProduto(f);
        const headers = ['ano', 'uf', 'nome', 'regiao', `valor_${conv.currency}`, ...countHeaders, 'escopo_produto', 'recorte_geografico'].concat(eixosHeaders);
        const rows = f.ufData.slice().sort((a, b) => b.value - a.value)
          .map(u => [ano, u.uf, u.name, u.region, celulaValor(u.value, 1e6), ...countCells(u), escopo, recorte, ...eixosCells]);
        return { headers, rows, subject: 'concentracao' };
      }
      case 'quality': {
        // 'marca' (it was 'flag' until v1.93.6): the name the screen has used since v1.93.0. The column
        // carries the mark's technical code (OK, UNSCORED…), and 'descricao' the label in Portuguese.
        const headers = ['marca', 'descricao', 'linhas', 'participacao'];
        // EMPTY cell when the share does not exist, as celulaValor already does above:
        // `q.share` is nullable since v1.61.0 (ratioPresent refuses a non-positive
        // denominator — it happens when the filter selects only flags with no row in the recorte),
        // and `null * 100` is 0 in JS. The CSV leaves the dashboard: a "0,00%" there becomes a number
        // in somebody's spreadsheet.
        // A present share is written as the quality screens write it since v1.108.28
        // (fmtPctPart, two decimals at least): `toFixed(2)` printed a marca under 0,005% of the
        // rows as "0,00%" and one above 99,995% as "100,00%" (v1.108.38).
        const rows = f.qualityFlags.map(q => [
          q.id, q.label, q.count,
          q.share == null ? '' : window.fmtPctPart(q.share, 2),
        ]);
        return { headers, rows, subject: 'qualidade' };
      }
      default:
        return null;
    }
  }

  // What each `subject` means in Portuguese, so the confirmation window can tell
  // the researcher WHAT they are about to download. It sits next to the `return { subject }` above, so
  // that a new subject with no entry shows up as its own identifier — ugly, but
  // honest — instead of vanishing.
  const ASSUNTO = {
    serie_agregada: 'Série anual agregada (valor e quantidade por ano)',
    series_por_produto: 'Série anual por produto',
    distribuicao_geografica: 'Distribuição por UF',
    distribuicao_por_regiao: 'Distribuição por região',
    distribuicao_por_municipio: 'Distribuição por município',
    concentracao: 'Concentração por UF, da maior para a menor',
    qualidade: 'Contagem de linhas por marca de qualidade',
    comparativo_territorios: 'Série anual por território comparado',
  };

  /**
   * The period that goes in the file NAME, read from the data itself.
   *
   * It used to come from `summary.startDate`, which is empty while nobody touches the
   * period filter — so the file came out "…_completo.csv" next to a chip saying "1986–2024".
   * Consistent ("completo" = no period recorte), but the confirmation window started to
   * show the two things together, and together they read as a contradiction.
   *
   * The file's `ano` column is the right source because it is the only one that CANNOT disagree with the
   * content: any other (the filter, the chip) describes the intention, not what came out. In
   * `geo` the year comes as "2024 (parcial)", hence extracting the 4 digits instead of converting the
   * whole cell. A subject with no `ano` column (qualidade) falls to the fallbacks below.
   */
  function periodoDosDados(headers, rows) {
    const i = headers.indexOf('ano');
    if (i < 0) return null;
    let min = Infinity, max = -Infinity;
    for (const r of rows) {                       // loop, not Math.min(...years): the
      const m = /\d{4}/.exec(String(r[i] ?? ''));  // spread version blows the stack on
      if (!m) continue;                            // large files (a município can exceed 10k)
      const y = Number(m[0]);
      if (y < min) min = y;
      if (y > max) max = y;
    }
    if (!isFinite(min)) return null;
    return min === max ? String(min) : `${min}-${max}`;
  }

  /**
   * BUILDS the file and returns a descriptor — without downloading anything.
   *
   * The `baixar()` returned here writes the ALREADY-BUILT CSV, byte by byte. That is on purpose: the
   * confirmation window shows these same numbers, and rebuilding at "Baixar" time
   * would open the door to the screen saying one thing and the file bringing another — the opposite of what
   * the confirmation exists to guarantee.
   *
   * Returns `null` when there is nothing to download, with `motivo` saying why: a banco not yet
   * released has no rows, and a view may yield zero rows under the current recorte.
   */
  window.prepareTableCSV = function (ctx) {
    const banco = window.bancoById ? window.bancoById(ctx.database) : null;
    // Only live bancos hold real rows; soon bancos have nothing to export.
    if (!banco || banco.status !== 'live') {
      console.warn('[csv] banco not available for export:', ctx.database);
      return { erro: true, motivo: 'banco-indisponivel', banco: banco ? banco.short : ctx.database };
    }
    const built = buildRows(ctx);
    // A view may say WHY it has nothing to give, when the generic reason would mislead.
    if (built && built.motivo) {
      return { erro: true, motivo: built.motivo, banco: banco.short };
    }
    if (!built || !built.rows.length) {
      console.warn('[csv] nothing to export for view', ctx.view);
      return { erro: true, motivo: 'sem-linhas', banco: banco.short };
    }
    // Order of preference: what the file ACTUALLY contains; then the filter's dates;
    // then the period chip already formatted on screen (normalizing the dash, which is not
    // a character for a file name); and only then "completo".
    const doChip = (ctx.summary && ctx.summary.period || '')
      .replace(/[–—]/g, '-').replace(/\s+/g, '');
    const period = periodoDosDados(built.headers, built.rows)
      || ((ctx.summary && ctx.summary.startDate)
            ? `${ctx.summary.startDate.slice(0,4)}-${(ctx.summary.endDate||'').slice(0,4)}`
            : null)
      || (/^\d{4}(-\d{4})?$/.test(doChip) ? doChip : null)
      || 'completo';
    const fname = `${banco.short.replace(/\s+/g,'_').toLowerCase()}_${built.subject}_${period}.csv`;
    const csv = toCSV(built.headers, built.rows);
    return {
      erro: false,
      arquivo: fname,
      banco: banco.short,
      assunto: ASSUNTO[built.subject] || built.subject,
      colunas: built.headers,
      // The units the quantities are in, when a column holds them (series_por_produto); the
      // other files name theirs in the header. Never the strip's units: no file follows them.
      ...(built.unidades ? { unidades: built.unidades } : {}),
      linhas: built.rows.length,
      // Size of the REAL file (the already-built string), not a per-row estimate.
      bytes: new Blob([csv]).size,
      baixar: () => download(fname, csv),
    };
  };

  // Direct entry — builds AND downloads, with no confirmation. Kept for whoever calls the export from
  // outside the window (and it is the path the exporter's tests exercise).
  window.exportActiveTableCSV = function (ctx) {
    const p = window.prepareTableCSV(ctx);
    if (!p || p.erro) return;
    p.baixar();
  };
})();
