// MaterialityFloorNote.test.jsx — the note that prevents invisible filtering.
//
// These tests exist because the suite did NOT catch the two defects the screen caught: with
// the production floor (relative only, 0,01%) the note came out saying "abaixo de 0,0% da
// produção do recorte e de — mil t no total" — a threshold rounded down to zero, and
// a second test that that floor does not apply. No test exercised a floor with a SINGLE
// test, nor a threshold below 0,1%.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';

import './MaterialityFloorNote.jsx';

const DESCARTADAS = [
  { uf: 'RJ', production: 0.008 },
  { uf: 'AL', production: 0.715 },
];

function renderNota(over = {}) {
  const props = {
    dropped: DESCARTADAS,
    valueKey: 'production',
    fmt: (v) => `${window.numBR(v, 3)} mil t`,
    floor: { minShare: 0.0001 },
    floorRel: 1.24,
    titulo: 'Fora do ranking por produção',
    base: 'da produção do recorte',
    porque: 'produção pequena demais',
    segue: 'Seguem no mapa em cinza.',
    ...over,
  };
  return render(<window.MaterialityFloorNote {...props} />);
}

beforeEach(() => {
  window.numBR = (v, d = 0) => (v == null ? '—' : Number(v).toFixed(d).replace('.', ','));
});
afterEach(() => cleanup());

describe('MaterialityFloorNote', () => {
  it('não renderiza nada quando o piso não descartou ninguém', () => {
    const { container } = renderNota({ dropped: [] });
    expect(container.textContent).toBe('');
  });

  it('nomeia TODAS as descartadas, da maior para a menor, com a grandeza de cada uma', () => {
    // The short list is precisely the information: an "e mais N" would hand back the invisible
    // filtering that this note exists to prevent.
    const { container } = renderNota();
    expect(container.textContent).toContain('AL (0,715 mil t), RJ (0,008 mil t)');
  });

  it('lista curta fica inline, com todos os nomes à vista', () => {
    const { container } = renderNota();
    expect(container.querySelector('details')).toBeNull();
    expect(container.textContent).toContain('AL (0,715 mil t)');
    expect(container.textContent).toContain('RJ (0,008 mil t)');
  });

  it('lista longa recolhe em <details> SEM perder um nome sequer', () => {
    // The price floor removes 38 countries from COMEX; enumerating them inline buries the conclusion
    // under eight lines of names. Collapsing is not omitting — and truncating at "e mais 30"
    // would break the search for a specific name, which is the reason the note exists.
    const muitos = Array.from({ length: 38 }, (_, i) => ({
      name: `País ${i + 1}`, weight: (38 - i) / 1e6,
    }));
    const { container } = renderNota({
      dropped: muitos, labelKey: 'name', substantivo: 'parceiros', cada: 'Cada um',
    });
    const det = container.querySelector('details');
    expect(det, 'lista longa não recolheu').toBeTruthy();
    // A CONTAGEM e a regra ficam à vista, fora do <details>.
    expect(container.querySelector('p').textContent).toContain('38 parceiros');
    // Agreement: 'parceiros' is masculine, and the atom served 'Cada uma' to everyone.
    expect(container.querySelector('p').textContent).toContain('Cada um fica');
    // And the whole list is in there: the first, the last and the count all match.
    expect(det.textContent).toContain('País 1 ');
    expect(det.textContent).toContain('País 38 ');
    // Counting by comma would also count pt-BR decimals ("0,000038"); the name is
    // the unit that matters.
    expect(det.textContent.match(/País \d+ /g)).toHaveLength(38);
    expect(container.textContent).not.toMatch(/e mais \d+/);
  });

  it('um limiar pequeno NÃO é arredondado até virar zero', () => {
    // 0,01% with one decimal place becomes "0,0%", which reads as "below zero" — a
    // rule that would exclude nobody, beside a list of the excluded.
    const { container } = renderNota();
    expect(container.textContent).toContain('0,01% da produção do recorte');
    expect(container.textContent).not.toContain('0,0% da produção');
  });

  it('um piso de UMA prova não anuncia a outra', () => {
    // PRODUCAO_FLOOR has no minAbs. `fmt(undefined)` rendered "— mil t no total": a
    // threshold nobody applied, presented as if it had been applied.
    const { container } = renderNota();
    expect(container.textContent).not.toContain('no total');
    // The punctuation dash is legitimate ("— produção pequena demais"); the defect was
    // a THRESHOLD rendered as a dash, which is another thing.
    expect(container.textContent).not.toContain('— mil t');
  });

  it('labelKey nomeia linhas que não são UFs (o ranking de parceiros é de países)', () => {
    const { container } = renderNota({
      dropped: [{ name: 'Lesoto', weight: 0.000001 }, { name: 'Mônaco', weight: 0.001522 }],
      valueKey: 'weight',
      labelKey: 'name',
      fmt: (v) => `${window.numBR(v * 1e6)} kg`,
    });
    expect(container.textContent).toContain('Mônaco (1522 kg), Lesoto (1 kg)');
  });

  it('um piso de DUAS provas anuncia as duas, ligadas por "e"', () => {
    const { container } = renderNota({
      floor: { minShare: 0.005, minAbs: 1000 },
      fmt: (v) => `${window.numBR(v)} ha`,
      floorRel: 285,
      base: 'da área colhida do recorte',
    });
    expect(container.textContent).toContain('0,5% da área colhida do recorte (285 ha)');
    expect(container.textContent).toContain('1000 ha no total');
  });

  it('sem o piso relativo convertido, a frase omite o parêntese em vez de mostrar vazio', () => {
    const { container } = renderNota({ floorRel: null });
    expect(container.textContent).toContain('0,01% da produção do recorte —');
    expect(container.textContent).not.toContain('()');
  });
});
