// MonetaryNotes — three honest-labelling atoms for monetary series (ValueGapNote,
// NominalSeriesNote and HighInflationNote, the last one at the end of this header).
//
// ValueGapNote names the part of the window the chosen currency × correction cannot
// value. A SUM skips a NULL in silence: € sem correção only exists from 1999, COMEX
// starts in 1997, and a "1997–2026" total in euros was quietly a 1999–2026 total
// (v1.78.0). The server reports WHERE (`gap.years`), which of those years are missing
// only IN PART (`gap.partial` — the latest COMEX month, before its deflator index is
// ingested: measured 2026-09-13, every August 2026 row had no IPCA value), which MONTHS
// those are when it knows (`gap.months`, COMEX's month-level list — v1.79.0), the first
// and last year WITH value (`gap.valuedRange`, so the note can say WHY — v1.80.0), and how
// much trade that leaves out, measured in the declared US$ that never goes missing
// (`gap.share`, only where the reader can measure the selection). A value computed over a
// subset must say which — and must not call a missing month a missing year.
//
// The WHY, from what the note knows (and only then): € sem correção before 1999 is the
// euro's own birth; a corrected convention missing at the START of the history is an
// index series that does not reach that far (PAM/PPM have no IPCA in 1974–1979 — and
// IPCA is the first index offered for R$; the panel opens on Nominal since v1.88.0);
// missing at the END, an index not ingested yet.
//
// NominalSeriesNote says what a nominal series over many years is good for. The
// Multi-fonte and curated views have no conventions strip (they compare sources, not
// currencies), so nothing on screen claimed a correction — but "US$" alone over three
// decades invites reading a 1997 dollar as a 2025 one.
//
// The price base (v1.105.0): a corrected value is not "in today's money" — it is at the
// prices of ONE month, the latest of its index when the analytical base was built, and that
// month moves with every build. window.precosDe / cambioDe write the phrase from the
// server's `priceBase`; PriceBaseSkewNote says so when two values on one screen came back at
// two different months (a build between two reads). Deflating changes the unit; it adds no
// interest, and nothing here may suggest otherwise.

const _MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

// "1997–1998" for a run of years; "1997, 1999 e 2003" otherwise.
function _anos(years) {
  const ys = [...new Set(years)].sort((a, b) => a - b);
  if (ys.length === 1) return String(ys[0]);
  const seguidos = ys.every((y, i) => i === 0 || y === ys[i - 1] + 1);
  if (seguidos) return `${ys[0]}–${ys[ys.length - 1]}`;
  return window.listaComE(ys.map(String));
}

// "1997–2001, 2005 e 2010–2016": the runs of consecutive years. `_anos` spells out every year
// of a broken run, which suits a few discrete events (the currency reforms of ValueVolume) and
// turns a UF's missing years over a 29-year window into a wall of numbers (v1.108.41).
function _faixas(years) {
  const ys = [...new Set(years)].sort((a, b) => a - b);
  const faixas = [];
  ys.forEach((y) => {
    const ultima = faixas[faixas.length - 1];
    if (ultima && y === ultima[1] + 1) ultima[1] = y;
    else faixas.push([y, y]);
  });
  return window.listaComE(faixas.map(([a, b]) => (a === b ? String(a) : `${a}–${b}`)));
}

// A partial year, with its missing months when the server named them: "2026 (agosto)".
function _anoParcial(y, months) {
  const ms = months && months[String(y)];
  if (!Array.isArray(ms) || !ms.length) return String(y);
  return `${y} (${window.listaComE(ms.map((m) => _MESES[m - 1]).filter(Boolean))})`;
}

// ── The base month of a corrected value (v1.105.0) ──────────────────────────────────────────
// `pb` is the server's `priceBase`: { column, month: 'AAAA-MM', fxDate: 'AAAA-MM-DD' | null },
// or null. Mirrors webapi/price_base.py: the same words on both sides, because the server's
// label and this screen's sentence appear together.
const _PRECOS_SEM_MES = 'a preços do mês mais recente do índice';

// "outubro de 2026", or null without a known month.
window.mesBase = (pb) => {
  const m = pb && typeof pb.month === 'string' ? /^(\d{4})-(\d{2})/.exec(pb.month) : null;
  const nome = m ? _MESES[Number(m[2]) - 1] : null;
  return nome ? `${nome} de ${m[1]}` : null;
};

// "a preços de outubro de 2026". Without a known month the sentence stays true — every corrected
// value is at the prices of the latest month of its index —, it just does not name it.
window.precosDe = (pb) => {
  const mes = window.mesBase(pb);
  return mes ? `a preços de ${mes}` : _PRECOS_SEM_MES;
};

// "ao câmbio de 14/11/2026" — the PTAX day of a crossed column (Brazilian index under
// US$ or €). Without the day, "ao câmbio mais recente".
window.cambioDe = (pb) => {
  const d = pb && typeof pb.fxDate === 'string' ? /^(\d{4})-(\d{2})-(\d{2})/.exec(pb.fxDate) : null;
  return d ? `ao câmbio de ${d[3]}/${d[2]}/${d[1]}` : 'ao câmbio mais recente';
};

// ── What the value of a Cruzamento entre fontes series is (v1.108.42) ────────────────────────
// The Cruzamento does not follow the bar's convention: the server fixes that of each series (PEVS
// value in R$ corrected by IPCA; trade's, since v1.108.44, in US$ corrected by the US
// CPI — until then, in the declared US$). Until v1.108.42 the
// reference wrote the global convention, "Nominal", over the corrected series. These sentences
// come from the series' OWN response: `valueColumn`, the column the server read, and the month of
// `priceBase`. A null `priceBase` alone does NOT mean nominal: it is also that of a
// corrected series whose tables do not yet have the base-month columns, and calling it nominal would be the
// same error in reverse. The column is the inverse of window.valueColumnFor (seriesUtils.js).
const _INDICE_DA_COLUNA = { ipca: 'IPCA', igpm: 'IGP-M', igpdi: 'IGP-DI', cpi: 'CPI', hicp: 'HICP' };
const _MOEDA_DA_COLUNA = { brl: 'BRL', usd: 'USD', eur: 'EUR' };

// { currency: 'BRL', correction: 'IPCA' } for 'val_real_ipca_brl'; null for any other column.
window.convencaoDaColuna = (column) => {
  const m = typeof column === 'string' ? /^val_real_([a-z]+)_([a-z]+)$/.exec(column) : null;
  const correction = m ? _INDICE_DA_COLUNA[m[1]] : null;
  const currency = m ? _MOEDA_DA_COLUNA[m[2]] : null;
  return correction && currency ? { currency, correction } : null;
};

// The series is in the declared currency, with no correction: the server read a `val_yearfx_*` column.
window.serieNominal = (serie) => !!serie && typeof serie.valueColumn === 'string'
  && serie.valueColumn.startsWith('val_yearfx_');

// "corrigido pelo IPCA, a preços de outubro de 2026" · "valores nominais" · null (a
// quantity, a series that does not say its column, or one still on its way, which asserts nothing).
// Without the month, the index sentence stays true and does not name it (window.precosDe); a base
// of an unknown column says only the month.
window.correcaoDaSerie = (serie) => {
  if (!serie || serie.loading) return null;
  if (window.serieNominal(serie)) return 'valores nominais';
  const pb = serie.priceBase || null;
  const conv = window.convencaoDaColuna(serie.valueColumn || (pb && pb.column));
  if (conv) return `corrigido pelo ${conv.correction}, ${window.precosDe(pb)}`;
  return pb ? window.precosDe(pb) : null;
};

// "soma de 1997 a 2026" — the years that a multi-year total ACTUALLY sums (`sumRange`, the
// years with value in the convention; the ones it does not reach the gap note already names). null without a
// known period: the screen stays silent instead of inventing one.
window.periodoDaSoma = (range) => {
  if (!Array.isArray(range) || range.length !== 2) return null;
  const [a, b] = range.map((y) => (y == null ? NaN : Number(y)));
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return a === b ? `soma de ${a}` : `soma de ${a} a ${b}`;
};

const _DESTINO = { soma: 'da soma', somas: 'das somas', 'médias': 'das médias' };

// Why the convention has no value there — only what can be said from the facts at hand.
function _motivo({ inteiros, parciais, unit, correcao, valuedRange }) {
  const corrigida = correcao && correcao !== 'Nominal';
  const [primeiro, ultimo] = Array.isArray(valuedRange) ? valuedRange : [];
  if (!corrigida && unit === '€' && inteiros.length && inteiros.every((y) => y < 1999)) {
    return 'O euro só existe desde 1999, e a série sem correção não o converte para trás.';
  }
  if (!corrigida) return null;
  // NO year has a value: it is not a series that starts late nor a month missing at the end —
  // it is an index that has not been ingested yet. Without this sentence the warning says "sem valor em
  // 1974–2026" and keeps the reason quiet, which is precisely the only actionable one (an `embrapa ingest`).
  if (primeiro == null && ultimo == null) {
    return `A série do ${correcao} ainda não entrou na base — nenhum ano tem valor nesta convenção.`;
  }
  const antes = inteiros.filter((y) => primeiro != null && y < primeiro);
  const depois = parciais.length || inteiros.some((y) => ultimo != null && y > ultimo);
  if (antes.length && antes.length === inteiros.length && !parciais.length) {
    return `A série do ${correcao} não alcança ${antes.length === 1 ? 'esse ano' : 'esses anos'}.`;
  }
  if (depois && !antes.length) return `O ${correcao} desse período ainda não entrou na base.`;
  return null;
}

function ValueGapNote({ gap, unit, correcao, alvo = 'soma' }) {
  if (!gap || !Array.isArray(gap.years) || !gap.years.length) return null;
  const parciais = (gap.partial || []).filter((y) => gap.years.includes(y));
  const inteiros = gap.years.filter((y) => !parciais.includes(y));
  const motivo = _motivo({ inteiros, parciais, unit, correcao, valuedRange: gap.valuedRange });
  // Another correction, in the same currency, that reaches those years — the server ASKED the data
  // (v1.81.0): PAM/PPM in IPCA do not have 1974–1979, IGP-DI does.
  const alternativa = Array.isArray(gap.coveredBy) && gap.coveredBy.length && inteiros.length
    ? `${window.listaComE(gap.coveredBy)} ${gap.coveredBy.length > 1 ? 'alcançam' : 'alcança'} ${inteiros.length === 1 ? 'esse ano' : 'esses anos'}. `
    : '';
  const destino = _DESTINO[alvo] || _DESTINO.soma;
  // A small fraction with zero decimals becomes "0%", which reads as "não ficou nada de fora".
  const parte = typeof gap.share === 'number'
    ? ` — ${window.fmtPct(gap.share, gap.share < 0.1 ? 1 : 0)} do comércio do recorte, medido no US$ declarado`
    : '';
  // Who is left out: whole years, or only part of a year — never "o ano" when
  // a month was missing.
  const sujeito = parciais.length
    ? 'Isso fica'
    : inteiros.length === 1 ? 'Esse ano fica' : 'Esses anos ficam';
  const parcialTexto = parciais.length > 1 && !gap.months
    ? _anos(parciais)
    : window.listaComE(parciais.map((y) => _anoParcial(y, gap.months)));
  return (
    <p className="caption value-gap-note" style={{ marginTop: 8 }}>
      <strong>
        {inteiros.length > 0 && `Sem valor nesta convenção em ${_anos(inteiros)}.`}
        {inteiros.length > 0 && parciais.length > 0 && ' '}
        {parciais.length > 0 &&
          `${inteiros.length ? 'E parte' : 'Parte'} do comércio de ${parcialTexto} não tem valor nesta convenção.`}
      </strong>{' '}
      {motivo && `${motivo} `}
      {sujeito} fora {destino}{parte}.
      {alternativa && ` ${alternativa.trim()}`}
    </p>
  );
}

// The snapshot's gap is the WHOLE history; a screen shows a period. Keeps only the years
// inside [start, end] (dates or years — only the leading 4 digits are read), so a note
// never names a hole the screen is not showing. null when nothing is left.
window.windowValueGap = (gap, start, end) => {
  if (!gap || !Array.isArray(gap.years)) return null;
  const ano = (v) => (v == null || v === '' ? null : Number(String(v).slice(0, 4)));
  const y0 = ano(start);
  const y1 = ano(end);
  const dentro = (y) => (y0 == null || y >= y0) && (y1 == null || y <= y1);
  const years = gap.years.filter(dentro);
  if (!years.length) return null;
  return { ...gap, years, partial: (gap.partial || []).filter(dentro) };
};

// The same WHY, per year, for the "Variação acumulada" refusal (window.deltaTitle's
// `motivo`): (year) → a lowercase phrase, or null when the gap does not name that year or
// the facts do not settle the cause. `conv` is the active {currency, correction}.
window.valueGapMotivo = (gap, conv) => {
  if (!gap || !Array.isArray(gap.years) || !gap.years.length) return null;
  const correcao = conv && conv.correction;
  const corrigida = correcao && correcao !== 'Nominal';
  const [primeiro, ultimo] = Array.isArray(gap.valuedRange) ? gap.valuedRange : [];
  const parciais = gap.partial || [];
  return (y) => {
    if (!gap.years.includes(y)) return null;
    if (!corrigida) {
      return conv && conv.currency === 'EUR' && y < 1999 ? 'o euro só existe desde 1999' : null;
    }
    if (primeiro == null && ultimo == null) {
      return `a série do ${correcao} ainda não entrou na base`;
    }
    if (primeiro != null && y < primeiro) {
      const outras = Array.isArray(gap.coveredBy) && gap.coveredBy.length ? gap.coveredBy : null;
      return outras
        ? `a série do ${correcao} não alcança esse ano (${window.listaComE(outras.map((c) => `o ${c}`))} ${outras.length > 1 ? 'alcançam' : 'alcança'})`
        : `a série do ${correcao} não alcança esse ano`;
    }
    if (parciais.includes(y) || (ultimo != null && y > ultimo)) {
      return `o ${correcao} desse período ainda não entrou na base`;
    }
    return null;
  };
};

// ── A Cruzamento series with part of the value uncorrected (v1.108.44) ──────────────────────
// The Cruzamento compares years, and so it corrects each money series by the index of its
// own currency: trade in US$ by the US CPI. A COMEX month can arrive before that month's CPI,
// and Gold leaves the month's corrected value empty until the index comes in — the IPCA arrived after
// its COMEX month in five of the six months from May to October 2026. The year's sum skipped
// that month silently, and the year's point fell with it. The server says where, in the format of the snapshot's
// `valueGap` (ValueGapNote, above): the years (`years`), which of them have a corrected value in the rest
// of the year (`partial`), the first and last year with value (`valuedRange`, from which the reason comes)
// and, PER YEAR, how much of the declared value was left out (`shares`) — here each year is a point of the
// series, not the share of a sum. A sum over part of the year falls along with what is missing; a price
// does not fall, but rests only on the remainder — hence `preco`.
function SeriesValueGapNote({ nome, gap, correcao, preco = false }) {
  if (!gap || !Array.isArray(gap.years) || !gap.years.length) return null;
  const parciais = (gap.partial || []).filter((y) => gap.years.includes(y));
  const inteiros = gap.years.filter((y) => !parciais.includes(y));
  const motivo = _motivo({ inteiros, parciais, unit: null, correcao, valuedRange: gap.valuedRange });
  // fmtPctSig: a small share does not become "0,0%", which would read as nothing left out.
  const formata = window.fmtPctSig || window.fmtPct;
  const parcela = (y) => {
    const s = gap.shares && gap.shares[String(y)];
    return typeof s === 'number' ? formata(s) : null;
  };
  const partes = window.listaComE(parciais.map((y) => (parcela(y) ? `${parcela(y)} em ${y}` : String(y))));
  let fato;
  if (!parciais.length) {
    fato = `não há valor corrigido pelo ${correcao} em ${_anos(inteiros)}.`;
  } else if (!inteiros.length && parciais.length === 1) {
    const p = parcela(parciais[0]);
    fato = `${p ? `${p} do` : 'parte do'} valor declarado de ${parciais[0]} não tem correção pelo ${correcao}.`;
  } else if (!inteiros.length) {
    fato = `parte do valor declarado não tem correção pelo ${correcao}: ${partes}.`;
  } else {
    fato = `não há valor corrigido pelo ${correcao} em ${_anos(inteiros)}, e parte do valor `
      + `declarado não tem correção: ${partes}.`;
  }
  const umParcial = parciais.length === 1;
  let sobreParciais = null;
  if (parciais.length && preco) {
    sobreParciais = umParcial
      ? `o preço de ${parciais[0]} se apoia só no restante`
      : `os preços de ${_anos(parciais)} se apoiam só no restante`;
  } else if (parciais.length) {
    sobreParciais = umParcial
      ? `o valor de ${parciais[0]} soma só o restante`
      : `os valores de ${_anos(parciais)} somam só o restante`;
  }
  const sobreInteiros = inteiros.length ? `a série não tem ponto em ${_anos(inteiros)}` : null;
  const consequencia = [sobreInteiros, sobreParciais].filter(Boolean).join(', e ');
  return (
    <p className="caption series-value-gap-note" style={{ marginTop: 8 }}>
      <strong>{nome}:</strong> {fato}
      {motivo && ` ${motivo}`}
      {` ${consequencia.charAt(0).toUpperCase()}${consequencia.slice(1)}.`}
    </p>
  );
}

// ── Years of very high inflation ────────────────────────────────────────────────────────────
// The annual value of each product is corrected by the AVERAGE of the year's index (v1.103.0; before it was the
// December index, which underestimated the years up to 1994 by 1,1× to 3,5×). The average is the right
// estimator for a flow of uniform volume across the year, but IBGE publishes only the year's value:
// how it was distributed among the months is not known, and with double-digit monthly inflation that
// weighs. Measured in production 2026-10-21: from 1987 to 1994, in EVERY year, there were at least six
// months above 10% in IGP-DI (from 1995 to 2026: none, the monthly maximum is 5,8%). So the
// corrected values of the years up to 1994 are indicative — and the note exists so that nobody reads the
// corrected series of those years as a real trajectory
// (docs/audits/deflacao_indice_medio_2026-10-21.md).
//
// It only applies to R$ corrected by a Brazilian index: nominal has its own rule (the monetary
// reforms), and US$/€ only start in 1994/1999. `start` is the first year the screen
// shows, and MainScreen computes it, from the filtered series: an empty `startDate` means
// the whole coverage, not "não se sabe" (v1.104.2; until then the note vanished on the default screen).
// With no start at all, nothing is asserted.
const _CORRECOES_DO_REAL = ['IPCA', 'IGP-M', 'IGP-DI'];
const _ULTIMO_ANO_INFLACAO_ALTA = 1994;

window.inflacaoAltaNoPeriodo = (conv, start) => {
  if (!conv || conv.currency !== 'BRL' || !_CORRECOES_DO_REAL.includes(conv.correction)) return false;
  if (start == null || start === '') return false;
  const ano = Number(String(start).slice(0, 4));
  return Number.isFinite(ano) && ano <= _ULTIMO_ANO_INFLACAO_ALTA;
};

function HighInflationNote({ conventions, start }) {
  if (!window.inflacaoAltaNoPeriodo(conventions, start)) return null;
  return (
    <p className="caption high-inflation-note" style={{ marginTop: 8 }}>
      <strong>Valores corrigidos de anos até {_ULTIMO_ANO_INFLACAO_ALTA} são indicativos.</strong>{' '}
      A inflação era muito alta (de 1987 a 1994, mais de 10% ao mês em pelo menos seis meses de
      cada ano), e o valor anual é corrigido pela média do índice do ano, sem saber como ele se
      distribuiu entre os meses. Comparar esses anos com 1995 em diante pode distorcer.
    </p>
  );
}

// ── Two base months on one screen ───────────────────────────────────────────────────────────
// Every read of a screen comes from the same build, but the server keeps each for 10 minutes:
// one made before a build and another made after reach prices of different months — the
// snapshot, the cubes (by UF and by município) and a perspectiva's own reads. The note
// does not pick one of the months — it says they differ, and that the next read equalizes them. `bases` are
// `priceBase`s (null ignored); `database`/`conventions`, when given, add the snapshot's base
// to the comparison.
//
// `jaComparadas`: bases that ANOTHER warning on this same screen already compares with the snapshot — MainScreen's,
// with the applyFilters cubes. If they already diverge, that warning is on the screen and
// this one does not repeat it; if not, they enter the count along with this perspectiva's.
function _mesesNaTela(bases, database, conventions) {
  const doSnapshot = database && window.priceBaseFor ? window.priceBaseFor(database, conventions) : null;
  const meses = new Set();
  for (const pb of [doSnapshot, ...(bases || [])]) {
    if (window.mesBase(pb)) meses.add(pb.month.slice(0, 7));
  }
  // 'AAAA-MM' sorts like a date: the warning lists the months in order, not in the order of the reads.
  return [...meses].sort().map((m) => window.mesBase({ month: m }));
}

function PriceBaseSkewNote({ bases, jaComparadas, database, conventions }) {
  if (jaComparadas && _mesesNaTela(jaComparadas, database, conventions).length >= 2) return null;
  const meses = _mesesNaTela([...(jaComparadas || []), ...(bases || [])], database, conventions);
  if (meses.length < 2) return null;
  return (
    <p className="caption price-base-skew-note" style={{ marginTop: 8 }}>
      <strong>Valores desta tela a preços de meses diferentes: {window.listaComE(meses)}.</strong>{' '}
      A base analítica foi atualizada entre duas leituras. Recarregue a página em alguns minutos
      para ler tudo no mesmo mês.
    </p>
  );
}

function NominalSeriesNote() {
  return (
    <p className="caption nominal-series-note" style={{ padding: '10px 2px 2px' }}>
      Valores <strong>nominais</strong>, em dólar de cada ano: servem para comparar as séries
      entre si no mesmo ano, não para comparar anos distantes — um dólar de 1997 não vale
      um de hoje.
    </p>
  );
}

// The year list in pt-BR, shared so no screen writes its own ("1986, 1989 e 1994").
window.listaAnosBR = _anos;
window.faixasAnosBR = _faixas;
window.ValueGapNote = ValueGapNote;
window.SeriesValueGapNote = SeriesValueGapNote;
window.NominalSeriesNote = NominalSeriesNote;
window.HighInflationNote = HighInflationNote;
window.PriceBaseSkewNote = PriceBaseSkewNote;
