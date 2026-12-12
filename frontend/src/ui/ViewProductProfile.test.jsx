// ViewProductProfile.test.jsx — the profile of ONE product names its quantity by what the
// product counts, in the unit the quantity is shown in (v1.108.7).
//
// Until v1.108.7 every count on this screen read the convention's bare unit: "un" beside a
// herd, the eggs and the pineapples alike, a price "R$ 0,4 /un", and a ficha técnica whose
// "Unidade nativa" said "un (unidades)" for a product the source publishes in "Mil dúzias".
// Two more defects lived beside it and are locked here too:
//   * the price's denominator was the family's BASE unit (prod.unit), so with kg chosen in
//     the conventions a price computed per kg read "/t" — wrong by ×1000 in the label;
//   * a crop with no value in the window reached the stock cards, which called
//     formatCountQty whatever the family: ×1e6 instead of ×1e3, labelled "un".
//
// Since v1.108.10 the price divides the value and the quantity of the SAME rows (vPriced ÷
// qPriced), and a year whose price rests on less than 90% of its value says so; a describe
// locks it.
//
// Since v1.108.18 what a measure IS comes from the data (measure_kind), never from a missing
// value: soybean in 1974–1979 under IPCA was laid out as a herd, with a zero for every UF. The
// last describe locks the crop that stays a crop, the card that says why it has no value, and
// the absences that are no longer drawn as zeros.
//
// Unlike ViewProductProfile.cov.test.jsx, which stubs every helper to drive branches, this
// file runs the REAL unit modules (data.js, MetricConventions.jsx, UnitFamily.jsx,
// countUnits.js, seriesUtils.js, CollapsingNameList.jsx), so the strings asserted are the
// ones the screen prints. Only the composed widgets, applyFilters and fetch are stubbed.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

let lineCharts;
let barCharts;

function stubWidgets(filtered) {
  window.applyFilters = () => filtered;
  window.bancoDim = () => ({ codeLabel: 'Código IBGE' });
  window.EmptyCard = ({ children }) => <div className="empty-card">{children}</div>;
  // NotApplicableNote with the real atom's rule (Atoms.jsx): nothing when every message is empty.
  window.NotApplicableNote = ({ note }) => {
    const msgs = note ? Object.values(note).filter(Boolean) : [];
    return msgs.length ? <div className="na-note">{msgs.join(' ')}</div> : null;
  };
  // The spark rides along as data: the real Sparkline draws an absent point as a zero.
  window.KpiCardSpark = ({ label, value, sub, spark }) => (
    <div className="kpi" data-spark={JSON.stringify(spark ?? null)}>
      <span className="kpi-label">{label}</span><span className="kpi-value">{value}</span>
      <span className="kpi-sub">{sub}</span>
    </div>
  );
  window.SectionHeader = ({ overline, title }) => (
    <div className="sh"><span className="sh-overline">{overline}</span><span className="sh-title">{title}</span></div>
  );
  window.LineChart = (props) => { lineCharts.push(props); return <div className="line-chart" />; };
  window.BarChart = (props) => { barCharts.push(props); return <div className="bar-chart" />; };
}

beforeEach(async () => {
  lineCharts = [];
  barCharts = [];
  await import('./data.js');               // UNIT_FAMILIES, unitToBase, fmtPct, fmtSigned
  await import('./seriesUtils.js');        // scalePresent, ratioPresent, deltaPct…
  await import('./MetricConventions.jsx'); // DEFAULT_CONVENTIONS, formatProductQty, *QtyMul
  await import('./UnitFamily.jsx');        // UnitFamilyTag, real
  await import('./ViewProductProfile.jsx'); // imports countUnits.js + RecorteNote.jsx itself
  // jsdom has no fetch; the UF ranking effect calls /api/product-uf.
  global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ uf: [] }) }));
});

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

// A convention with the strip's count (or mass) unit set; the default has neither key.
const conv = (units = {}) => ({
  ...window.DEFAULT_CONVENTIONS,
  units: { ...window.DEFAULT_CONVENTIONS.units, ...units },
});

// One product alone in the basket, with the series the serializer sends: `v` in mi of the
// currency, `q` in the family's internal scale (mil t · mi m³ · mi of ONE of the thing
// counted — Σ qty_base, the seed unit_family_conversions' to_base), and the priced pair
// `vPriced`/`qPriced` in those same scales: the value and the quantity of the rows that carry
// BOTH measures, which is what the price divides (v1.108.10).
// Every row of the IBGE products below carries both, so the pair is the whole year.
// `basketNarrows`: the basket applyFilters reports for one product of a banco that has more.
const inteiro = (ts) => ts.map((p) => ({ ...p, vPriced: p.v, qPriced: p.q }));
const profileOf = (product, series) => ({
  products: [product],
  selectedProducts: [product.code],
  basketNarrows: true,
  allProductTS: { [product.code]: series },
  productTS: { [product.code]: series },
  ufDataFull: [{ uf: 'MG', value: 1, real: true }],
  qualityByProduct: [],
  yearStart: series[0].y,
  yearEnd: series[series.length - 1].y,
});

const renderProfile = (product, series, c = conv(), database = 'ibge_ppm') => {
  stubWidgets(profileOf(product, series));
  return render(<window.ViewProductProfile summary={{}} database={database} conventions={c} />).container;
};
const kpiCard = (c, label) => [...c.querySelectorAll('.kpi')]
  .find((k) => k.querySelector('.kpi-label').textContent === label);
const kpi = (c, label) => {
  const card = kpiCard(c, label);
  return card ? card.querySelector('.kpi-value').textContent : undefined;
};
const kpiSub = (c, label) => {
  const card = kpiCard(c, label);
  return card ? card.querySelector('.kpi-sub').textContent : undefined;
};
const ficha = (c, termo) => {
  const dts = [...c.querySelectorAll('.pp-spec dt')];
  const dt = dts.find((d) => d.textContent === termo);
  return dt ? dt.nextElementSibling.textContent : undefined;
};
const titulos = (c) => [...c.querySelectorAll('.sh-title')].map((e) => e.textContent);
// Each printed string on its own: textContent glues neighbours ("R$ 0,4 /unParticipação"),
// and a regex word boundary never falls between two letters. The convention's bare unit is a
// string that ENDS in it ("234 un", "/un", "Contagem · un") or the old ficha "un (unidades)".
const impressos = (c) => [...c.querySelectorAll('.kpi-value, .kpi-label, .sh-title, .sh-overline, .pp-spec dd')]
  .map((e) => e.textContent.trim());
const UNIDADE_NUA = /(\s|\/)(un|cab)$|^un \(/;
const nuas = (c) => impressos(c).filter((t) => UNIDADE_NUA.test(t));

// PPM tabela 74: ovos de galinha, published in "Mil dúzias" (to_base 12.000 → ovos).
const OVOS = { code: '2685', name: 'Ovos de galinha', family: 'count', unit: 'un', measure_kind: 'flow', unit_native: 'Mil dúzias' };
const OVOS_TS = inteiro([{ y: 2022, v: 20000, q: 50000 }, { y: 2023, v: 24000, q: 60000 }]); // 60 bi ovos, R$ 24 bi
// PAM: abacaxi, published in "Mil frutos" (pam_count_unit_products) and carrying no measure_kind.
const ABACAXI = { code: '2696', name: 'Abacaxi', family: 'count', unit: 'un', unit_native: 'Mil frutos' };
const ABACAXI_TS = inteiro([{ y: 2022, v: 2800, q: 1400 }, { y: 2023, v: 3000, q: 1500 }]); // 1,5 bi frutos, R$ 3 bi
// PPM: the herd, a value-less stock in "Cabeças" — no row has a value, so no priced pair.
const BOVINO = { code: '2670', name: 'Bovino', family: 'count', unit: 'un', measure_kind: 'stock', unit_native: 'Cabeças' };
const BOVINO_TS = [{ y: 2022, v: 0, q: 230 }, { y: 2023, v: 0, q: 234 }];

describe('ViewProductProfile — a count is named by what the product counts', () => {
  it('ovos de galinha: the quantity in ovos, the price per ovo, the native unit as published', () => {
    const c = renderProfile(OVOS, OVOS_TS);
    expect(kpi(c, 'Quantidade · Contagem · ovos')).toBe('60.000.000.000 ovos');
    expect(kpi(c, 'Preço médio implícito')).toBe('R$ 0,4 /ovo'); // 24e9 ÷ 60e9
    expect(titulos(c)).toContain('R$ por ovo · 2022–2023');
    expect(titulos(c)).toContain('Ovos de galinha · quantidade (ovos)');
    expect(lineCharts.map((p) => p.label)).toEqual(expect.arrayContaining(['ovos', 'R$/ovo']));
    expect(ficha(c, 'Unidade nativa')).toBe('Mil dúzias');
    expect(nuas(c)).toEqual([]);
  });

  it('abacaxi: the quantity in frutos, the price per fruto, "Mil frutos" as the native unit', () => {
    const c = renderProfile(ABACAXI, ABACAXI_TS, conv(), 'ibge_pam');
    expect(kpi(c, 'Quantidade · Contagem · frutos')).toBe('1.500.000.000 frutos');
    expect(kpi(c, 'Preço médio implícito')).toBe('R$ 2 /fruto'); // 3e9 ÷ 1,5e9
    expect(titulos(c)).toContain('R$ por fruto · 2022–2023');
    expect(ficha(c, 'Unidade nativa')).toBe('Mil frutos');
    expect(nuas(c)).toEqual([]);
  });

  it('a herd: the efetivo, its peak and the ficha in cabeças', () => {
    const c = renderProfile(BOVINO, BOVINO_TS);
    expect(kpi(c, 'Efetivo · Contagem · cabeças')).toBe('234.000.000 cabeças');
    expect(kpi(c, 'Pico histórico')).toBe('234.000.000 cabeças');
    expect(titulos(c)).toContain('Bovino · efetivo (cabeças)');
    expect(ficha(c, 'Unidade nativa')).toBe('Cabeças');
    expect(ficha(c, 'Efetivo (2023)')).toBe('234.000.000 cabeças');
    expect(nuas(c)).toEqual([]);
  });

  it('the strip’s "cab" is worth one of the thing: the eggs still read ovos, never "cab"', () => {
    const c = renderProfile(OVOS, OVOS_TS, conv({ count: 'cab' }));
    expect(kpi(c, 'Quantidade · Contagem · ovos')).toBe('60.000.000.000 ovos');
    expect(kpi(c, 'Preço médio implícito')).toBe('R$ 0,4 /ovo');
  });

  it('a multiple the researcher picked (dz) keeps its label, and the number is in dúzias', () => {
    const c = renderProfile(OVOS, OVOS_TS, conv({ count: 'dz' }));
    expect(kpi(c, 'Quantidade · Contagem · dz')).toBe('5.000.000.000 dz'); // 60e9 ÷ 12
    expect(kpi(c, 'Preço médio implícito')).toBe('R$ 4,8 /dz');            // 24e9 ÷ 5e9
  });

  it('a count whose unit nobody named says so everywhere, and never wears another’s label', () => {
    const SEM = { code: 'X1', name: 'Contagem sem unidade', family: 'count', unit: 'un', measure_kind: 'flow', unit_native: 'Bichos' };
    const c = renderProfile(SEM, ABACAXI_TS);
    expect(kpi(c, 'Quantidade · Contagem · unidade não identificada')).toBe('1.500.000.000 unidade não identificada');
    expect(kpi(c, 'Preço médio implícito')).toBe('R$ 2 /unidade não identificada');
    expect(ficha(c, 'Unidade nativa')).toBe('unidade não identificada');
    // Under a multiple the number is in that multiple, and the screen still says it is unknown.
    cleanup();
    const dz = renderProfile(SEM, ABACAXI_TS, conv({ count: 'dz' }));
    expect(kpi(dz, 'Quantidade · Contagem · dz (unidade não identificada)'))
      .toBe('125.000.000 dz (unidade não identificada)'); // 1,5e9 ÷ 12
  });
});

describe('ViewProductProfile — the ficha técnica names the unit the source publishes (v1.108.19)', () => {
  // Until v1.108.19 a mass or a volume read "Unidade nativa: t (toneladas)" or "m³ (metros
  // cúbicos)": the family's BASE unit (prod.unit), whatever the source publishes. Measured on
  // prod 2026-11-27, the source's unit is a different one in 109 of the 243 mass and volume
  // products: kg in 55 COMEX ("QUILOGRAMA LIQUIDO"), 50 UN Comtrade ("Peso em quilogramas") and
  // 3 PPM ("Quilogramas"), and "Mil litros" in the PPM's milk. The products below and their
  // last two years are as the API serves them.
  const MANDIOCA = {
    code: '07141000', name: 'Raízes de mandioca, frescas, refrigeradas, congeladas ou secas',
    family: 'mass', unit: 't', unit_native: 'QUILOGRAMA LIQUIDO',
  };
  const MANDIOCA_TS = inteiro([{ y: 2025, v: 0.360454, q: 0.267598 }, { y: 2026, v: 0.326007, q: 0.243954 }]);
  const LEITE = { code: '2682', name: 'Leite', family: 'volume', unit: 'm³', measure_kind: 'flow', unit_native: 'Mil litros' };
  const LEITE_TS = inteiro([{ y: 2024, v: 87478.594, q: 35.722204 }, { y: 2025, v: 89486.968, q: 36.684313 }]);
  const MEL = { code: '2687', name: 'Mel de abelha', family: 'mass', unit: 't', measure_kind: 'flow', unit_native: 'Quilogramas' };
  const MEL_TS = inteiro([{ y: 2024, v: 1026.889, q: 68.235733 }, { y: 2025, v: 1216.929, q: 71.32902 }]);

  it('COMEX: MDIC publishes the mandioca in kg, and the quantity stays in the strip’s t', () => {
    const c = renderProfile(MANDIOCA, MANDIOCA_TS, conv(), 'mdic_comex');
    expect(ficha(c, 'Unidade nativa')).toBe('QUILOGRAMA LIQUIDO');
    expect(ficha(c, 'Família de unidade')).toBe('Massa');
    expect(kpi(c, 'Quantidade · Massa · t')).toBe('244 t'); // 0,243954 mil t
  });

  it('the native unit does not follow the strip: under kg the quantity changes, the ficha does not', () => {
    const c = renderProfile(MANDIOCA, MANDIOCA_TS, conv({ mass: 'kg' }), 'mdic_comex');
    expect(kpi(c, 'Quantidade · Massa · kg')).toBe('243.954 kg');
    expect(ficha(c, 'Unidade nativa')).toBe('QUILOGRAMA LIQUIDO');
  });

  it('PPM: the milk in "Mil litros" and the honey in "Quilogramas", as IBGE publishes them', () => {
    const leite = renderProfile(LEITE, LEITE_TS);
    expect(ficha(leite, 'Unidade nativa')).toBe('Mil litros');
    expect(kpi(leite, 'Quantidade · Volume · m³')).toBe('36.684.313 m³');
    cleanup();
    const mel = renderProfile(MEL, MEL_TS);
    expect(ficha(mel, 'Unidade nativa')).toBe('Quilogramas');
    expect(kpi(mel, 'Quantidade · Massa · t')).toBe('71.329 t');
  });

  it('a product served without a native unit shows the absence mark, never the family’s base', () => {
    const c = renderProfile({ ...MANDIOCA, unit_native: undefined }, MANDIOCA_TS, conv(), 'mdic_comex');
    expect(ficha(c, 'Unidade nativa')).toBe('—');
  });
});

describe('ViewProductProfile — a product whose unit family is unknown is drawn, and claims no unit (v1.108.19)', () => {
  // UN Comtrade, every reporter, measured on prod 2026-11-27: the rows of 440335 publish no
  // unit ("Sem unidade (N/A)"), so the API serves family 'desconhecida' and no quantity at all.
  // The registry has no such family, and the screen threw on its first lookup: "Cannot read
  // properties of undefined (reading 'long')" in place of the whole perspective.
  const TORAS = {
    code: '440335', name: 'Toras de Tiama, Mansonia, Ilomba, Dibetou, Limba e Azobé',
    family: 'desconhecida', unit: null, unit_native: 'Sem unidade (N/A)', tabela: 'hs',
  };
  const soValor = (y, v) => ({ y, v, q: null, vPriced: null, qPriced: null });
  const TORAS_TS = [soValor(2000, 0.003843248), soValor(2001, 0.020038311), soValor(2003, 0.559437),
    soValor(2004, 0.091174), soValor(2005, 0.283469727)];

  it('the ficha shows the source’s own words, and the family as not identified', () => {
    const c = renderProfile(TORAS, TORAS_TS, conv(), 'un_comtrade');
    expect(ficha(c, 'Unidade nativa')).toBe('Sem unidade (N/A)');
    expect(ficha(c, 'Família de unidade')).toBe('não identificada');
  });

  it('the quantity and the price have no number and borrow no unit: never "t"', () => {
    const c = renderProfile(TORAS, TORAS_TS, conv(), 'un_comtrade');
    expect(kpi(c, 'Quantidade · unidade não identificada')).toBe('—');
    expect(kpi(c, 'Preço médio implícito')).toBe('—');
    expect(titulos(c)).toContain('R$ por unidade não identificada · 2000–2005');
    expect(titulos(c)).toContain(`${TORAS.name} · quantidade (unidade não identificada)`);
    const rotulos = [...new Set(lineCharts.map((p) => p.label))];
    expect(rotulos).toEqual(expect.arrayContaining(['unidade não identificada', 'R$/unidade não identificada']));
    expect(rotulos).not.toContain('t');
    expect(rotulos).not.toContain('R$/t');
  });
});

describe('ViewProductProfile — mass and volume keep the strip’s unit, and the price follows it', () => {
  const SOJA = { code: '2713', name: 'Soja', family: 'mass', unit: 't', unit_native: 'Toneladas' };
  const SOJA_TS = inteiro([{ y: 2022, v: 280000, q: 140000 }, { y: 2023, v: 300000, q: 150000 }]); // 150 mi t, R$ 300 bi

  it('under t, the price is per t', () => {
    const c = renderProfile(SOJA, SOJA_TS, conv(), 'ibge_pam');
    expect(kpi(c, 'Preço médio implícito')).toBe('R$ 2.000 /t');
    expect(ficha(c, 'Unidade nativa')).toBe('Toneladas'); // SIDRA's own label (v1.108.19)
  });

  it('under kg, the price is per kg — it read "/t" over a number computed per kg', () => {
    const c = renderProfile(SOJA, SOJA_TS, conv({ mass: 'kg' }), 'ibge_pam');
    expect(kpi(c, 'Preço médio implícito')).toBe('R$ 2 /kg');
    expect(titulos(c)).toContain('R$ por kg · 2022–2023');
    expect(lineCharts.map((p) => p.label)).toContain('R$/kg');
  });

});

describe('ViewProductProfile — the price divides the value and the quantity of the SAME rows (v1.108.10)', () => {
  // UN Comtrade publishes rows with a value and no quantity in the product's unit: in another
  // unit, or none at all. The year's `v` adds them every one; the price must not. Measured on
  // prod: 200919 in 2002, Brazil as reporter, read US$ 69,906/t as v ÷ q, while the rows with
  // both measures give US$ 5,649/t and hold 8.08% of the year's value. The same shape, rounded:
  const SUCO = { code: '200919', name: 'Suco de laranja', family: 'mass', unit: 't', unit_native: 'kg' };
  const SUCO_TS = [
    { y: 2001, v: 500, q: 100, vPriced: 500, qPriced: 100 }, // every row priced
    { y: 2002, v: 1000, q: 20, vPriced: 100, qPriced: 20 },  // 10% of the value behind the price
  ];
  const precos = () => lineCharts.find((p) => p.label === 'R$/t').data.map((d) => d.v);
  const notaParcial = (c) => [...c.querySelectorAll('.caption')]
    .map((e) => e.textContent).find((t) => t.startsWith('Preço apoiado em parte do valor'));

  it('the KPI and the series divide vPriced by qPriced: R$ 5.000/t, never the R$ 50.000/t of v ÷ q', () => {
    const c = renderProfile(SUCO, SUCO_TS, conv(), 'un_comtrade');
    expect(kpi(c, 'Preço médio implícito')).toBe('R$ 5.000 /t');
    expect(precos()).toEqual([5000, 5000]);
  });

  it('a year whose price rests on less than 90% of its value is named, with its share', () => {
    const c = renderProfile(SUCO, SUCO_TS, conv(), 'un_comtrade');
    expect(kpiSub(c, 'Preço médio implícito')).toBe('valor ÷ quantidade · apoiado em 10,0% do valor');
    const nota = notaParcial(c);
    expect(nota).toContain('Preço apoiado em parte do valor: 2002 (10,0%).');
    expect(nota).not.toContain('2001');
  });

  it('at 90% nothing is named, and a year with a value and no priced row is a gap, never a zero', () => {
    const TS = [
      { y: 2001, v: 1000, q: 100, vPriced: 900, qPriced: 100 },    // exactly the threshold
      { y: 2002, v: 1000, q: null, vPriced: null, qPriced: null }, // a value, no quantity in t
    ];
    const c = renderProfile(SUCO, TS, conv(), 'un_comtrade');
    expect(precos()).toEqual([9000, null]);
    expect(kpi(c, 'Preço médio implícito')).toBe('—');
    expect(kpiSub(c, 'Preço médio implícito')).toBe('valor ÷ quantidade');
    expect(notaParcial(c)).toBeUndefined();
  });

  it('a tiny share keeps its first significant digit: 0,03%, never "0,0%"', () => {
    // 440310 in 2022, every reporter (prod, 2026-11-23): US$ 193 mi in the year, 0.03% of it
    // in rows with a quantity in m³. One decimal would say nothing stands behind the price.
    const MADEIRA = { code: '440310', name: 'Madeira tratada', family: 'volume', unit: 'm³', unit_native: 'm³' };
    const TS = [{ y: 2022, v: 193.3, q: 0.0035, vPriced: 0.058, qPriced: 0.0035 }];
    const c = renderProfile(MADEIRA, TS, conv(), 'un_comtrade');
    expect(kpiSub(c, 'Preço médio implícito')).toBe('valor ÷ quantidade · apoiado em 0,03% do valor');
    expect(notaParcial(c)).toContain('Preço apoiado em parte do valor: 2022 (0,03%).');
  });
});

describe('ViewProductProfile — a product with no value in the window is still what it is (v1.108.18)', () => {
  // Measured on prod 2026-11-27 (/api/snapshot?banco=ibge_pam&currency=BRL&correction=IPCA):
  // soybean, in mil t and mi R$. IPCA reaches PAM only from 1980, and the snapshot's valueGap
  // says so, naming the index that does reach 1974–1979.
  const SOJA = { code: '40124', name: 'Soja (em grão)', family: 'mass', unit: 't', unit_native: 'Toneladas', tabela: '5457' };
  const S1978 = { y: 1978, v: null, q: 9540.577, vPriced: null, qPriced: null };
  const S1979 = { y: 1979, v: null, q: 10240.306, vPriced: null, qPriced: null };
  const S1980 = { y: 1980, v: 33417.87, q: 15155.804, vPriced: 33417.87, qPriced: 15155.804 };
  const S1981 = { y: 1981, v: 31466.44, q: 15007.367, vPriced: 31466.44, qPriced: 15007.367 };
  const GAP = {
    years: [1974, 1975, 1976, 1977, 1978, 1979], partial: [], months: {}, share: null,
    valuedRange: [1980, 2025], coveredBy: ['IGP-DI'],
  };
  const IPCA = () => ({ ...conv(), currency: 'BRL', correction: 'IPCA' });
  const VALOR = 'Valor · BRL · IPCA';
  const POR_QUE = 'sem valor em 1979 nesta convenção — a série do IPCA não alcança esse ano (o IGP-DI alcança)';
  const rotulos = (c) => [...c.querySelectorAll('.kpi-label')].map((e) => e.textContent);
  const spark = (c, label) => JSON.parse(kpiCard(c, label).getAttribute('data-spark'));
  // `year` is the one year the reader ranks, as /api/product-uf returns it (v1.108.25).
  const ufRows = (rows, year = null) => {
    global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ uf: rows, year }) }));
  };
  const uf = (sigla, value) => ({ uf: sigla, name: sigla, region: 'S', value, q_mass: 3.5, q_vol: 0, q_count: 0 });

  beforeEach(() => { window.dataStore = { get: () => ({ valueGap: GAP }) }; });
  afterEach(() => { delete window.dataStore; });

  it('soybean in 1978–1979 under IPCA keeps the cards of a crop, in t — never the herd’s', () => {
    const c = renderProfile(SOJA, [S1978, S1979], IPCA(), 'ibge_pam');
    expect(rotulos(c)).toEqual([VALOR, 'Quantidade · Massa · t', 'Preço médio implícito', 'Participação na cesta']);
    expect(kpi(c, VALOR)).toBe('—');
    // The v1.108.7 lock, kept: the quantity in t, never multiplied as a count.
    expect(kpi(c, 'Quantidade · Massa · t')).toBe('10.240.306 t');
    expect(kpi(c, 'Preço médio implícito')).toBe('—');
    expect(ficha(c, 'Tipo de medida')).toBeUndefined();
    expect(ficha(c, 'Valor (1979)')).toBe('—');
    expect(titulos(c)).toContain('Onde Soja (em grão) é produzido');
    expect(titulos(c).filter((t) => /efetivo|criado/.test(t))).toEqual([]);
    expect(c.textContent).not.toContain('O efetivo dos rebanhos');
    expect(nuas(c)).toEqual([]);
  });

  it('the value card says WHY it has no number, and draws no line of zeros', () => {
    const c = renderProfile(SOJA, [S1978, S1979], IPCA(), 'ibge_pam');
    expect(kpiSub(c, VALOR)).toBe(POR_QUE);
    expect(spark(c, VALOR)).toEqual([]);
  });

  it('the value, price and share charts say there is no value, instead of an empty axis', () => {
    // The labels drawn, once each: the UF read re-renders the screen.
    const desenhados = () => [...new Set(lineCharts.map((p) => p.label))];
    const c = renderProfile(SOJA, [S1978, S1979], IPCA(), 'ibge_pam');
    // Only the quantity is drawn; the three value charts would be empty plots under "R$".
    expect(desenhados()).toEqual(['t']);
    const avisos = [...c.querySelectorAll('.caption')]
      .filter((e) => e.textContent === 'Nenhum ano de 1978–1979 tem valor nesta convenção.');
    expect(avisos).toHaveLength(3);
    // One year with a value is enough for the charts to draw it.
    cleanup();
    lineCharts = [];
    renderProfile(SOJA, [S1979, S1980], IPCA(), 'ibge_pam');
    expect(desenhados()).toEqual(['R$', 't', 'R$/t', '% da cesta']);
  });

  it('a value in the last year and none the year before: the variation is refused, with the reason', () => {
    const c = renderProfile(SOJA, [S1979, S1980], IPCA(), 'ibge_pam');
    expect(kpi(c, VALOR)).not.toBe('—');
    expect(kpiSub(c, VALOR)).toBe(`1980 vs. 1979 · ${POR_QUE}`);
  });

  it('a sparkline carries only the years that have the measure: an absence is not drawn as a zero', () => {
    const c = renderProfile(SOJA, [S1978, S1979, S1980, S1981], IPCA(), 'ibge_pam');
    expect(spark(c, VALOR).map((d) => d.y)).toEqual([1980, 1981]);
    expect(spark(c, 'Preço médio implícito').map((d) => d.y)).toEqual([1980, 1981]);
    expect(spark(c, 'Participação na cesta').map((d) => d.y)).toEqual([1980, 1981]);
    // The quantity exists in every year, and its line keeps all four.
    expect(spark(c, 'Quantidade · Massa · t').map((d) => d.y)).toEqual([1978, 1979, 1980, 1981]);
  });

  it('no UF has a value in the window: no bar of zero, and the card says the ranking is by value', async () => {
    // On main the crop read as a herd, ranked the UFs on q_count — 0 for a crop — and drew
    // "PR 0, RS 0" under "Onde Soja (em grão) é criado".
    ufRows([uf('PR', null), uf('RS', null)], 1979);
    const c = renderProfile(SOJA, [S1978, S1979], IPCA(), 'ibge_pam');
    await waitFor(() => expect(c.textContent)
      .toContain('Nenhuma UF tem valor nesta convenção em 1979, e o ranking é pelo valor.'));
    expect(barCharts).toEqual([]);
    expect(c.textContent).not.toContain('Sem dados por UF');
  });

  it('a UF with no value is left out of the bars and named, never a bar of zero', async () => {
    ufRows([uf('PR', 3000), uf('AC', null), uf('RS', 2000)], 1981);
    const c = renderProfile(SOJA, [S1980, S1981], IPCA(), 'ibge_pam');
    await waitFor(() => expect(barCharts.length).toBeGreaterThan(0));
    expect(barCharts[barCharts.length - 1].data.map((d) => d.uf)).toEqual(['PR', 'RS']);
    // One UF: the rule agrees in number, and names the year the reader ranks.
    expect(c.textContent).toContain(
      'Sem valor nesta convenção: AC. Não tem valor nesta convenção em 1981, por isso não entra no ranking por valor.');
  });
});

// ── A maximum of zeros is no maximum (v1.108.23) ──────────────────────────────────────────
// The herd's "Pico histórico" took the window's largest headcount starting from its first
// year, so a window of zeros named that year: codornas × AP, 2015–2024, read "0 cabeças em
// 2015". An empty window started from a fabricated `q: 0` with no year at all.
describe('ViewProductProfile — the Pico histórico is a year with a herd above zero (v1.108.23)', () => {
  const pico = (c) => ({ value: kpi(c, 'Pico histórico'), sub: kpiSub(c, 'Pico histórico') });
  const serie = (qs) => qs.map((q, i) => ({ y: 2015 + i, v: 0, q }));

  it('a herd of zero in every year: no peak is named, and the card says why', () => {
    expect(pico(renderProfile(BOVINO, serie([0, 0, 0])))).toEqual({ value: '—', sub: 'nenhum ano acima de zero' });
  });

  it('a window with no year of the series: no peak, and a different reason', () => {
    stubWidgets({ ...profileOf(BOVINO, BOVINO_TS), yearStart: 1950, yearEnd: 1960 });
    const c = render(<window.ViewProductProfile summary={{}} database="ibge_ppm" conventions={conv()} />).container;
    expect(pico(c)).toEqual({ value: '—', sub: 'sem dados na janela' });
  });

  it('zeros and absences are skipped, and a tie names the earliest year', () => {
    expect(pico(renderProfile(BOVINO, serie([0, null, 30, 30, 10]))))
      .toEqual({ value: '30.000.000 cabeças', sub: 'em 2017' });
  });
});

// ── A window with no year of the series names no year (v1.108.24) ─────────────────────────
// PPM begins in 1974. With the window at 1950–1960 the cards read "undefined vs. undefined"
// (Efetivo, Quantidade) and "sem valor em undefined nesta convenção" (Valor), and the ficha
// técnica "Efetivo ()" — measured 2026-11-28 on prod, bovino. They say what the Pico histórico
// already said there: "sem dados na janela".
describe('ViewProductProfile — a window with no year of the series names no year (v1.108.24)', () => {
  const fora = (product, series) => {
    stubWidgets({ ...profileOf(product, series), yearStart: 1950, yearEnd: 1960 });
    return render(<window.ViewProductProfile summary={{}} database="ibge_ppm" conventions={conv()} />).container;
  };
  const subDe = (c, prefixo) => [...c.querySelectorAll('.kpi')]
    .find((k) => k.querySelector('.kpi-label').textContent.startsWith(prefixo))
    .querySelector('.kpi-sub').textContent;
  const termos = (c) => [...c.querySelectorAll('.pp-spec dt')].map((e) => e.textContent);
  const impresso = (c) => [...c.querySelectorAll('.kpi-sub, .pp-spec dt, .pp-spec dd')]
    .map((e) => e.textContent).join(' | ');

  it('a herd: the Efetivo says "sem dados na janela", and the ficha names no year', () => {
    const c = fora(BOVINO, BOVINO_TS);
    expect(subDe(c, 'Efetivo')).toBe('sem dados na janela');
    expect(termos(c)).toContain('Efetivo');
    expect(ficha(c, 'Efetivo')).toBe('—');
    expect(impresso(c)).not.toMatch(/undefined|\(\)/);
  });

  it('a flow product: the Valor and the Quantidade say the same, and the ficha names no year', () => {
    const c = fora(OVOS, OVOS_TS);
    expect(subDe(c, 'Valor')).toBe('sem dados na janela');
    expect(subDe(c, 'Quantidade')).toBe('sem dados na janela');
    expect(termos(c)).toContain('Valor');
    expect(ficha(c, 'Valor')).toBe('—');
    expect(impresso(c)).not.toMatch(/undefined|\(\)/);
  });

  it('control: a window with years keeps the pair of years and the year in the ficha', () => {
    const c = renderProfile(OVOS, OVOS_TS);
    expect(subDe(c, 'Quantidade')).toBe('2023 vs. 2022');
    expect(termos(c)).toContain('Valor (2023)');
  });
});

// ── The ficha técnica's coverage is the product's record, not the window (v1.108.26) ──────
// "Cobertura temporal" printed the window: bovino in 1950–1960 said "Cobertura temporal:
// 1950–1960", and the PPM begins in 1974 (measured 2026-11-28 on prod). It now names the years
// the source has a record of the product over its whole history — a measured zero included, a
// year with no measure at all left out — with a partial last year marked.
describe('ViewProductProfile — the ficha’s coverage is the product’s record (v1.108.26)', () => {
  const cobertura = (c) => ficha(c, 'Cobertura temporal');
  afterEach(() => { delete window.dataStore; });

  it('bovino with the window at 1950–1960: the years of the series, not the window', () => {
    stubWidgets({ ...profileOf(BOVINO, BOVINO_TS), yearStart: 1950, yearEnd: 1960 });
    const c = render(<window.ViewProductProfile summary={{}} database="ibge_ppm" conventions={conv()} />).container;
    expect(cobertura(c)).toBe('2022–2023');
  });

  it('a window narrower than the series: still the whole record', () => {
    const SERIE = [{ y: 1974, v: 0, q: 90 }, { y: 2000, v: 0, q: 170 }, { y: 2024, v: 0, q: 238 }];
    stubWidgets({ ...profileOf(BOVINO, SERIE), yearStart: 2020, yearEnd: 2024 });
    const c = render(<window.ViewProductProfile summary={{}} database="ibge_ppm" conventions={conv()} />).container;
    expect(cobertura(c)).toBe('1974–2024');
  });

  it('a measured zero is a record; a year with no measure at all is not', () => {
    const c = renderProfile(OVOS, inteiro([
      { y: 2010, v: null, q: null },
      { y: 2011, v: 0, q: 0 },
      { y: 2012, v: 5, q: 3 },
      { y: 2013, v: null, q: null },
    ]));
    expect(cobertura(c)).toBe('2011–2012');
  });

  it('one year of record is one year; none is "—"', () => {
    expect(cobertura(renderProfile(OVOS, inteiro([{ y: 2023, v: 24000, q: 60000 }])))).toBe('2023');
    cleanup();
    expect(cobertura(renderProfile(OVOS, [{ y: 2023, v: null, q: null }]))).toBe('—');
  });

  it('a partial last year is marked, as the Visão geral marks it', () => {
    window.dataStore = { meta: () => ({ latest: { yearComplete: false, completeYear: 2022, monthsInLatestYear: 8 } }) };
    expect(cobertura(renderProfile(OVOS, OVOS_TS))).toBe('2022–2023 (parcial)');
  });
});

// ── A UF at zero is no bar of the ranking (v1.108.24) ─────────────────────────────────────
// The per-UF reader returns every UF of the selection, a zero included. Measured 2026-11-28 on
// prod: codornas × AP, 2015–2024, drew AP as a bar of 0 cabeças under "Onde Codornas é criado
// · 10 maiores". The UFs at zero are named under the chart instead.
describe('ViewProductProfile — a UF at zero is no bar of the ranking (v1.108.24)', () => {
  const lidas = (rows, year = null) => {
    global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ uf: rows, year }) }));
  };
  const herd = (sigla, q) => ({ uf: sigla, name: sigla, region: 'N', value: null, q_mass: 0, q_vol: 0, q_count: q });
  const flow = (sigla, value) => ({ uf: sigla, name: sigla, region: 'S', value, q_mass: 0, q_vol: 0, q_count: 2 });
  const barras = () => barCharts[barCharts.length - 1].data.map((d) => d.uf);

  it('codornas × AP: no UF has a head — no bar, and the card says so and names the UF', async () => {
    lidas([herd('AP', 0)], 2024);
    const CODORNAS = { ...BOVINO, code: '2680', name: 'Codornas' };
    const c = renderProfile(CODORNAS, [{ y: 2023, v: 0, q: 0 }, { y: 2024, v: 0, q: 0 }]);
    await waitFor(() => expect(c.textContent).toContain('Nenhuma UF registra cabeças em 2024, e o ranking é pelo efetivo.'));
    expect(barCharts).toEqual([]);
    expect(c.textContent).toContain('Sem cabeças em 2024: AP. A fonte a registra com efetivo zero, por isso não entra no ranking.');
    expect(c.textContent).not.toContain('Sem dados por UF');
  });

  it('a herd: the UFs at zero leave the bars and are named; the largest herd leads', async () => {
    lidas([herd('RS', 0), herd('GO', 20), herd('SC', 0), herd('MT', 30)]);
    const c = renderProfile(BOVINO, BOVINO_TS);
    await waitFor(() => expect(barCharts.length).toBeGreaterThan(0));
    expect(barras()).toEqual(['MT', 'GO']);
    expect(c.textContent).toContain('Sem cabeças: RS, SC. A fonte as registra com efetivo zero, por isso não entram no ranking.');
  });

  it('a flow: a UF at value zero is no bar, and one with no value keeps its own list', async () => {
    lidas([flow('MT', 5), flow('RS', 0), flow('AC', null)]);
    const c = renderProfile(OVOS, OVOS_TS);
    await waitFor(() => expect(barCharts.length).toBeGreaterThan(0));
    expect(barras()).toEqual(['MT']);
    expect(c.textContent).toContain('Valor zero: RS. A fonte a registra com valor zero, por isso não entra no ranking.');
    expect(c.textContent).toContain('Sem valor nesta convenção: AC.');
  });

  it('control: every UF above zero draws as before, with no list under the chart', async () => {
    lidas([herd('GO', 20), herd('MT', 30)]);
    const c = renderProfile(BOVINO, BOVINO_TS);
    await waitFor(() => expect(barCharts.length).toBeGreaterThan(0));
    expect(barras()).toEqual(['MT', 'GO']);
    expect(c.textContent).not.toContain('Sem cabeças');
  });
});

// ── The UF ranking names the year it measures (v1.108.25) ─────────────────────────────────
// /api/product-uf sums ONE year, the latest of the period with data for the product, and the
// card named the period. Measured 2026-11-28 on prod: bovino, 2015–2024, read "Ranking de UFs
// criadoras · 2015–2024" over Mato Grosso's 32.853.368 cabeças, the 2024 herd alone.
describe('ViewProductProfile — the UF ranking names the year it measures (v1.108.25)', () => {
  const lido = (rows, year) => {
    global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ uf: rows, year }) }));
  };
  const herd = (sigla, q) => ({ uf: sigla, name: sigla, region: 'C', value: null, q_mass: 0, q_vol: 0, q_count: q });
  const JANELA = [{ y: 2015, v: 0, q: 215 }, { y: 2020, v: 0, q: 218 }, { y: 2024, v: 0, q: 238 }];
  const rotulo = (c) => [...c.querySelectorAll('.sh-overline')]
    .map((e) => e.textContent).find((t) => t.startsWith('Ranking de UFs'));
  afterEach(() => { delete window.dataStore; });

  it('bovino, 2015–2024: the card names 2024, the year the reader ranks, not the period', async () => {
    lido([herd('MT', 32853368), herd('GO', 24000000)], 2024);
    const c = renderProfile(BOVINO, JANELA);
    await waitFor(() => expect(barCharts.length).toBeGreaterThan(0));
    expect(rotulo(c)).toBe('Ranking de UFs criadoras · 2024');
  });

  it('a partial latest year is marked, as the Visão geral marks it', async () => {
    window.dataStore = { meta: () => ({ latest: { yearComplete: false, completeYear: 2023, monthsInLatestYear: 8 } }) };
    lido([herd('MT', 30)], 2024);
    const c = renderProfile(BOVINO, JANELA);
    await waitFor(() => expect(barCharts.length).toBeGreaterThan(0));
    expect(rotulo(c)).toBe('Ranking de UFs criadoras · 2024 (parcial)');
  });

  it('a reply with no year (a server older than the field): no year is written, never the period', async () => {
    lido([herd('RS', 0)], undefined);
    const c = renderProfile(BOVINO, JANELA);
    await waitFor(() => expect(c.textContent)
      .toContain('Nenhuma UF registra cabeças no ano mais recente do período, e o ranking é pelo efetivo.'));
    expect(rotulo(c)).toBe('Ranking de UFs criadoras');
    expect(c.textContent).toContain('Sem cabeças: RS.');
  });

  it('while the read is on its way, the card names no year yet', () => {
    global.fetch = vi.fn(() => new Promise(() => {}));
    const c = renderProfile(BOVINO, JANELA);
    expect(c.textContent).toContain('Carregando distribuição por UF…');
    expect(rotulo(c)).toBe('Ranking de UFs criadoras');
  });
});

// ── A window of one year says "O ano de", never "Nenhum ano de" ──────────────────────────────
// The sentences in place of an empty chart read "Nenhum ano de 2024 …" over a one-year window,
// as if 2024 held several years. The comparativos write theirs through the same helper
// (window.nenhumAnoDe), so a window of one year reads the same on every screen.
describe('ViewProductProfile — a window of one year says "O ano de" (nenhumAnoDe)', () => {
  const SOJA = { code: '40124', name: 'Soja (em grão)', family: 'mass', unit: 't', unit_native: 'Toneladas', tabela: '5457' };
  const CODORNAS = { code: '2680', name: 'Codornas', family: 'count', unit: 'un', measure_kind: 'stock', unit_native: 'Cabeças' };
  // The sentences drawn where a chart would be, once each: the UF read re-renders the screen.
  const frases = (c) => [...new Set([...c.querySelectorAll('p.caption')].map((e) => e.textContent)
    .filter((t) => /^(Nenhum ano|O ano) de /.test(t)))];

  it('no value in the convention', () => {
    // PAM under IPCA in 1979: the tonnage is there, the corrected value is not (IPCA starts in 1980).
    const c = renderProfile(SOJA, [{ y: 1979, v: null, q: 10240.306, vPriced: null, qPriced: null }],
      { ...conv(), currency: 'BRL', correction: 'IPCA' }, 'ibge_pam');
    expect(frases(c)).toEqual(['O ano de 1979 não tem valor nesta convenção.']);
  });

  it('no year of the series in the window', () => {
    stubWidgets({ ...profileOf(BOVINO, BOVINO_TS), yearStart: 1950, yearEnd: 1950 });
    const c = render(<window.ViewProductProfile summary={{}} database="ibge_ppm" conventions={conv()} />).container;
    expect(frases(c)).toEqual(['O ano de 1950 não tem dados de Bovino.']);
  });

  it('no herd above zero in the basket', () => {
    // Codornas × AP: 0 heads (measured on prod), and the basket is codornas alone.
    const c = renderProfile(CODORNAS, [{ y: 2024, v: 0, q: 0 }]);
    expect(frases(c)).toEqual(['O ano de 2024 não tem efetivo acima de zero na cesta, e sem efetivo não há participação.']);
  });

  it('control: a window of more than one year keeps "Nenhum ano de"', () => {
    stubWidgets({ ...profileOf(BOVINO, BOVINO_TS), yearStart: 1950, yearEnd: 1960 });
    const c = render(<window.ViewProductProfile summary={{}} database="ibge_ppm" conventions={conv()} />).container;
    expect(frases(c)).toEqual(['Nenhum ano de 1950–1960 tem dados de Bovino.']);
  });
});

// ── "Na cesta" only where there is a basket ──────────────────────────────────────────────────
// ES, import, no basket (measured 2026-12-12): the card read "Participação na cesta" over "118
// produtos na cesta", and 118 is the banco's codes, a basket nobody chose. With no basket, the
// share divides the product by the value (a herd's, by the efetivo) of every product of the
// selection in the year, and each text says so; the card counts, in the Concentração's words, the
// products with value above zero, the ones the total sums. With a basket, it stays "na cesta". The
// question is basketNarrows, which also holds in a banco with no UF grid (UN Comtrade).
describe('ViewProductProfile — "na cesta" only where a basket was chosen', () => {
  const ARROZ = { code: '10063021', name: 'Arroz', family: 'mass', unit: 't', unit_native: 'Quilogramas' };
  const MILHO = { code: '10059010', name: 'Milho', family: 'mass', unit: 't', unit_native: 'Quilogramas' };
  const CAJU = { code: '08013200', name: 'Castanha-de-caju', family: 'mass', unit: 't', unit_native: 'Quilogramas' };
  const ponto = (y, v, q) => ({ y, v, q, vPriced: v, qPriced: q });
  // 2025: the arroz 6 and the milho 4 of a total of 10; the caju at zero adds nothing.
  const SERIES = {
    [ARROZ.code]: [ponto(2024, 3, 2), ponto(2025, 6, 4)],
    [MILHO.code]: [ponto(2024, 5, 9), ponto(2025, 4, 8)],
    [CAJU.code]: [ponto(2024, 1, 1), ponto(2025, 0, 0)],
  };
  const tela = (extra = {}, database = 'mdic_comex') => {
    const series = extra.series || SERIES;
    stubWidgets({
      products: [ARROZ, MILHO, CAJU],
      selectedProducts: [ARROZ.code, MILHO.code, CAJU.code],
      allProductTS: series, productTS: series,
      ufDataFull: [{ uf: 'ES', value: 1, real: true }], qualityByProduct: [],
      yearStart: 2024, yearEnd: 2025,
      ...extra,
    });
    return render(<window.ViewProductProfile summary={{}} database={database} conventions={conv()} />).container;
  };
  const sobretitulos = (c) => [...c.querySelectorAll('.sh-overline')].map((e) => e.textContent);
  const desenhados = () => [...new Set(lineCharts.map((p) => p.label))];
  const frase = (c) => [...c.querySelectorAll('p.caption')].map((e) => e.textContent)
    .find((t) => /^(Nenhum ano|O ano) de /.test(t));

  it('with no basket nothing on the screen says "cesta", and each text names the value total', () => {
    const c = tela();
    expect(kpi(c, 'Participação no valor total')).toBe('60,0%');
    expect(kpiSub(c, 'Participação no valor total')).toBe('2 produtos com valor acima de zero em 2025');
    expect(sobretitulos(c)).toContain('Participação no valor total · % do valor de todos os produtos');
    expect(titulos(c)).toContain('Participação de Arroz no valor total');
    expect(desenhados()).toContain('% do valor total');
    expect(ficha(c, 'Participação no valor total')).toBe('60,0%');
    expect(c.textContent).not.toContain('cesta');
  });

  it('with a basket every one of them says "na cesta", as before', () => {
    const c = tela({ basketNarrows: true });
    expect(kpi(c, 'Participação na cesta')).toBe('60,0%');
    expect(kpiSub(c, 'Participação na cesta')).toBe('3 produtos na cesta');
    expect(sobretitulos(c)).toContain('Participação na cesta · % do valor total');
    expect(titulos(c)).toContain('Participação de Arroz na cesta');
    expect(desenhados()).toContain('% da cesta');
    expect(ficha(c, 'Participação na cesta')).toBe('60,0%');
    expect(c.textContent).not.toContain('valor total ·');
  });

  it('a basket in UN Comtrade, a banco with no UF grid, is a basket all the same', () => {
    const c = tela({ basketNarrows: true, basketActive: false, ufDataFull: [] }, 'un_comtrade');
    expect(kpiSub(c, 'Participação na cesta')).toBe('3 produtos na cesta');
  });

  it('the description the page shows above the cards never says "cesta"', async () => {
    // MainScreen writes the perspective's description (views.js) under the page title, basket or
    // not: "evolução da participação na cesta" there named a basket nobody chose (ES, import, no
    // basket, read on 2026-12-12). The share is of the recorte's total, which a basket narrows.
    await import('./views.js');
    const desc = window.viewById('product_profile').desc;
    expect(desc).toContain('evolução da participação no total do recorte');
    expect(desc).not.toMatch(/cesta/i);
  });

  it('the count is what the year’s total sums: one product above zero, or none', () => {
    const um = tela({
      series: { ...SERIES, [MILHO.code]: [ponto(2024, 5, 9), ponto(2025, 0, 0)] },
    });
    expect(kpiSub(um, 'Participação no valor total')).toBe('1 produto com valor acima de zero em 2025');
    cleanup();
    const zeros = [ponto(2024, 0, 1), ponto(2025, 0, 1)];
    const nenhum = tela({ series: { [ARROZ.code]: zeros, [MILHO.code]: zeros, [CAJU.code]: zeros } });
    expect(kpi(nenhum, 'Participação no valor total')).toBe('—');
    expect(kpiSub(nenhum, 'Participação no valor total')).toBe('nenhum produto com valor acima de zero em 2025');
    expect(frase(nenhum)).toBe('Nenhum ano de 2024–2025 tem valor total acima de zero, e sem valor não há '
      + 'participação.');
  });

  it('a window with no year of the series names no year: "sem dados na janela"', () => {
    const c = tela({ yearStart: 1950, yearEnd: 1960 });
    expect(kpiSub(c, 'Participação no valor total')).toBe('sem dados na janela');
  });

  describe('a herd, whose share is of the efetivo', () => {
    const SUINO = { code: '2675', name: 'Suíno - total', family: 'count', unit: 'un', measure_kind: 'stock', unit_native: 'Cabeças' };
    const rebanho = (extra = {}, ts = {}) => {
      const series = {
        [BOVINO.code]: BOVINO_TS,
        [SUINO.code]: [{ y: 2022, v: 0, q: 40 }, { y: 2023, v: 0, q: 42 }],
        // The eggs count too, and are no herd: the efetivo leaves them out.
        [OVOS.code]: OVOS_TS,
        ...ts,
      };
      stubWidgets({
        products: [BOVINO, SUINO, OVOS],
        selectedProducts: [BOVINO.code, SUINO.code, OVOS.code],
        allProductTS: series, productTS: series,
        ufDataFull: [{ uf: 'MG', value: 1, real: true }], qualityByProduct: [],
        yearStart: 2022, yearEnd: 2023,
        ...extra,
      });
      const c = render(<window.ViewProductProfile summary={{}} database="ibge_ppm" conventions={conv()} />).container;
      // The screen opens on the eggs, the one with a value; the herd is a click away.
      fireEvent.click([...c.querySelectorAll('.pp-chip')].find((b) => b.textContent === 'Bovino'));
      return c;
    };

    it('with no basket: the herds above zero, never the eggs, and no "cesta"', () => {
      const c = rebanho();
      expect(kpiSub(c, 'Participação no efetivo')).toBe('2 produtos com efetivo acima de zero em 2023');
      expect(sobretitulos(c)).toContain('Participação no efetivo · % do efetivo de todos os rebanhos');
      expect(c.textContent).not.toContain('cesta');
    });

    it('with a basket: "na cesta", as before', () => {
      const c = rebanho({ basketNarrows: true });
      expect(kpiSub(c, 'Participação no efetivo')).toBe('3 produtos na cesta');
      expect(sobretitulos(c)).toContain('Participação no efetivo · % do total da cesta');
    });

    it('no herd above zero in any year: the sentence names the total, not a basket', () => {
      const zero = [{ y: 2022, v: 0, q: 0 }, { y: 2023, v: 0, q: 0 }];
      const c = rebanho({}, { [BOVINO.code]: zero, [SUINO.code]: zero });
      expect(frase(c)).toBe('Nenhum ano de 2022–2023 tem efetivo total acima de zero, e sem efetivo não há '
        + 'participação.');
      expect(c.textContent).not.toContain('cesta');
    });
  });
});
