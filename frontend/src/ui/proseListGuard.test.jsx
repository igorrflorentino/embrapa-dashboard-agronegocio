// proseListGuard.test.jsx — the panel's one prose list (v1.108.48).
//
// "A", "A e B", "A, B e C". Until v1.108.48 four modules wrote this list, each with its own copy
// of the same three lines: window.listaComE (seriesUtils), _lista (MonetaryNotes), listaE (the
// multi-source views) and listaPt (geoDrill). Measured on main 6f672ec over 16 inputs (0, 1, 2,
// 3 and 7 items, numbers, an empty item, null and undefined items, a hole, a comma inside an
// item), the four wrote the same text every time, so folding them into one changes no sentence.
// What it changes is where a fix lands: written in one copy, a rule reached only that copy's
// screens.
//
// Two halves:
//  - a sweep: no module but seriesUtils.js builds the list itself. The pattern is the
//    construction all four copies used, every item but the last joined by ", ";
//  - each former caller writes its list THROUGH window.listaComE. The test swaps it for a marker
//    and finds the marker, with the items the caller gave it, in what the caller writes. A
//    private copy would write "a, b e c" and miss the marker.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';

// The REAL modules the lists live in. seriesUtils.js (window.listaComE) comes from
// vitest.setup.js, as in the app, where main.jsx loads it after MonetaryNotes and geoDrill.
import './MonetaryNotes.jsx';
import './MaterialityFloorNote.jsx';
// The real filter registry, whose table names (window.TABELA_OPTIONS) are the registry's
// (window.SIDRA_TABLES, which ViewsMultiSource.jsx imports itself): the export coefficient
// names its halves with them.
import './filtersSchema.js';
// The municípios a recorte covers are dataFilters' to decide (window.municipiosDoRecorte).
import './dataFilters.js';
import { recorteTerritorial } from './geoDrill.js';

const AQUI = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(AQUI, '..');

function fontes(dir) {
  const saida = [];
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) { saida.push(...fontes(caminho)); continue; }
    if (!/\.jsx?$/.test(nome) || /\.test\./.test(nome)) continue;
    saida.push(caminho);
  }
  return saida;
}

// Every item but the last joined by ", ": the first half of "a, b e c", in each of the four
// copies.
const MONTAGEM = /\.slice\(\s*0\s*,\s*-1\s*\)\s*\.join\(\s*(['"`]), \1\s*\)/g;

describe('one prose list: only seriesUtils.js builds "a, b e c"', () => {
  it('no other module builds it, and seriesUtils.js builds it once', () => {
    const achados = {};
    for (const f of fontes(SRC)) {
      const n = (readFileSync(f, 'utf8').match(MONTAGEM) || []).length;
      if (n) achados[relative(SRC, f).replace(/\\/g, '/')] = n;
    }
    expect(achados).toEqual({ 'ui/seriesUtils.js': 1 });
  });

  it('the one list writes 0, 1, 2, 3 and many items as before', () => {
    expect(window.listaComE([])).toBe('');
    expect(window.listaComE(['Pará'])).toBe('Pará');
    expect(window.listaComE(['Pará', 'Amazonas'])).toBe('Pará e Amazonas');
    expect(window.listaComE(['Pará', 'Amazonas', 'Acre'])).toBe('Pará, Amazonas e Acre');
    expect(window.listaComE(['Acre', 'Alagoas', 'Amapá', 'Amazonas', 'Bahia', 'Ceará', 'Pará']))
      .toBe('Acre, Alagoas, Amapá, Amazonas, Bahia, Ceará e Pará');
    expect(window.listaComE([1997, 1999, 2003])).toBe('1997, 1999 e 2003');
  });
});

// ── Each former caller, through the marker ───────────────────────────────────
const MARCA = (itens) => `«${itens.join('|')}»`;

describe('each former caller writes its list through window.listaComE', () => {
  let listaReal;
  beforeEach(() => { listaReal = window.listaComE; window.listaComE = MARCA; });
  afterEach(() => { window.listaComE = listaReal; cleanup(); });

  describe('MonetaryNotes writes its lists through window.listaComE', () => {
    it('the years one by one, and in runs', () => {
      // The currency reforms of Valor e volume, and the refused years of the export coefficient.
      expect(window.listaAnosBR([1986, 1989, 1990, 1993, 1994])).toBe('«1986|1989|1990|1993|1994»');
      expect(window.faixasAnosBR([1997, 1998, 1999, 2003, 2010])).toBe('«1997–1999|2003|2010»');
    });

    it('the corrections that reach a year, in the gap note and in the refused change', () => {
      const gap = { years: [1974, 1975], partial: [], valuedRange: [1980, 2025], coveredBy: ['IGP-DI', 'IGP-M'] };
      const { container } = render(<window.ValueGapNote gap={gap} unit="R$" correcao="IPCA" />);
      expect(container.textContent).toContain('«IGP-DI|IGP-M» alcançam esses anos.');
      expect(window.valueGapMotivo(gap, { currency: 'BRL', correction: 'IPCA' })(1974))
        .toBe('a série do IPCA não alcança esse ano («o IGP-DI|o IGP-M» alcançam)');
    });

    it('the months a partial year lacks, inside the list of partial years', () => {
      const gap = { years: [2026], partial: [2026], months: { 2026: [9, 10] }, valuedRange: [1997, 2026] };
      const { container } = render(<window.ValueGapNote gap={gap} unit="US$" correcao="CPI" />);
      expect(container.textContent).toContain('Parte do comércio de «2026 («setembro|outubro»)»');
    });

    it("the shares of a Cruzamento series' partial years", () => {
      const gap = {
        years: [2025, 2026], partial: [2025, 2026], shares: { 2025: 0.03, 2026: 0.12 }, valuedRange: [1997, 2026],
      };
      const { container } = render(
        <window.SeriesValueGapNote nome="Valor exportado (FOB) · COMEX" correcao="CPI" gap={gap} />,
      );
      expect(container.textContent).toContain('«3,0% em 2025|12,0% em 2026»');
    });

    it('the months of a screen read across a build', () => {
      const { container } = render(<window.PriceBaseSkewNote bases={[{ month: '2026-10' }, { month: '2026-09' }]} />);
      expect(container.textContent).toContain('a preços de meses diferentes: «setembro de 2026|outubro de 2026».');
    });
  });

  describe('geoDrill names the recorte through window.listaComE', () => {
    const linha = (cityCode, cityName, meso, micro, imed) => ({
      cityCode, cityName, uf: 'PA',
      meso: { code: meso[0], name: meso[1] },
      micro: { code: micro[0], name: micro[1] },
      intermediaria: { code: '1501', name: 'Belém' },
      imediata: { code: imed[0], name: imed[1] },
    });
    const MARAJO = ['1502', 'Marajó'];
    const METROPOLITANA = ['1503', 'Metropolitana de Belém'];
    // IBGE's own rows, from the production mesh (GET /api/geo-mesh), as recorteTerritorial.test.js.
    const MALHA = [
      linha('1501402', 'Belém', METROPOLITANA, ['15007', 'Belém'], ['150001', 'Belém']),
      linha('1501808', 'Breves', MARAJO, ['15005', 'Furos de Breves'], ['150020', 'Breves']),
      linha('1504505', 'Melgaço', MARAJO, ['15004', 'Portel'], ['150020', 'Breves']),
      linha('1507904', 'Soure', MARAJO, ['15006', 'Arari'], ['150021', 'Soure-Salvaterra']),
    ];

    it('the facets of one level, and the municípios', () => {
      const r = recorteTerritorial({ states: ['PA'], mesos: ['1502', '1503'], munis: ['1504505', '1501808'] }, MALHA);
      expect(r.longa).toBe('«Marajó|Metropolitana de Belém» (PA) · «Breves (PA)|Melgaço (PA)»');
    });
  });

  describe('the export coefficient names its halves through window.listaComE', () => {
    // Stubs for the widgets, as ViewsMultiSource.cov.test.jsx: the halves' names are what is
    // read, from the section titles, the composition's series and the captions.
    function stubWidgets() {
      window.LoadErrorNote = ({ error }) => (error ? <div className="load-err">{error}</div> : null);
      window.SectionHeader = ({ overline, title, action }) => (
        <div className="sh"><span>{overline}</span><h3>{title}</h3><span>{action}</span></div>
      );
      window.KpiCardSpark = ({ label, value, sub }) => (
        <div className="kpi" data-label={label}><span>{value}</span><span className="kpi-sub">{sub}</span></div>
      );
      window.BrazilTileMap = () => <div className="tilemap" />;
      window.LineChart = () => <div className="line" />;
      window.StackedBars = (props) => (
        <div className="stacked" data-labels={(props.series || []).map((f) => f.label).join(' / ')} />
      );
      window.UfScopePicker = () => null;
      window.agrupamentoCatalog = () => [{ code: 'carvao', name: 'Carvão vegetal', family: 'mass' }];
    }
    // Carvão vegetal: its PEVS half is two tables, the extração (289) and the silvicultura (291),
    // and it has no PAM half.
    const carvao = () => ({
      incompatible: false,
      national: { coefPct: 0.01, production: 1200, productionExtractive: 1200, productionCrop: 0, ufs: 2 },
      byUf: [
        { uf: 'MG', name: 'Minas Gerais', production: 1000, productionExtractive: 1000, productionCrop: 0,
          exportV: 1, coefPct: 0.1, missing: [] },
        { uf: 'PA', name: 'Pará', production: 200, productionExtractive: 200, productionCrop: 0,
          exportV: 0, coefPct: 0, missing: [] },
      ],
      timeseries: [{ y: 1997, v: null }, { y: 2003, v: null }, { y: 2010, v: 0.01 }],
      window: { y0: 2010, y1: 2010 },
      incompleteYears: [{ y: 1997, missing: ['291'] }, { y: 2003, missing: ['291'] }],
      sideTables: { pevs: ['289', '291'], pam: [] },
    });

    beforeAll(async () => {
      stubWidgets();
      await import('./ViewsMultiSource.jsx');
    });
    beforeEach(() => { stubWidgets(); window.exportCoefficient = () => carvao(); });

    it('the two tables of one survey: series, title, KPI, legend, map caption and the refused years', () => {
      const { container } = render(<window.ViewExportCoef />);
      const texto = container.textContent;
      expect(container.querySelector('.stacked').dataset.labels)
        .toBe('«Extração vegetal (nativa)|silvicultura (plantada)»');
      expect(texto).toContain('Toda a produção vem da «extração|da silvicultura»');
      expect(container.querySelector('.kpi[data-label="Produção considerada"] .kpi-sub').textContent)
        .toBe('2 UFs · só «extração|silvicultura»');
      expect(container.querySelector('.coef-composicao-legenda').textContent)
        .toContain('vem «da extração vegetal (nativa)|da silvicultura (plantada)», na PEVS');
      expect(texto).toContain('somando «a extração vegetal (nativa)|a silvicultura (plantada)», as duas na PEVS');
      expect(texto).toContain('«1997|2003», sem a quantidade da silvicultura (plantada)');
    });

    it('split by table (v1.108.53): the title asks of each slice, in one list', () => {
      const d = carvao();
      window.exportCoefficient = () => ({
        ...d,
        national: { ...d.national, productionByTable: { 289: 300, 291: 900 } },
        byUf: d.byUf.map((u) => ({
          ...u, productionByTable: { 289: u.production / 4, 291: (3 * u.production) / 4 },
        })),
      });
      const { container } = render(<window.ViewExportCoef />);
      expect(container.textContent).toContain('«Quanto vem da extração|quanto vem da silvicultura»');
      // Each slice is one table, named alone: no list in its label.
      expect(container.querySelector('.stacked').dataset.labels)
        .toBe('Extração vegetal (nativa) / Silvicultura (plantada)');
    });
  });
});
