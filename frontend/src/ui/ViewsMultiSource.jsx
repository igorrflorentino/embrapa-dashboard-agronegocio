// ViewsMultiSource.jsx — the four analytical multi-source perspectives.
// All read their cross-analytics producers from src/data/producers.js
// (window.tradeMirror / priceSpread / marketShare / exportCoefficient), through
// window.crossAnalysis, which also gives the detailed reference the same read. Each has its own
// agrupamento selector (and three a UF picker); the choice lives in main.jsx since v1.108.64, so
// the link and the reference carry it (`pick` / `onPick`, from MainScreen). Mounted without
// `onPick`, a view keeps the choice in its own state. Charts are reused as-is.

// window.crossAnalysis / window.useAnalysisSelection: the selection, its default and the read.
import './crossAnalysis.js';

// window.PartialSupportNote — names the years whose price rests on part of the value.
import './PartialSupportNote.jsx';

// window.sidraTable / window.sidraTablesOf — the names of the halves of the production.
import './sidraTables.js';

// Shared commodity selector (single-select; null = whole basket).
// Options come from the CROSSWALK catalog (/api/catalog) — each chip's `code` is
// the agrupamento_id SLUG the cross/* endpoints expect, NOT a PEVS product code.
// (Sourcing from window.PRODUCTS shipped PEVS codes, which the backend can't
// crosswalk, so every specific-commodity analysis came back empty.)
// `families` (optional) restricts the offered commodities to those PEVS unit
// families — the export-coefficient and price-spread views pass ['mass'], because
// only a pure-mass commodity is interpretable there. When set, the mixed "Todos os
// agrupamentos" option is dropped too (it spans families, so it is incompatible).
function CrossProductPicker({ value, onChange, families }) {
  const all = window.agrupamentoCatalog();
  const prods = families && families.length ? all.filter(p => families.includes(p.family)) : all;
  const allowBasket = !(families && families.length);
  return (
    <div className="pp-selector">
      <span className="pp-selector-label">Agrupamento</span>
      <div className="pp-chips">
        {allowBasket && (
          <button className={'pp-chip ' + (!value ? 'on' : '')}
            onClick={() => onChange(null)}
            style={!value ? { background: 'var(--embrapa-green)', borderColor: 'var(--embrapa-green)', color: '#fff' } : null}>
            Todos os agrupamentos
          </button>
        )}
        {prods.map(p => {
          const on = value === p.code;
          return (
            <button key={p.code}
              className={'pp-chip ' + (on ? 'on' : '')}
              onClick={() => onChange(p.code)}
              style={on ? { background: 'var(--embrapa-green)', borderColor: 'var(--embrapa-green)', color: '#fff' } : null}
              title={p.name}>
              {p.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const msNum = window.numBR, msPct = window.pctBR;
// A number WITH a unit, but only when the number exists: an absent value becomes the bare
// dash, with no prefix or suffix. Without this, `'US$ ' + msNum(null)` would give "US$ —/kg".
const msUnit = (v, pre = '', suf = '', d = 1) =>
  (Number.isFinite(v) ? pre + msNum(v, d) + suf : '—');
// A mass with `d` decimals, except that a mass above zero never reads as zero (the rule of
// v1.108.28, window.fmtPctSig's for a share): when `d` decimals round it to zero, it takes the
// decimals its first significant digit needs ("0,04", never "0,0"). A measured zero stays a zero.
// Measured on prod 2026-12-07: castanha-de-caju's extração over 1997–2025 is 16 t in GO, 17 t in
// AM and 43 t in CE, and the KPI of those recortes wrote "extração 0,0".
const msMassa = (v, d = 1) => {
  const txt = msNum(v, d);
  if (!Number.isFinite(v) || v === 0 || /[1-9]/.test(txt)) return txt;
  return msNum(v, Math.min(20, Math.ceil(-Math.log10(Math.abs(v)))));
};

// The trade sides an agrupamento LACKS, for the two perspectives that read both sides of the
// trade (Mercado mundial: MDIC ÷ UN Comtrade; Espelho comercial: MDIC × UN Comtrade), or null
// when nothing is known to be missing. Read from the catalog the chips come from (/api/catalog),
// which the server builds from the same catalog its readers take the codes from: with no code
// on one side the server answers an empty series (never the total of every produto, seam_cross),
// and until v1.108.73 the screen drew "—" and blank charts without saying what was missing
// (açaí and cupuaçu have NCM codes and no HS code). Only a flag that is explicitly false
// refuses: an entry not loaded yet, or the "Todos os agrupamentos" chip (`code` null), never.
function ladosAusentes(code) {
  if (!code) return null;
  const p = (window.agrupamentoCatalog() || []).find((o) => o.code === code);
  if (!p) return null;
  const falta = { mdic: p.hasCustoms === false, comtrade: p.hasComtrade === false };
  return falta.mdic || falta.comtrade ? falta : null;
}

// The refusal of those two perspectives, as the Coeficiente de exportação's: it names the side
// that is missing. `compara` is the perspective's sentence on what it compares, `ver` what the
// researcher gets back by choosing an agrupamento with codes in both sources.
function SemLadoComercial({ overline, titulo, falta, compara, ver }) {
  return (
    <div className="card subtle sem-lado-comercial">
      <window.SectionHeader overline={overline} title={titulo} />
      <p className="caption" style={{ padding: '16px 4px' }}>
        {falta.mdic && falta.comtrade ? (
          <>
            Este agrupamento não tem código de comércio exterior no cadastro de produtos: nenhum
            da <strong>NCM</strong> (MDIC) nem do <strong>Sistema Harmonizado</strong> (UN
            Comtrade).
          </>
        ) : falta.comtrade ? (
          <>
            Este agrupamento não tem código do <strong>Sistema Harmonizado</strong> (UN Comtrade)
            no cadastro de produtos, só da NCM (MDIC).
          </>
        ) : (
          <>
            Este agrupamento não tem código da <strong>NCM</strong> (MDIC) no cadastro de
            produtos, só do Sistema Harmonizado (UN Comtrade).
          </>
        )}{' '}
        {compara} Escolha um agrupamento com códigos nas duas fontes para ver {ver}.
      </p>
    </div>
  );
}
// An export coefficient (`coefPct`, already a percentage: pctBR's unit) with `d` decimals, through
// window.fmtPctPart (v1.108.53): one above zero never reads as zero, since below 1% it keeps the
// first significant digit (window.fmtPctSig's rule), and one short of 100% never reads as the
// whole (window.fmtPctCum's). From 100% on it is msPct, which separates the thousands: a
// coefficient may pass the whole (processed forms, re-exports, stock). A measured zero stays
// "0,0%". Measured on prod 2026-12-07: carvão vegetal's ranking read "0,0%" for five UFs above
// zero, from São Paulo (0,019%) down to Maranhão (0,0004%).
const msCoef = (v, d = 1) => (Number.isFinite(v) && v < 100
  ? window.fmtPctPart(v / 100, d) : msPct(v, d));
// The same rule on the map's tiles and in its legend's ranges, in the whole percentages the map
// writes (BrazilTileMap's `fmt`, which hands over the map's own formatter for the rest). The
// caption used to warn that a coefficient below 0,5% reads 0 there: carvão vegetal's map wrote 0
// on ten UFs above zero, Minas Gerais (0,08%) among them.
const coefNoMapa = (v, doMapa) => (Number.isFinite(v) && v < 100
  ? window.fmtPctPart(v / 100, 0).slice(0, -1) : doMapa(v));

// ── (1) Export coefficient ──────────────────────────────────────────────────

// The halves of the production and their names (v1.108.41). The server sends, per survey, the
// SIDRA tables in which the agrupamento has a production code (`sideTables`), and every text
// that names a half derives from them: the composition's series, title and legend, the map's
// caption, the KPI's "só …" and what a refused year or UF lacks. None is assumed any more: the
// PEVS half of carvão vegetal is the extração AND the silvicultura (3433 in the 289, 3455 in
// the 291), and soja and the other PAM-only agrupamentos have no PEVS half at all — the screen
// called the PEVS half "extração nativa" everywhere and printed "extração 0,0" for soja. Every
// table takes its name from the registry of the SIDRA table names (window.SIDRA_TABLES,
// sidraTables.js), which the "origem" filter reads too: one term per concept. Until v1.108.84
// the PAM's name was written here.
// Without the server's tables (an app from before them), the halves the screen always assumed.
const LADOS_PADRAO = { pevs: ['289'], pam: ['5457'] };
const METADES = [
  { lado: 'pevs', id: 'productionExtractive', pesquisa: 'PEVS', color: 'var(--viz-2)' },
  { lado: 'pam', id: 'productionCrop', pesquisa: 'PAM', color: 'var(--viz-6)' },
];
// The color of each table in the composition (v1.108.53): the extração (289) keeps the PEVS
// half's and the lavoura (5457) the PAM half's, so an agrupamento with one table per survey draws
// as before; the silvicultura (291) takes its own. Any other table takes its survey's.
const COR_DA_TABELA = { 289: 'var(--viz-2)', 291: 'var(--viz-3)', 5457: 'var(--viz-6)' };

// One table's name. A survey's token ('pevs'/'pam') arrives when a code of the agrupamento has
// rows in no table: the PAM has one table, so it is that table; the PEVS has two, and only the
// survey can be named (`real: false` keeps it out of "… na PEVS").
function nomeDaTabela(t, lado) {
  const origem = window.sidraTable('ibge_pevs', t);
  if (origem) return { label: origem.label, short: origem.short, real: true };
  if (t === 'pam' || lado === 'pam') {
    const [lavoura] = window.sidraTablesOf('ibge_pam');
    return { label: lavoura.label, short: lavoura.short, real: true };
  }
  if (t === 'pevs') return { label: 'PEVS', short: 'PEVS', real: false };
  return { label: `Tabela ${t}`, short: `tabela ${t}`, real: true };
}

// The halves the coefficient sums, each with the names of its tables — always at least one: a
// payload naming none falls back like one without the field — and the name of any table the
// server sends in `missing` (found through the side whose list holds it).
function metadesDaProducao(sideTables) {
  const lados = sideTables && METADES.some((m) => (sideTables[m.lado] || []).length)
    ? sideTables : LADOS_PADRAO;
  const ladoDe = (t) => METADES.map((m) => m.lado)
    .find((l) => (lados[l] || []).includes(String(t)));
  return {
    metades: METADES.filter((m) => (lados[m.lado] || []).length).map((m) => ({
      ...m,
      tabelas: lados[m.lado].map(String),
      nomes: lados[m.lado].map((t) => nomeDaTabela(t, m.lado)),
    })),
    nome: (t) => nomeDaTabela(t, ladoDe(t)),
  };
}

// "Extração vegetal (nativa)" → "extração vegetal (nativa)"; an acronym ("PEVS") stays.
const minuscula = (s) => (s.length > 1 && s[1] !== s[1].toUpperCase()
  ? s[0].toLowerCase() + s.slice(1) : s);
const quantidadeDa = (n) => `a quantidade da ${minuscula(n.label)}`;
// The series label ("Extração vegetal (nativa) e silvicultura (plantada)"), the short name for
// the KPI and the title ("extração e silvicultura"), and the table names with their article,
// for prose ("a extração vegetal (nativa)", "da silvicultura (plantada)").
const rotuloDa = (m) => window.listaComE(m.nomes.map((n, i) => (i ? minuscula(n.label) : n.label)));
const curtoDa = (m, artigo = '') => window.listaComE(m.nomes.map((n, i) => (i ? artigo : '') + n.short));
const reaisDa = (m, artigo) => window.listaComE(m.nomes.filter((n) => n.real)
  .map((n) => `${artigo} ${minuscula(n.label)}`));
const temReais = (m) => m.nomes.some((n) => n.real);
// "a extração vegetal (nativa) na PEVS", or just "a PEVS" when no table can be named.
const naPesquisa = (m) => (temReais(m)
  ? <>{reaisDa(m, 'a')} na <strong>{m.pesquisa}</strong></>
  : <>a <strong>{m.pesquisa}</strong></>);

// The composition's slices (v1.108.53): one per TABLE of the halves, the PEVS's before the PAM's,
// each with its table's name and color, its figure read from `productionByTable`. Carvão
// vegetal's PEVS half is its extração (289) and its silvicultura (291), drawn apart; an
// agrupamento with one table per survey gets the slices its halves were, in name, color and
// figure (the server sums a survey's only table as it sums the half, to the last bit). Without
// the field (a server before it) the slices are the halves, as before. `artigo` is the name the
// title writes after "vem da", which for a half of two tables carries the article of the second
// ("extração e da silvicultura").
function fatiasDaComposicao(metades, porTabela) {
  if (!porTabela) {
    return metades.map((m) => ({
      id: m.id, label: rotuloDa(m), color: m.color, curto: curtoDa(m), artigo: curtoDa(m, 'da '),
      valor: (u) => u[m.id],
    }));
  }
  return metades.flatMap((m) => m.tabelas.map((t, i) => ({
    id: `t${t}`, label: m.nomes[i].label, color: COR_DA_TABELA[t] || m.color,
    curto: m.nomes[i].short, artigo: m.nomes[i].short,
    valor: (u) => (u.productionByTable || {})[t] ?? null,
  })));
}

// The composition card's legend: how the halves add up, or that there is one.
function LegendaDaComposicao({ metades }) {
  if (metades.length > 1) {
    return (
      <>
        O IBGE mede cada metade numa pesquisa: {naPesquisa(metades[0])} e{' '}
        {naPesquisa(metades[1])}. As pesquisas são disjuntas, então somam sem duplicar. A
        alfândega <strong>não</strong> distingue as duas: o NCM da castanha de caju é
        &ldquo;com casca&rdquo;/&ldquo;sem casca&rdquo;, uma distinção de beneficiamento. Por
        isso o coeficiente acima é <strong>um só</strong>, sobre a soma — dividir as
        exportações inteiras por uma das metades responderia outra pergunta com o rótulo desta.
      </>
    );
  }
  const [m] = metades;
  const outra = METADES.find((o) => o.lado !== m.lado).pesquisa;
  const reais = m.nomes.filter((n) => n.real).length;
  return (
    <>
      Toda a produção que o coeficiente considera vem{' '}
      {temReais(m) ? <>{reaisDa(m, 'da')}, na <strong>{m.pesquisa}</strong></>
        : <>da <strong>{m.pesquisa}</strong></>}
      ; o agrupamento não tem código na <strong>{outra}</strong>.
      {reais > 1 && (
        <> As duas são disjuntas, então somam sem duplicar, e a alfândega não distingue uma da
          outra: por isso o coeficiente acima é <strong>um só</strong>, sobre a soma.</>
      )}
    </>
  );
}

// The map caption says what the coefficient sums only where there is a sum.
function SomaNoMapa({ metades }) {
  if (metades.length > 1) {
    return (
      <> — somando as <strong>duas</strong> pesquisas de produção, {naPesquisa(metades[0])} e{' '}
        {naPesquisa(metades[1])}, porque a alfândega não distingue as duas na saída</>
    );
  }
  const [m] = metades;
  if (m.nomes.filter((n) => n.real).length < 2) return null;
  return (
    <> — somando {reaisDa(m, 'a')}, as duas na <strong>{m.pesquisa}</strong>, porque a
      alfândega não distingue uma da outra na saída</>
  );
}

// "UF mais interna" needs a second UF in the ranking; without one, the sub says why
// (v1.108.41). "Concentrated in 1 UF" only when it is so: a recorte of one UF, or other UFs
// that produce but left the ranking — with an incomplete production, or below the floor — say
// that. "Incomplete production", not "out of the coefficient": a UF that exported nothing
// keeps an exact 0% and still leaves the ranking.
function semSegundaUF({ uf, nUfs, umNoRanking, fora, abaixo }) {
  if (uf) return 'recorte de 1 UF';
  if (!fora && !abaixo) return nUfs === 1 ? 'produção concentrada em 1 UF' : '—';
  const motivo = [fora && 'com a produção incompleta', abaixo && 'com produção pequena demais']
    .filter(Boolean).join(' ou ');
  return umNoRanking
    ? `1 UF no ranking · as outras ${motivo}`
    : `nenhuma UF no ranking · todas ${motivo}`;
}

// "UF mais exportadora" with nobody in the ranking (v1.108.41). A UF recorte weighs its UFs
// against the country's production (decided 2026-12-05), so the floor may leave none there, and
// the sub says why, as "UF mais interna" does. With nobody below the floor, a dash as before.
function semPrimeiraUF({ uf, fora, abaixo }) {
  if (!abaixo) return '—';
  const motivo = [fora && 'com a produção incompleta', 'com produção pequena demais']
    .filter(Boolean).join(' ou ');
  return uf ? `UF ${motivo}` : `nenhuma UF no ranking · todas ${motivo}`;
}

// The floor note's last sentence when the recorte's own coefficient falls below the floor too
// (decided 2026-12-05): [one UF, several].
const PISO_NO_RECORTE = [
  'O coeficiente desta UF também fica sem número no indicador, como no mapa do recorte Brasil.',
  'O coeficiente do recorte também fica sem número: a produção somada das UFs fica abaixo do '
    + 'mesmo piso.',
];

// The years out of the coefficient (v1.108.41). A code of the agrupamento brought no quantity
// for the year, and summing the rest would shrink the production: the coefficient would come
// out larger than it is. The server refuses the year (a gap in the series); this note says
// which years and what each one lacks, because nothing disappears silently. An agrupamento
// with NO code in a survey (carvão vegetal has no PAM) does not show here: it lacks nothing.
//
// In "Brasil" the cumulative figures end before such a year. A UF recorte takes the country's
// window (decided 2026-12-05), so its refused years may sit inside it, and "out of the
// cumulative" is not true of them: there the UF's own row is named, below, with its missing
// years. And a recorte refuses a year for one of two reasons, which `semOperacao` (the
// recorte's `noOperationYears`) tells apart. Where it exported, the coefficient would come out
// larger than it is. Where it has no operation registered, nothing exported over a published
// part above zero would be an exact 0%, so the year is refused only when what IBGE published
// sums to zero: the coefficient could be 0 ÷ 0.
function AnosForaDoCoeficiente({ anos, janela, nome, semOperacao, recorte }) {
  if (!anos || !anos.length) return null;
  const porTabela = new Map();
  anos.forEach(({ y, missing }) => (missing || []).forEach((t) => {
    porTabela.set(t, [...(porTabela.get(t) || []), y]);
  }));
  const partes = [...porTabela].map(([t, ys]) =>
    `${window.faixasAnosBR(ys)}, sem ${quantidadeDa(nome(t))}`);
  const um = anos.length === 1;
  const ficam = um ? 'Esse ano fica' : 'Esses anos ficam';
  const sem = new Set(semOperacao || []);
  const zeroDiv = recorte ? anos.map(({ y }) => y).filter((y) => sem.has(y)) : [];
  const maior = anos.map(({ y }) => y).filter((y) => !zeroDiv.includes(y));
  const MAIOR = 'o coeficiente sairia maior do que o real';
  const ZERO_DIV = 'o que o IBGE publicou soma zero, e o coeficiente pode ser 0 ÷ 0';
  let motivo;
  if (!zeroDiv.length) motivo = `, e ${MAIOR}.`;
  else if (!maior.length) motivo = `, ${ZERO_DIV}.`;
  else {
    motivo = `: em ${window.faixasAnosBR(maior)}, ${MAIOR}; em `
      + `${window.faixasAnosBR(zeroDiv)}, sem operação registrada, ${ZERO_DIV}.`;
  }
  let fim = '.';
  if (!recorte) {
    fim = janela ? ` e fora do acumulado (${janela.y0}–${janela.y1}).`
      : ', e sem ano completo não há acumulado.';
  }
  return (
    <p className="caption coef-anos-fora" style={{ padding: '10px 4px 2px' }}>
      <strong>{um ? 'Ano fora do coeficiente' : 'Anos fora do coeficiente'}:</strong>{' '}
      {partes.join('; ')}. Sem uma das quantidades que medem este agrupamento, a produção do
      ano fica incompleta{motivo} {ficam} como lacuna no gráfico{fim}
    </p>
  );
}

// Every UF recorte takes the country's years and window (v1.108.41, decided 2026-12-05): the
// series covers the years in which the country exported some code of the agrupamento, and each
// UF has the row it has in "Brasil". Before the first of those years a year has no customs row
// in the country, a missing code rather than a zero, and stays out of the series and of the
// cumulative figures (açaí: from 2018). One sentence says so, so that a series that starts in
// 2018 is read for what it is, and the recorte's figure is not taken for another than the
// map's. With no production over the window there is no coefficient, and it says that too.
// Under COMEX's single zero rule (data contract §3.9) the series also skips the years in which
// the country exported the agrupamento only under codes the Curadoria hid (`ocultos`, the
// server's `countryHiddenCodeYears`: carvão vegetal, 2008–2017), and one more sentence names them.
function AnosDoPais({ serie, janela, nacional, plural, ocultos }) {
  if (!serie || !serie.length) return null;
  const a = serie[0].y;
  const b = serie[serie.length - 1].y;
  const anos = 'os anos em que o país exportou algum código do agrupamento';
  const mesmo = plural
    ? 'cada UF do recorte tem aqui o mesmo coeficiente que no recorte Brasil'
    : 'o coeficiente desta UF é o mesmo que ela tem no recorte Brasil';
  let cobre;
  if (!janela) {
    cobre = `A série cobre ${anos}, de ${a} a ${b}, e sem ano completo no país não há acumulado.`;
  } else if (janela.y0 === a && janela.y1 === b) {
    cobre = `A série e o acumulado cobrem ${anos}, de ${a} a ${b}: ${mesmo}.`;
  } else {
    cobre = `A série cobre ${anos}, de ${a} a ${b}, e o acumulado, os anos completos no país `
      + `(${janela.y0}–${janela.y1}): ${mesmo}.`;
  }
  let semProducao = null;
  if (nacional.production === 0) {
    const exportou = nacional.exportV > 0;
    if (plural) {
      semProducao = exportou
        ? 'Nesse período as UFs do recorte exportaram, mas não produziram nada: sobre uma '
          + 'produção zero não há coeficiente.'
        : 'Nesse período as UFs do recorte não produziram nem exportaram nada: não há '
          + 'coeficiente.';
    } else {
      semProducao = exportou
        ? 'Nesse período esta UF exportou, mas não produziu nada: sobre uma produção zero '
          + 'não há coeficiente.'
        : 'Nesse período esta UF não produziu nem exportou nada: não há coeficiente.';
    }
  }
  let fora = null;
  if (ocultos && ocultos.length) {
    const um = ocultos.length === 1;
    fora = `Em ${window.faixasAnosBR(ocultos)} o país só exportou códigos do agrupamento que a `
      + `Curadoria ocultou, e ${um ? 'esse ano fica' : 'esses anos ficam'} `
      + 'fora da série.';
  }
  return (
    <p className="caption coef-anos-pais" style={{ padding: '10px 4px 2px' }}>
      {cobre}{fora ? ` ${fora}` : ''}{semProducao ? ` ${semProducao}` : ''}
    </p>
  );
}

// The years in which the recorte has no export row (v1.108.41, decided 2026-12-05): the
// source registers every operation, so the export is a measured zero, and the year is a point
// of the series like any other, inside the recorte's own span or before or after it. The
// phrase is the one the COMEX views use for a year with no row ("Nenhuma operação registrada
// em …"). Each year is 0% over a production above zero, a gap over a production of zero
// (0 ÷ 0), and refused where the production is incomplete and what IBGE published sums to
// zero, which `AnosForaDoCoeficiente` names. The server decides each point; this note reads
// `timeseries` and never re-derives it. "Brasil" has such years too under COMEX's single zero
// rule (data contract §3.9): a year of the agrupamento's period in which the country exported
// none of its codes (`recorte` false).
function AnosSemOperacao({ anos, serie, recusados, plural, recorte = true }) {
  if (!anos || !anos.length) return null;
  const v = new Map((serie || []).map((p) => [p.y, p.v]));
  const fora = new Set((recusados || []).map((p) => p.y));
  const zero = anos.filter((y) => v.get(y) === 0);
  const lacuna = anos.filter((y) => v.get(y) == null && !fora.has(y));
  const um = anos.length === 1;
  const quem = !recorte ? 'o país não exportou'
    : plural ? 'as UFs do recorte não exportaram' : 'esta UF não exportou';
  const partes = [];
  if (zero.length) {
    let quais = `em ${window.faixasAnosBR(zero)}`;
    if (zero.length === anos.length) quais = um ? 'desse ano' : 'desses anos';
    partes.push(`Zero dividido por uma produção acima de zero é zero: o coeficiente ${quais} `
      + 'é 0%.');
  }
  if (lacuna.length) {
    let quando = `Em ${window.faixasAnosBR(lacuna)}`;
    if (lacuna.length === anos.length) quando = um ? 'Nesse ano' : 'Nesses anos';
    const ficam = lacuna.length === 1 ? 'esse ano fica' : 'esses anos ficam';
    partes.push(`${quando} a produção também é zero, e 0 ÷ 0 não é coeficiente: ${ficam} como `
      + 'lacuna no gráfico.');
  }
  return (
    <p className="caption coef-sem-operacao" style={{ padding: '10px 4px 2px' }}>
      <strong>Nenhuma operação registrada em {window.faixasAnosBR(anos)}</strong>:{' '}
      {um ? 'nesse ano' : 'nesses anos'} {quem} nenhum código do agrupamento, e a exportação é
      zero.{partes.length ? ` ${partes.join(' ')}` : ''}
    </p>
  );
}

// The years in which the scope exported over a complete production of zero (v1.108.41,
// decided 2026-12-05). x ÷ 0 is no coefficient, so the year is a gap in the chart, and a gap is
// never silent: the note names the years. The server lists them
// (`exportsWithoutProductionYears`, 367 points in 52 UF recortes on prod, 4 of them operations
// of 0 kg); the view does not
// re-derive them.
function AnosExportacaoSemProducao({ anos, recorte, plural }) {
  if (!anos || !anos.length) return null;
  const um = anos.length === 1;
  let quem = 'o país exportou';
  let para = 'para ele';
  if (recorte) {
    quem = plural ? 'as UFs do recorte exportaram' : 'esta UF exportou';
    para = plural ? 'para elas' : 'para ela';
  }
  return (
    <p className="caption coef-sem-producao" style={{ padding: '10px 4px 2px' }}>
      <strong>Exportação sem produção em {window.faixasAnosBR(anos)}</strong>:{' '}
      {um ? 'nesse ano' : 'nesses anos'} {quem} algum código do agrupamento, mas a produção que
      o IBGE publicou {para} é zero. Exportação dividida por produção zero não é coeficiente:{' '}
      {um ? 'esse ano fica' : 'esses anos ficam'} como lacuna no gráfico.
    </p>
  );
}

// The years the guard of COMEX's single zero rule keeps as gaps (data contract §3.9, decided
// 2026-12-07): the scope exported the agrupamento only under codes the Curadoria hid. The source
// registered those operations, the pre-aggregated tables do not carry them, and a 0% would deny
// them, so the year is a gap, and a gap is never silent. The server lists the years
// (`hiddenCodeYears`): carvão vegetal 2008–2017 in "Brasil", every export under the hidden
// 44029000, and the years of the UFs that exported carvão only under it.
function AnosComCodigoIndisponivel({ anos, recorte, plural }) {
  if (!anos || !anos.length) return null;
  const um = anos.length === 1;
  let quem = 'o país só exportou';
  if (recorte) quem = plural ? 'as UFs do recorte só exportaram' : 'esta UF só exportou';
  return (
    <p className="caption coef-codigo-indisponivel" style={{ padding: '10px 4px 2px' }}>
      <strong>Exportação só em código oculto em {window.faixasAnosBR(anos)}</strong>:{' '}
      {um ? 'nesse ano' : 'nesses anos'} {quem} códigos do agrupamento que a Curadoria ocultou, e o
      painel não soma essas operações. Um zero as negaria:{' '}
      {um ? 'esse ano fica' : 'esses anos ficam'} como lacuna no gráfico.
    </p>
  );
}

// The UFs out of the coefficient (v1.108.41): the rule of the years, per UF. In a year of the
// cumulative window IBGE did not publish the quantity of a code of the agrupamento for the UF
// (SIDRA marks it '...', no data, not '-', zero), and summing the rest would shrink its
// production. The server refuses the UF's production and coefficient; the map paints it
// neutral, the ranking and the composition leave it out, and this note names it, with what is
// missing and in which years. One list per table: carvão vegetal has 11 UFs without the
// silvicultura and 2 without the native extraction.
//
// A UF that exported NOTHING keeps its coefficient (decided 2026-12-05): zero over any
// production is zero, so the server sends an exact 0% and refuses only the production. Those
// UFs are listed apart, with their own rule ("the coefficient would come out larger" is not
// true of them), and the map writes 0 on their tile. The server decides which is which
// (coefPct 0 or null) and the view does not re-derive it from exportV: an unknown weight, or a
// published part of zero, keeps the refusal there.
const REGRA_FORA = (
  <>Nesses anos o IBGE não publicou essa quantidade para a UF (sem dado, não zero), e somar só
    o resto encolheria a produção dela: o coeficiente sairia maior do que o real. Essas UFs
    ficam no mapa em cinza e fora do ranking e da composição.</>
);
const regraZero = (janela) => (
  <>Essas UFs não exportaram nada{janela ? ` em ${janela.y0}–${janela.y1}` : ''}, e zero
    dividido por qualquer produção é zero: o coeficiente delas é 0%, e o mapa mostra 0. O que
    fica de fora é a produção: nesses anos o IBGE não publicou essa quantidade para a UF (sem
    dado, não zero), e a soma do resto não seria a produção dela. Por isso essas UFs ficam fora
    do ranking e da composição.</>
);
// `recorte`: the country's sum, which closes the last list, is no figure of a recorte. A UF
// recorte takes the country's window (decided 2026-12-05), so its UFs show here with the rows
// they have in "Brasil", and the recorte's production is refused when one of them is listed.
function UFsForaDoCoeficiente({ byUf, nome, janela, recorte }) {
  const grupos = new Map();
  (byUf || []).forEach((u) => (u.missing || []).forEach(({ tabela, years }) => {
    const tipo = u.coefPct === 0 ? 'zero' : 'fora';
    const chave = `${tipo}|${tabela}`;
    if (!grupos.has(chave)) grupos.set(chave, { tipo, tabela, itens: [] });
    grupos.get(chave).itens.push(`${u.name} (${window.faixasAnosBR(years)})`);
  }));
  const lista = [...grupos.values()].sort((a, b) => (a.tipo === b.tipo
    ? String(a.tabela).localeCompare(String(b.tabela))
    : (a.tipo === 'fora' ? -1 : 1)));
  if (!lista.length) return null;
  return lista.map((g, i) => {
    // Each kind states its rule once, on its last list; the country's sum closes the last one.
    const ultimoDoTipo = !lista.slice(i + 1).some((o) => o.tipo === g.tipo);
    const regra = g.tipo === 'zero' ? regraZero(janela) : REGRA_FORA;
    return (
      <window.CollapsingNameList
        key={`${g.tipo}|${g.tabela}`}
        titulo={`${g.tipo === 'zero' ? 'Coeficiente 0% por UF' : 'Fora do coeficiente por UF'}, `
          + `sem ${quantidadeDa(nome(g.tabela))}`}
        itens={g.itens}
        substantivo="UFs"
        regra={ultimoDoTipo
          ? <>{regra}{i === lista.length - 1 && !recorte
            ? <> A produção do país soma o que o IBGE publicou em cada ano.</> : null}</>
          : null} />
    );
  });
}

function ViewExportCoef({ pick = null, onPick }) {
  const [sel, choose] = window.useAnalysisSelection(pick, onPick);
  // This view compares IBGE production MASS (PEVS + PAM, since v1.58.0) to COMEX weight, so
  // only a pure-mass commodity works.
  // Offer just those and default to the first COMPUTABLE one (window.crossAnalysis.effective;
  // the mixed "Todos os agrupamentos" is always incompatible here) — the user lands on a
  // working indicator, not a fallback note.
  const { ag: effProduct, uf } = window.crossAnalysis.effective('cross_export_coef', sel);
  const setProduct = (code) => choose({ ag: code });
  // Per-UF scoping ('' = Brasil), the same in-view control ViewPriceSpread uses.
  // NOT the global state filter: the cross-banco perspectives deliberately hide the
  // filter bar (they have no single-banco filter surface), so honouring it here would
  // narrow the map for a reason invisible on this screen. Both sides of the ratio —
  // IBGE production (PEVS + PAM) and COMEX exports — are scoped together server-side;
  // narrowing only production would divide a state's output by the whole country's exports.
  const setUf = (v) => choose({ uf: v || '' });
  // window.exportCoefficient(agrupamento, UFs), the call the detailed reference also makes.
  const data = window.crossAnalysis.read('cross_export_coef', sel);
  const comProducao = data.byUf.filter(u => u.production > 0);
  const nat = data.national || {};
  // The UFs of the payload's scope, which the server echoes (the selection while it has none).
  const estados = (data.states || []).length ? data.states : (uf ? [uf] : []);
  // Materiality floor over the production (window.materialityFloor, same rule as the
  // productivity ranking — the calibration is what differs, and the why is in
  // PRODUCAO_FLOOR). "UF mais exportadora" asks how much of what the state produces leaves
  // the country, and over 5 t of production that fraction is not a measure: Minas showed up at the
  // top of castanha-do-pará with 786,0% and 5 t, ahead of Pará with 52,0% and 208 mil t.
  // The base is the COUNTRY's production over the window (v1.108.41), not the sum of the rows:
  // a UF out of the coefficient has no production in its row, and without it the base would
  // shrink (1,89% in carvão vegetal). The server sends it in every scope (`countryProduction`,
  // "Brasil"'s `national.production`), because a UF recorte weighed its UFs against its own
  // production and kept every one, its coefficient with them, where the map leaves them out
  // (decided 2026-12-05: castanha-do-pará in MG, 825,58% over 5 t). The floor may then leave
  // nobody in a recorte (`allowEmpty`): its verdict is the map's. Without the field (a server
  // before it) the base is the scope's own production, as before.
  const temBaseDoPais = Number.isFinite(data.countryProduction);
  const piso = {
    ...window.PRODUCAO_FLOOR,
    base: temBaseDoPais ? data.countryProduction : nat.production,
    allowEmpty: temBaseDoPais && estados.length > 0,
  };
  const floor = window.materialityFloor(comProducao, 'production', piso);
  // The recorte's own coefficient is weighed the same way: below the floor it reads "—" with
  // the reason, as its UF does on the map of "Brasil". A 0% stays, as on the map: zero over any
  // base is zero, and the floor exists for a non-zero ratio over a small base.
  const recorteAbaixoDoPiso = estados.length > 0 && temBaseDoPais
    && Number.isFinite(nat.coefPct) && nat.coefPct !== 0
    && window.materialityFloor([{ production: nat.production }], 'production', piso)
      .dropped.length > 0;
  const ranked = floor.kept.slice().sort((a, b) => b.coefPct - a.coefPct);
  const comparavel = new Set(floor.kept.map(u => u.uf));
  const top = ranked[0], bottom = ranked[ranked.length - 1];
  // The UFs the country's production sums, those out of the coefficient included
  // (v1.108.41). Without the server's count (an app from before it), the UFs with production
  // in their row, as before.
  const nUfs = Number.isFinite(nat.ufs) ? nat.ufs : comProducao.length;
  // The halves this agrupamento has, named by their tables (v1.108.41), and the composition's
  // slices, one per table where the server splits the production by table (v1.108.53): the
  // chart draws them, and the KPI and the title count them. The legend and the map's caption
  // keep counting halves: they speak of what IBGE measures in each survey.
  const { metades, nome } = metadesDaProducao(data.sideTables);
  const fatias = fatiasDaComposicao(metades, 'productionByTable' in nat);
  const composicao = fatias.map((f) => ({ id: f.id, label: f.label, color: f.color }));
  // The 12 largest producers, so the stacked bar fits and still tells the story.
  const composicaoRows = comProducao.slice()
    .sort((a, b) => b.production - a.production)
    .slice(0, 12)
    .map((u) => ({ ...u, ...Object.fromEntries(fatias.map((f) => [f.id, f.valor(u)])) }));
  // A slice of zero is a measured zero, written 0 (carvão vegetal's silvicultura in AP), and one
  // above zero never reads 0 (msMassa).
  const subProducao = fatias.length > 1
    ? `${fatias.map((f) => `${f.curto} ${msMassa(f.valor(nat), 1)}`).join(' · ')} mil t`
    : `${nUfs} ${nUfs === 1 ? 'UF' : 'UFs'} · só ${fatias[0].curto}`;
  const tituloComposicao = fatias.length > 1
    ? window.listaComE(fatias.map((f, i) => `${i ? 'quanto' : 'Quanto'} vem da ${f.artigo}`))
    : `Toda a produção vem da ${fatias[0].artigo}`;
  // Two spans, never hardcoded ("1997–2024"). The chart covers the series; the KPI, the map,
  // the composition and the ranking are CUMULATIVE over `data.window`, which the server
  // chooses (v1.108.41): it stops before a year in which a production code of the
  // agrupamento has no quantity in the country, so it is no longer derivable from the series
  // once a year is refused. A UF recorte takes the country's series and window (decided
  // 2026-12-05).
  const coefYears = (data.timeseries || []).map(d => d.y);
  const serieSpan = coefYears.length ? `${coefYears[0]}–${coefYears[coefYears.length - 1]}` : '—';
  const coefWindow = data.window ? `${data.window.y0}–${data.window.y1}` : '—';
  // The sentence of the country's years speaks only of a payload that carries
  // `noOperationYears`: a server that has it applies the country's window to every recorte.
  const paisNoRecorte = estados.length > 0 && Array.isArray(data.noOperationYears);

  // The seam refuses with incompatible:true for TWO distinct reasons, and the researcher
  // needs to know which: 'familia' (kg ÷ m³ is not a fraction) and 'sem-ncm' (the agrupamento has no
  // customs correspondence, so there is no numerator). An honest pt-BR note in
  // place of "—%" with blank charts, which does not say whether data is missing or something broke.
  if (data.incompatible) {
    return (
      <>
        <CrossProductPicker value={effProduct} onChange={setProduct} families={['mass']} />
        <div className="card subtle">
          <window.SectionHeader overline="Orientação exportadora" title="Indicador indisponível para esta seleção" />
          {data.incompatibleReason === 'sem-ncm' ? (
            <p className="caption" style={{ padding: '16px 4px' }}>
              Este agrupamento não tem <strong>correspondência na NCM</strong> no
              cruzamento deste repositório, então não há peso exportado a comparar — o
              coeficiente não tem numerador. A produção do IBGE existe e aparece nas
              perspectivas de produção; o que falta é o lado aduaneiro. Escolha um
              agrupamento com correspondência no MDIC para ver o indicador.
            </p>
          ) : (
            <p className="caption" style={{ padding: '16px 4px' }}>
              O coeficiente de exportação compara <strong>massa produzida</strong> (IBGE, em mil t)
              com <strong>peso exportado</strong> (MDIC, em kg) — uma razão só faz sentido para
              agrupamentos de família <strong>massa</strong>. A seleção atual inclui agrupamento de
              volume (m³) ou que mistura famílias de unidade, para o qual a razão não é
              interpretável. Escolha um agrupamento de massa para ver o indicador.
            </p>
          )}
        </div>
      </>
    );
  }

  return (
    <>
      <CrossProductPicker value={effProduct} onChange={setProduct} families={['mass']} />
      <window.UfScopePicker value={uf} onChange={setUf} />
      <window.LoadErrorNote error={data.loadError} />

      <div className="kpi-row">
        <window.KpiCardSpark label={uf ? `Coeficiente · ${uf}` : 'Coeficiente nacional'}
          value={data.national.coefPct == null || recorteAbaixoDoPiso ? '—' : msCoef(data.national.coefPct)}
          sub={recorteAbaixoDoPiso
            ? `acumulado ${coefWindow} · produção pequena demais para a fração representar `
              + (estados.length > 1 ? 'o recorte' : 'a UF')
            : `acumulado ${coefWindow} · do produzido vai p/ exportação`} />
        <window.KpiCardSpark label="UF mais exportadora" value={top?.uf || '—'}
          sub={top ? `${msCoef(top.coefPct)} da produção` : semPrimeiraUF({
            uf,
            fora: data.byUf.filter((u) => (u.missing || []).length).length,
            abaixo: floor.dropped.length,
          })} />
        {ranked.length > 1
          ? <window.KpiCardSpark label="UF mais interna" value={bottom?.uf || '—'} sub={bottom?.coefPct == null ? '—' : `${msCoef(bottom.coefPct)} exportado`} />
          : <window.KpiCardSpark label="UF mais interna" value="—"
              sub={semSegundaUF({
                uf, nUfs, umNoRanking: ranked.length === 1,
                fora: data.byUf.filter((u) => (u.missing || []).length).length,
                abaixo: floor.dropped.length,
              })} />}
        {/* The TWO halves of the denominator. The composition is separable and is what the
            researcher wants to see; the RATIO is not — dividing all the exports by only
            one of the halves is exactly the defect this version fixes. */}
        {/* A production the server refuses (null: a recorte with an incomplete year in the
            window, which is the country's; its UF is named below) is a dash, never "— mil t",
            and the sub says why. */}
        <window.KpiCardSpark
          label="Produção considerada"
          value={Number.isFinite(nat.production) ? `${msMassa(nat.production, 0)} mil t` : '—'}
          sub={nat.production === null ? 'incompleta · falta uma das quantidades' : subProducao} />
      </div>

      {paisNoRecorte && (
        <AnosDoPais serie={data.timeseries} janela={data.window} nacional={nat}
          plural={estados.length > 1} ocultos={data.countryHiddenCodeYears} />
      )}
      <AnosSemOperacao anos={data.noOperationYears} serie={data.timeseries}
        recusados={data.incompleteYears} plural={estados.length > 1}
        recorte={estados.length > 0} />
      <AnosExportacaoSemProducao anos={data.exportsWithoutProductionYears}
        recorte={estados.length > 0} plural={estados.length > 1} />
      <AnosComCodigoIndisponivel anos={data.hiddenCodeYears}
        recorte={estados.length > 0} plural={estados.length > 1} />
      <AnosForaDoCoeficiente anos={data.incompleteYears} janela={data.window} nome={nome}
        semOperacao={data.noOperationYears} recorte={estados.length > 0} />
      <UFsForaDoCoeficiente byUf={data.byUf} nome={nome} janela={data.window}
        recorte={estados.length > 0} />

      <window.MaterialityFloorNote
        dropped={floor.dropped}
        valueKey="production"
        fmt={(v) => msMassa(v, v < 1 ? 3 : 1) + ' mil t'}
        floor={window.PRODUCAO_FLOOR}
        floorRel={Number.isFinite(floor.total) ? floor.total * window.PRODUCAO_FLOOR.minShare : null}
        titulo="Fora do ranking por produção"
        substantivo="UFs"
        base={piso.allowEmpty ? 'da produção do país' : 'da produção do recorte'}
        porque="produção pequena demais para a fração exportada representar o estado"
        segue={(floor.dropped.some((u) => u.coefPct === 0)
          ? 'Seguem no mapa em cinza, sem cor de intensidade. As que não exportaram nada '
            + 'aparecem com 0, porque zero dividido por qualquer produção é zero; as outras, '
            + 'sem número.'
          : 'Seguem no mapa em cinza, sem cor de intensidade.')
          + (recorteAbaixoDoPiso ? ` ${PISO_NO_RECORTE[estados.length > 1 ? 1 : 0]}` : '')} />

      <div className="card">
        <window.SectionHeader overline="Orientação exportadora · por UF" title="Quanto da produção de cada estado vai para fora"
          action={<span className="caption">% exportado · IBGE × MDIC</span>} />
        {/* The UFs below the floor stay in the grid, with no intensity colour: `null` falls
            on index -1 of the quantile and paints neutral. Without that, the 786% of a UF with 5 t
            dominated the scale and flattened all the others into a single band.
            A 0% stays, below the floor or with an incomplete production (decided 2026-12-05):
            zero over any base is zero, while the floor exists for a NON-zero ratio over a
            small base. The tile writes 0 on the same neutral fill, and "—" stays for what is
            no measurement: 0 ÷ 0 and a non-zero ratio below the floor. */}
        <window.BrazilTileMap
          data={data.byUf.map(u => ({
            ...u,
            coefPct: comparavel.has(u.uf) || u.coefPct === 0 ? u.coefPct : null,
          }))}
          valueKey="coefPct" label="% exportado" fmt={coefNoMapa} />
        <p className="caption" style={{ padding: '10px 4px 2px' }}>
          O coeficiente compara o <strong>peso exportado</strong> (MDIC) com a{' '}
          <strong>massa produzida</strong> (IBGE) dos mesmos produtos
          <SomaNoMapa metades={metades} />. Pode passar
          de <strong>100%</strong> quando o estado exporta formas processadas, reexporta
          ou usa estoque de anos anteriores — não é erro.
        </p>
      </div>

      <div className="card">
        <window.SectionHeader overline={uf ? `Coeficiente de ${uf} no tempo` : 'Coeficiente nacional no tempo'} title="Evolução da orientação exportadora"
          action={<span className="caption">{serieSpan} · IBGE × MDIC</span>} />
        <window.LineChart data={data.timeseries} valueKey="v" label="%" color="var(--embrapa-green)" height={260} />
      </div>

      <div className="card">
        <window.SectionHeader
          overline="Composição da produção · por UF"
          title={tituloComposicao}
          action={<span className="caption">mil t · acumulado {coefWindow}</span>} />
        <window.StackedBars rows={composicaoRows} series={composicao} labelKey="uf" label="mil t" />
        <p className="caption coef-composicao-legenda" style={{ padding: '10px 4px 2px' }}>
          <LegendaDaComposicao metades={metades} />
        </p>
      </div>

      <div className="card">
        <window.SectionHeader overline="Ranking · maior orientação exportadora" title="UFs por coeficiente"
          action={<span className="caption">acumulado {coefWindow}</span>} />
        <div className="pc-table-wrap">
          <table className="pc-table">
            <thead><tr><th>UF</th><th className="num">Produção (mil t)</th><th className="num">Exportado (mil t)</th><th className="num">Coeficiente</th></tr></thead>
            <tbody>
              {ranked.slice(0, 10).map(u => (
                <tr key={u.uf}>
                  <td>{u.name} <small style={{ color: 'var(--fg-3)' }}>{u.uf}</small></td>
                  <td className="num tnum">{msMassa(u.production, 1)}</td>
                  <td className="num tnum">{msMassa(u.exportV, 1)}</td>
                  <td className="num tnum" style={{ color: 'var(--embrapa-green-darker)', fontWeight: 600 }}>{msCoef(u.coefPct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

// ── (2) Brazil in the world market ─────────────────────────────────────
function ViewMarketShare({ pick = null, onPick }) {
  const [sel, choose] = window.useAnalysisSelection(pick, onPick);
  const { ag: product } = window.crossAnalysis.effective('cross_market_share', sel);
  const setProduct = (code) => choose({ ag: code });
  // window.marketShare(agrupamento), the call the detailed reference also makes.
  const data = window.crossAnalysis.read('cross_market_share', sel);
  const last = data.series[data.series.length - 1];
  const first = data.series[0];
  // The largest share among the years above zero, as in every "Pico histórico" (v1.108.23):
  // the old reduce named the first year of a series of zeros. No agrupamento reached that on
  // 2026-11-28, so here the rule guards by construction what the data happens to spare.
  const { peak, why: peakWhy } = window.peakOf(data.series, (d) => d.share);
  const shareTs = data.series.map(d => ({ y: d.y, v: d.share }));
  // The ranking of every agrupamento, which does not depend on the one chosen: it stays under
  // the refusal too.
  const porAgrupamento = (
    <div className="card">
      <window.SectionHeader overline="Participação por agrupamento · último ano" title="Onde o Brasil pesa mais no mundo" />
      <window.BarChart data={data.byProduct.slice(0, 10).map(p => ({ name: p.name, value: p.share }))} valueKey="value" color="var(--viz-1)" label="% do mundo" height={300} />
    </div>
  );
  const falta = ladosAusentes(product);
  if (falta) {
    return (
      <>
        <CrossProductPicker value={product} onChange={setProduct} />
        <SemLadoComercial overline="Participação no mercado mundial" titulo="Indicador indisponível para esta seleção"
          falta={falta} ver="a participação"
          compara="A participação divide a exportação brasileira, declarada ao MDIC, pela exportação mundial, registrada no UN Comtrade, e precisa dos dois lados." />
        {porAgrupamento}
      </>
    );
  }

  return (
    <>
      <CrossProductPicker value={product} onChange={setProduct} />
      <window.LoadErrorNote error={data.loadError} />

      <div className="kpi-row">
        <window.KpiCardSpark label="Participação atual" value={msPct(last?.share)} sub={`${last?.y ?? '—'} · do mercado mundial`} />
        <window.KpiCardSpark label="Pico histórico" value={msPct(peak?.share)} sub={peak ? `em ${peak.y}` : peakWhy} />
        {/* `(a || 0) - (b || 0)` fabricated the difference against an invented zero when
            one of the ends had no data — the same defect of v1.49.0 in a form the
            sweep does not cover (subtraction, not ratio). diffPresent refuses and becomes '—'. */}
        <window.KpiCardSpark label="Variação na janela" value={window.fmtSigned(window.diffPresent(last?.share, first?.share), 1, ' p.p.')} deltaPositive={window.deltaUp(window.diffPresent(last?.share, first?.share))} sub={`${first?.y ?? '—'}–${last?.y ?? '—'}`} />
        {/* The only dollar figures of the screen, so they carry the convention the reference
            names ("exportações em US$ bi nominais"): the dollars each year declared. And through
            msUnit, which writes "—" alone for an absent value, never "US$ — bi". */}
        <window.KpiCardSpark label="Exportação BR" value={msUnit(last?.br, 'US$ ', ' bi', 1)}
          sub={`mundo: ${msUnit(last?.world, 'US$ ', ' bi', 0)} · valores nominais`} />
      </div>

      <div className="card">
        <window.SectionHeader overline="Participação no mercado mundial" title="Fração brasileira da exportação global"
          action={<span className="caption">% · MDIC ÷ UN Comtrade</span>} />
        <window.LineChart data={shareTs} valueKey="v" label="% do mundo" color="var(--viz-1)" height={280} />
      </div>

      {porAgrupamento}
    </>
  );
}

// ── (3) Price: farm-gate vs. FOB ──────────────────────────────────────
function ViewPriceSpread({ pick = null, onPick }) {
  const [sel, choose] = window.useAnalysisSelection(pick, onPick);
  // Same mass-basis requirement as the export coefficient — offer only pure-mass
  // commodities and default to the first COMPUTABLE one (window.crossAnalysis.effective), so
  // the user opens on a real spread.
  const { ag: effProduct, uf } = window.crossAnalysis.effective('cross_price_spread', sel);
  const setProduct = (code) => choose({ ag: code });
  // Per-UF scoping ('' = Brasil). Both sides (the IBGE farm-gate, PEVS + PAM since v1.60.0,
  // and the COMEX FOB) honour it.
  const setUf = (v) => choose({ uf: v || '' });
  // window.priceSpread(agrupamento, UFs), the call the detailed reference also makes.
  const data = window.crossAnalysis.read('cross_price_spread', sel);

  // Same mass-basis requirement as the export coefficient: the gate price is
  // value ÷ mass, undefined for volume/mixed selections. The seam refuses with
  // incompatible:true — surface it honestly instead of empty charts + "—" KPIs.
  if (data.incompatible) {
    return (
      <>
        <CrossProductPicker value={effProduct} onChange={setProduct} families={['mass']} />
        <window.UfScopePicker value={uf} onChange={setUf} />
        <div className="card subtle">
          <window.SectionHeader overline="Diferença de preço" title="Indicador indisponível para esta seleção" />
          <p className="caption" style={{ padding: '16px 4px' }}>
            O preço na porteira deriva de <strong>valor ÷ massa</strong> (IBGE) e o preço FOB de
            <strong> valor ÷ peso</strong> (MDIC), em US$/kg — só interpretáveis para agrupamentos de
            família <strong>massa</strong>. A seleção atual inclui agrupamento de volume (m³) ou que
            mistura famílias de unidade. Escolha um agrupamento de massa para ver a diferença de preço.
          </p>
        </div>
      </>
    );
  }

  const last = data.series[data.series.length - 1];
  const markupTs = data.series.map(d => ({ y: d.y, v: d.markup }));
  const lineSeries = [
    { name: 'Preço de exportação (FOB)', color: 'var(--viz-3)', data: data.series.map(d => ({ y: d.y, v: d.fob })) },
    { name: 'Preço na porteira (produção)', color: 'var(--viz-2)', data: data.series.map(d => ({ y: d.y, v: d.gate })) },
  ];
  // Each price divides the value and the quantity of the SAME rows (v1.108.13), so a year
  // whose rows with both measures hold too little of the value says so, by side, as the
  // Perfil do produto does (window.PRICED_SHARE_MIN). No year falls below it today: no COMEX
  // row has a value without a weight, and no IBGE row a value without a quantity.
  const apoio = (parcela) => (window.pricedShareLow(parcela)
    ? ` · apoiado em ${window.fmtPctSig(parcela)} do valor`
    : '');
  const precoParcial = data.series.flatMap(d => {
    const lados = [
      d.fob != null && window.pricedShareLow(d.fobPricedShare) && `FOB ${window.fmtPctSig(d.fobPricedShare)}`,
      d.gate != null && window.pricedShareLow(d.gatePricedShare) && `porteira ${window.fmtPctSig(d.gatePricedShare)}`,
    ].filter(Boolean);
    return lados.length ? [`${d.y} (${lados.join(' · ')})`] : [];
  });
  // The years a UF's FOB price left the series because it stood on a trickle of exports
  // (v1.108.40, window.PRICE_SPREAD_FLOOR): the server cuts them and names them here. The
  // weight is TRUNCATED to one decimal of a tonne: rounding would print 99.959 kg as "100 t"
  // beside the rule that says "below 100 t".
  const fmtPeso = (kg) => {
    if (!Number.isFinite(kg)) return '—';
    if (kg < 1000) return `${msNum(Math.floor(kg), 0)} kg`;
    const t = Math.floor(kg / 100) / 10;
    return `${msNum(t, Number.isInteger(t) ? 0 : 1)} t`;
  };

  return (
    <>
      <CrossProductPicker value={effProduct} onChange={setProduct} families={['mass']} />
      <window.UfScopePicker value={uf} onChange={setUf} />
      <window.LoadErrorNote error={data.loadError} />

      <div className="kpi-row">
        {/* The four can arrive null since the backend stopped answering 0 to an
            undefined ratio (measures.py). Without the guard it would come out "US$ —/kg" and "×—" — a
            prefix and a suffix claiming a unit over a value that does not exist. */}
        <window.KpiCardSpark label="Preço FOB atual" value={msUnit(last?.fob, 'US$ ', '/kg', 2)}
          sub={`${last?.y ?? '—'} · no porto${last?.fob != null ? apoio(last.fobPricedShare) : ''}`} />
        <window.KpiCardSpark label="Preço na porteira" value={msUnit(last?.gate, 'US$ ', '/kg', 2)}
          sub={`na produção${last?.gate != null ? apoio(last.gatePricedShare) : ''}`} />
        <window.KpiCardSpark label="Multiplicador de preço" value={msUnit(last?.markup, '×', '', 1)} sub="FOB ÷ porteira" />
        <window.KpiCardSpark label="Diferença de preço" value={msUnit(last?.spread, 'US$ ', '/kg', 2)} sub="valor agregado entre porteira e porto" />
      </div>

      <div className="card">
        <window.SectionHeader overline="Porteira vs. porto · US$/kg nominais" title="Onde o valor é capturado"
          action={<span className="caption">IBGE × MDIC</span>} />
        <window.MultiLineChart series={lineSeries} valueKey="v" label="US$/kg nominais" height={300} trend showLegend={false} />
        <div className="pc-legend">
          {lineSeries.map(s => (
            <span key={s.name} className="pc-legend-item"><span className="pc-legend-dot" style={{ background: s.color }}></span>{s.name}</span>
          ))}
        </div>
        <window.NominalSeriesNote />
        <window.PartialSupportNote
          itens={precoParcial}
          substantivo="anos"
          base="do valor do ano"
          contexto={
            <>
              Nesses anos, parte do valor está em registros sem quantidade: no porto, embarques
              sem peso líquido; na porteira, produção sem quantidade em massa.
            </>
          } />
        <window.MaterialityFloorNote
          dropped={data.belowFloor || []}
          valueKey="weightKg"
          labelKey="y"
          fmt={fmtPeso}
          floor={window.PRICE_SPREAD_FLOOR}
          floorRel={null}
          titulo="Fora da comparação por peso exportado"
          substantivo="anos"
          cada="Cada um"
          base="do peso que o Brasil exportou do agrupamento no ano"
          porque="exportação pequena demais para o preço FOB representar a UF"
          segue="Esses anos saem do gráfico e dos indicadores." />
      </div>

      <div className="card">
        <window.SectionHeader overline="Multiplicador de preço no tempo" title="Quantas vezes o porto vale a porteira"
          action={<span className="caption">× · FOB ÷ porteira</span>} />
        <window.LineChart data={markupTs} valueKey="v" label="×" color="var(--embrapa-blue)" height={240} />
      </div>
    </>
  );
}

// ── (4) Espelho comercial ─────────────────────────────────────────────
function ViewMirror({ pick = null, onPick }) {
  const [sel, choose] = window.useAnalysisSelection(pick, onPick);
  const { ag: product } = window.crossAnalysis.effective('cross_mirror', sel);
  const setProduct = (code) => choose({ ag: code });
  // window.tradeMirror(agrupamento), the call the detailed reference also makes.
  const data = window.crossAnalysis.read('cross_mirror', sel);
  const last = data.series[data.series.length - 1];
  // meanPresent: a year with no data in BOTH sources arrives with v null and cannot enter the
  // mean as zero — it would pull the mean divergence down with years nobody measured.
  const avgDisc = window.meanPresent((data.discrepancy || []).map(d => d.v));
  // "Maior reporte" was the FIXED STRING "Parceiros", with the sub "tendem a registrar mais
  // que a origem". The tendency is real — measured in production 2026-09-08, the partners
  // report more in 18 of the 26 years —, but the card asserted it as if it had measured it
  // IN THIS selection, and the recent years right beside it contradicted it: in 2022, 2023 and 2024
  // the partners reported LESS. It now counts the comparable years of the active recorte.
  const comparaveis = (data.series || []).filter(d => d.partners != null && d.mdic != null);
  const anosParceirosMaior = comparaveis.filter(d => d.partners > d.mdic).length;
  const maiorReporte = !comparaveis.length
    ? { valor: '—', sub: 'sem ano comparável no recorte' }
    : anosParceirosMaior * 2 === comparaveis.length
      ? { valor: 'Empate', sub: `${anosParceirosMaior} de ${comparaveis.length} anos para cada lado` }
      : anosParceirosMaior * 2 > comparaveis.length
        ? { valor: 'Parceiros', sub: `reportam mais em ${anosParceirosMaior} de ${comparaveis.length} anos` }
        : { valor: 'MDIC · SECEX',
            sub: `reporta mais em ${comparaveis.length - anosParceirosMaior} de ${comparaveis.length} anos` };
  // Real series window (#25) — never the hardcoded "1997–2024". Derived from the
  // same series the KPIs above read, so it tracks the actual data span.
  const mirrorYears = (data?.series || []).map(d => d.y);
  const mirrorWindow = mirrorYears.length ? `${mirrorYears[0]}–${mirrorYears[mirrorYears.length - 1]}` : '—';
  const lineSeries = [
    { name: 'MDIC · SECEX', color: 'var(--viz-1)', data: data.series.map(d => ({ y: d.y, v: d.mdic })) },
    { name: 'UN Comtrade (Brasil)', color: 'var(--viz-3)', data: data.series.map(d => ({ y: d.y, v: d.comtrade })) },
    { name: 'Reportado pelos parceiros', color: 'var(--viz-9)', data: data.series.map(d => ({ y: d.y, v: d.partners })) },
  ];
  const falta = ladosAusentes(product);
  if (falta) {
    return (
      <>
        <CrossProductPicker value={product} onChange={setProduct} />
        <SemLadoComercial overline="A mesma exportação, três fontes" titulo="Comparação indisponível para esta seleção"
          falta={falta} ver="o espelho"
          compara="O espelho compara a exportação brasileira declarada ao MDIC com a registrada no UN Comtrade, e precisa dos dois lados." />
      </>
    );
  }

  return (
    <>
      <CrossProductPicker value={product} onChange={setProduct} />
      <window.LoadErrorNote error={data.loadError} />

      <div className="kpi-row">
        <window.KpiCardSpark label="Divergência média" value={msPct(avgDisc)} sub="entre MDIC e Comtrade" />
        <window.KpiCardSpark label="Maior reporte" value={maiorReporte.valor} sub={maiorReporte.sub} />
        <window.KpiCardSpark label="Exportação MDIC" value={msUnit(last?.mdic, 'US$ ', ' bi', 1)} sub={`${last?.y ?? '—'}`} />
        <window.KpiCardSpark label="Janela" value={mirrorWindow} sub="cobertura comparável" />
      </div>

      <div className="card">
        <window.SectionHeader overline="A mesma exportação, três fontes" title="MDIC × Comtrade × parceiros"
          action={<span className="caption">US$ bi nominais · MDIC × UN Comtrade</span>} />
        <window.MultiLineChart series={lineSeries} valueKey="v" label="US$ bi nominais" height={300} showLegend={false} />
        <div className="pc-legend">
          {lineSeries.map(s => (
            <span key={s.name} className="pc-legend-item"><span className="pc-legend-dot" style={{ background: s.color }}></span>{s.name}</span>
          ))}
        </div>
        <window.NominalSeriesNote />
      </div>

      <div className="card">
        <window.SectionHeader overline="Divergência no tempo" title="Quão distantes estão as fontes"
          action={<span className="caption">% · |MDIC − Comtrade| ÷ média</span>} />
        <window.LineChart data={data.discrepancy} valueKey="v" label="% divergência" color="var(--status-warn)" height={240} />
        <p className="caption" style={{ padding: '10px 2px 2px' }}>
          Divergências persistentes apontam diferenças de metodologia, defasagem de revisão ou cobertura — um diagnóstico que nenhuma fonte isolada revela.
        </p>
      </div>
    </>
  );
}

Object.assign(window, { CrossProductPicker, ViewExportCoef, ViewMarketShare, ViewPriceSpread, ViewMirror });
