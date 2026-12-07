// BrazilTileMap.test.jsx — the tile says which of two answers it carries (v1.108.26).
//
// A UF at zero was MEASURED: PAM publishes a zeroed row for every município, a herd can be
// zero. A UF with no figure was not: a year the deflator does not reach, a count group the UF
// does not report. Both paint neutral, since neither is a producer, but the tile's text wrote
// "—" for both (`d[valueKey] || 0` turned the absence into a zero, and `v ? … : '—'` turned the
// zero into a dash). The legend of a map with no UF above zero read "0 – 0", a range of one.
// Six screens draw this component (Visão geral, Geografia, Rebanho, Produtividade, Qualidade
// and the cross-source views).

import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';

import BrazilTileMap from './BrazilTileMap.jsx';

const tile = (uf, col, row, value) => ({ uf, col, row, region: 'N', value });
const celula = (c, uf) => [...c.querySelectorAll('.bmap-cell')]
  .find((g) => g.querySelector('text').textContent === uf);
const texto = (c, uf) => celula(c, uf).querySelectorAll('text')[1].textContent;
const cor = (c, uf) => celula(c, uf).querySelector('rect').getAttribute('fill');
const faixa = (c) => c.querySelector('.bmap-legend .tnum').textContent.trim();

describe('BrazilTileMap — a measured zero is not an absent value', () => {
  afterEach(cleanup);

  it('writes "0" for a zero and "—" for no figure, and paints both neutral', () => {
    const c = render(<BrazilTileMap data={[
      tile('PA', 1, 1, 5), tile('AM', 0, 1, 0), tile('AP', 2, 0, null), tile('RR', 1, 0, undefined),
    ]} />).container;
    expect(texto(c, 'PA')).toBe('5');
    expect(texto(c, 'AM')).toBe('0');
    expect(texto(c, 'AP')).toBe('—');
    expect(texto(c, 'RR')).toBe('—');
    for (const uf of ['AM', 'AP', 'RR']) expect(cor(c, uf)).toBe('var(--heat-0)');
    expect(cor(c, 'PA')).not.toBe('var(--heat-0)');
  });

  it('a map with no UF above zero has no range, and its legend says so with a dash', () => {
    const c = render(<BrazilTileMap data={[tile('AM', 0, 1, 0), tile('AP', 2, 0, null)]} />).container;
    expect(faixa(c)).toBe('—');
  });

  it('control: with producers the legend spans them, and a zero does not open the range', () => {
    const c = render(<BrazilTileMap data={[tile('PA', 1, 1, 5), tile('AC', 0, 2, 2), tile('AM', 0, 1, 0)]} />)
      .container;
    expect(faixa(c)).toBe('2 – 5');
  });
});

// v1.108.54: a view may pass `fmt(v, fmtTile)`, which writes the tiles and the legend's ranges
// and receives the map's own formatter to fall back on. The Coeficiente de exportação does: the
// map's whole numbers read 0 for a coefficient above zero, and carvão vegetal's map wrote 0 on
// ten UFs that export (Minas Gerais, 0,08%, among them). Without it, nothing changes.
describe('BrazilTileMap — a view\'s own figures (fmt)', () => {
  afterEach(cleanup);
  const UFS = ['MG', 'SP', 'ES', 'MT'];
  const dados = () => [
    tile('MG', 1, 1, 0.0798), tile('SP', 2, 1, 0.0189), tile('ES', 0, 2, 1.485), tile('MT', 0, 1, 0),
  ];
  const escala = (c) => [...c.querySelectorAll('.bmap-scale span')].map((s) => s.getAttribute('title'))
    .filter((t) => t !== 'nenhuma UF nesta faixa');

  it('without it, the map\'s whole numbers: a coefficient above zero reads 0', () => {
    const c = render(<BrazilTileMap data={dados()} />).container;
    expect(UFS.map((uf) => texto(c, uf))).toEqual(['0', '0', '1', '0']);
    expect(faixa(c)).toBe('0 – 1');
    expect(escala(c)).toEqual(['0 – 0', '0 – 0', '1 – 1']);
  });

  it('with it, every tile and every range is its figure, and it gets the map\'s own', () => {
    const doMapa = [];
    const fmt = (v, propria) => {
      doMapa.push(propria(v));
      return v > 0 && v < 1 ? `~${v}` : propria(v);
    };
    const c = render(<BrazilTileMap data={dados()} fmt={fmt} />).container;
    expect(UFS.map((uf) => texto(c, uf))).toEqual(['~0.0798', '~0.0189', '1', '0']);
    expect(faixa(c)).toBe('~0.0189 – 1');
    expect(escala(c)).toEqual(['~0.0189 – ~0.0189', '~0.0798 – ~0.0798', '1 – 1']);
    expect(doMapa).toContain('1');
  });
});
