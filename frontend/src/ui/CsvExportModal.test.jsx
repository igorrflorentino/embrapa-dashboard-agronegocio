// CsvExportModal.test.jsx — the refusal says WHY there is nothing to download.
//
// Each reason gets its own advice, because the wrong advice is worse than none: telling
// someone who chose no territory to "widen the geography" sends them to a filter that
// does nothing on that screen.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The export's own source: every refusal reason it can give is a string literal there.
const CSV_SRC = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'csvExport.js'), 'utf8');
const FALLBACK = 'O banco IBGE PEVS ainda não está liberado, então não há dados para baixar.';

beforeEach(async () => {
  window.Icon = () => null;
  await import('./CsvExportModal.jsx');
});
afterEach(() => { cleanup(); delete window.Icon; });

const msg = (motivo) => {
  const { container } = render(
    <window.CsvExportModal preview={{ erro: true, motivo, banco: 'IBGE PEVS' }} onClose={() => {}} />);
  return container.querySelector('.cite-head .caption').textContent;
};

describe('CsvExportModal — the reason for "Nada para baixar"', () => {
  it('an empty cut asks to widen it', () => {
    expect(msg('sem-linhas')).toMatch(/Amplie o período, os produtos ou a geografia/);
  });

  it('no territory chosen asks for one, not for a wider geography', () => {
    const m = msg('sem-territorios');
    expect(m).toMatch(/Nenhum território foi escolhido/);
    expect(m).not.toMatch(/geografia/);
  });

  it('a território still loading asks to wait, so the file comes out whole', () => {
    expect(msg('carregando')).toMatch(/ainda está carregando/);
  });

  it('a território whose read failed says so, and does not ask to wait for it', () => {
    const m = msg('falha-territorios');
    expect(m).toMatch(/Não foi possível carregar os dados de parte dos territórios/);
    expect(m).not.toMatch(/carregando/);
  });

  it('a sub-UF narrowing that failed, or is still on its way, each get their own advice', () => {
    expect(msg('falha-recorte')).toMatch(/Não foi possível carregar os dados do recorte geográfico/);
    expect(msg('carregando-recorte')).toMatch(/ainda estão carregando/);
  });

  it('a per-product series under a sub-UF recorte is refused for good, and says what to change', () => {
    const m = msg('recorte-nao-se-aplica');
    expect(m).toMatch(/existem por UF inteira, não por município/);
    expect(m).not.toMatch(/só para o Brasil inteiro/); // untrue since v1.108.3
    expect(m).toMatch(/Retire esse recorte do filtro de geografia/);
    expect(m).not.toMatch(/carregando|Espere/); // waiting would not help
  });

  // v1.108.3: under a UF subset the per-product series are the UFs' own read. Held while it
  // loads or after it failed, and the advice differs: wait, or reload.
  it('the UFs’ per-product series on their way, or failed, each get their own advice', () => {
    const espera = msg('carregando-series-uf');
    expect(espera).toMatch(/séries por produto das UFs escolhidas ainda estão carregando/);
    expect(espera).toMatch(/Espere/);
    const falha = msg('falha-series-uf');
    expect(falha).toMatch(/Não foi possível carregar as séries por produto das UFs escolhidas/);
    expect(falha).toMatch(/Recarregue a página/);
    expect(falha).not.toMatch(/carregando|Espere/);
  });

  it('the basket × UF cross on its way, or failed, each get their own advice', () => {
    expect(msg('carregando-cesta-uf')).toMatch(/ainda está carregando/);
    const m = msg('falha-cesta-uf');
    expect(m).toMatch(/Não foi possível carregar o cruzamento dos produtos escolhidos com as UFs/);
    expect(m).not.toMatch(/carregando/);
  });

  // A selection with no product (v1.108.31): the reason the perspective writes in its place
  // (window.emptySelectionText), said for the file — never "amplie o período", which sends the
  // researcher to a filter that cannot help.
  it('a selection with no product says which of the three reasons it is, and where to fix it', () => {
    expect(msg('sem-produto')).toBe('Nenhum produto selecionado nos filtros. Escolha ao menos um '
      + 'produto em "Editar filtros" e tente de novo.');
    cleanup();
    expect(msg('produtos-de-outro-banco')).toBe('Nenhum produto do filtro existe neste banco: os '
      + 'códigos vêm de outro banco ou de produtos que a Curadoria marcou como indisponíveis. '
      + 'Escolha os produtos deste banco em "Editar filtros" e tente de novo.');
    cleanup();
    const m = msg('produtos-fora-da-origem');
    expect(m).toBe('Nenhum dos produtos selecionados é da origem escolhida nos filtros. Escolha um '
      + 'produto dessa origem, ou outra origem, em "Editar filtros" e tente de novo.');
    expect(m).not.toMatch(/Amplie|período|geografia/);
  });

  it('anything else is the banco not yet released', () => {
    expect(msg('banco-indisponivel')).toBe(FALLBACK);
  });

  // An unknown reason falls through to the banco message, which would explain a failed read
  // as "not released yet" — wrong, and confidently so. Every reason the export gives must
  // have its own words (v1.108.1 added three).
  it('every reason csvExport.js can give has its own message, never the banco fallback', () => {
    const motivos = [...new Set([
      ...[...CSV_SRC.matchAll(/'((?:sem|carregando|falha)(?:-[a-z]+)*)'/g)].map((m) => m[1]),
      // A reason written straight into `motivo:`, whatever its first word (v1.108.2 added
      // 'recorte-nao-se-aplica', which the prefix list above would not see).
      ...[...CSV_SRC.matchAll(/motivo: '([a-z]+(?:-[a-z]+)*)'/g)].map((m) => m[1]),
      // A reason held in a map, as the values of a `const MOTIVO_…` (v1.108.31: an empty product
      // selection, whose 'produtos-…' reasons neither pattern above would see).
      ...[...CSV_SRC.matchAll(/const MOTIVO_[A-Z_]+ = \{([^}]*)\}/g)]
        .flatMap((b) => [...b[1].matchAll(/: '([a-z]+(?:-[a-z]+)*)'/g)].map((m) => m[1])),
    // The one reason whose words ARE the banco message: an unreleased banco.
    ].filter((m) => m !== 'banco-indisponivel'))];
    expect(motivos).toEqual(expect.arrayContaining(
      ['sem-linhas', 'sem-territorios', 'carregando', 'falha-territorios', 'falha-recorte', 'carregando-recorte',
        'carregando-cesta-uf', 'falha-cesta-uf', 'recorte-nao-se-aplica',
        'sem-produto', 'produtos-de-outro-banco', 'produtos-fora-da-origem']));
    for (const motivo of motivos) {
      cleanup();
      expect(msg(motivo), motivo).not.toBe(FALLBACK);
    }
  });
});

// ── As unidades que a janela diz são as do arquivo (v1.108.7) ─────────────────────────────
// No CSV follows the strip's units: every file is in t, m³ and ONE of the thing counted. Until
// v1.108.7 this window listed the strip's units under "Convenções métricas" — "kg · dz" beside a
// file in tonnes and eggs. The units it lists now come off the built rows (preview.unidades),
// and only the file that carries them in a column has any to list.
describe('CsvExportModal — the units it lists are the file’s, never the strip’s', () => {
  const PREVIEW = {
    erro: false, linhas: 2, colunas: ['ano', 'codigo', 'quantidade', 'unidade'], bytes: 100,
    assunto: 'Séries por produto', banco: 'IBGE PPM', arquivo: 'ibge_ppm_series_por_produto_2020.csv',
    baixar: () => {},
  };
  const STRIP = { currency: 'BRL', correction: 'Nominal', units: { mass: 'kg', count: 'dz' } };
  const abrir = (preview) => render(
    <window.CsvExportModal preview={preview} conventions={STRIP} onClose={() => {}} />).container;
  const linha = (c, rotulo) => [...c.querySelectorAll('.csv-lista > div')]
    .find((d) => d.querySelector('dt').textContent === rotulo);
  // The convention chips as {k: v}. Read per element: the container's textContent glues the
  // key to its value ("Unidadeskg · dz"), and a regex word boundary never falls inside it.
  const convencoes = (c) => Object.fromEntries([...c.querySelectorAll('.fm-chip-filter')]
    .map((e) => { const k = e.querySelector('.fm-chip-k').textContent; return [k, e.textContent.slice(k.length)]; }));

  it('the per-product file lists the units its rows are in', () => {
    const c = abrir({ ...PREVIEW, unidades: ['cabeças', 'ovos'] });
    expect(linha(c, 'Unidades').querySelector('dd').textContent).toBe('cabeças · ovos');
    expect(convencoes(c)).toEqual({ Moeda: 'BRL', 'Correção': 'Sem correção' });
  });

  it('a file that names its units in its column names lists none, and never the strip’s', () => {
    const c = abrir(PREVIEW);
    expect(linha(c, 'Unidades')).toBeUndefined();
    // The currency and the correction DO travel with the file, and are still listed; the
    // strip's units ("kg · dz") do not, and are not.
    expect(convencoes(c)).toEqual({ Moeda: 'BRL', 'Correção': 'Sem correção' });
  });
});
