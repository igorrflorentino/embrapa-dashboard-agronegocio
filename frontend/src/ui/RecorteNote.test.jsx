// RecorteNote.test.jsx — the one wording for the selected UFs' per-product series (v1.108.3).
//
// Six screens draw applyFilters' per-product series. Under a UF subset those are the UFs' own
// read, and each screen says the same thing about its state through window.seriesPorUf, so one
// read cannot be described six ways. These pin the states and their precedence; the screens'
// own tests pin where each one says it.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import './RecorteNote.jsx';

const UF = { productUfRequested: true, productUfLoading: false, productUfLoadError: null, productUfUnavailable: false };

describe('seriesPorUf — the state of the UFs’ per-product series, in words', () => {
  it('nothing to say with no UF subset, or once the UFs’ own series are here', () => {
    expect(window.seriesPorUf(null)).toBeNull();
    expect(window.seriesPorUf({})).toBeNull();
    expect(window.seriesPorUf({ ...UF, productUfRequested: false, productUfLoading: true })).toBeNull();
    expect(window.seriesPorUf(UF)).toBeNull();
  });

  it('on its way: held, and said to be loading', () => {
    expect(window.seriesPorUf({ ...UF, productUfLoading: true })).toEqual({
      estado: 'carregando', texto: 'Carregando as séries por produto das UFs escolhidas…',
    });
  });

  it('failed: held, and said to have failed — ahead of "loading", with the error', () => {
    const r = window.seriesPorUf({ ...UF, productUfLoading: true, productUfLoadError: 'HTTP 503' });
    expect(r.estado).toBe('falha');
    expect(r.erro).toBe('HTTP 503');
    expect(r.texto).toMatch(/^Não foi possível carregar as séries por produto das UFs escolhidas/);
    expect(r.texto).toContain('Recarregue a página');
  });

  it('unavailable: the national series stand, and are said to be national', () => {
    expect(window.seriesPorUf({ ...UF, productUfUnavailable: true })).toEqual({
      estado: 'nacional',
      texto: 'As séries por produto deste banco existem só para o Brasil inteiro: os números '
        + 'por produto desta perspectiva não se limitam às UFs escolhidas.',
    });
  });

  // Found in the preview against prod: the national sentence said "os números por produto
  // abaixo" and Visão geral draws it UNDER its donut, pointing at nothing. The screens mount
  // these texts above their numbers and Visão geral below, so none may name a direction.
  it('no state names a position: the screens mount it both above and below their numbers', () => {
    const estados = [
      { ...UF, productUfLoading: true },
      { ...UF, productUfLoadError: 'HTTP 503' },
      { ...UF, productUfUnavailable: true },
    ];
    for (const f of estados) {
      const { estado, texto } = window.seriesPorUf(f);
      expect(texto, estado).not.toMatch(/\b(abaixo|acima)\b/i);
    }
  });
});

describe('SeriesPorUfNote — the card each screen shows', () => {
  beforeEach(() => { window.Icon = () => null; });
  afterEach(() => { cleanup(); delete window.Icon; });
  const nota = (filtered) => render(<window.SeriesPorUfNote filtered={filtered} />).container.querySelector('.na-note');

  it('renders nothing when nothing needs saying', () => {
    expect(nota(UF)).toBeNull();
    expect(nota({})).toBeNull();
  });

  it('a failure is an alert; loading and national are information', () => {
    expect(nota({ ...UF, productUfLoadError: 'HTTP 503' }).getAttribute('role')).toBe('alert');
    cleanup();
    expect(nota({ ...UF, productUfLoading: true }).getAttribute('role')).toBeNull();
    cleanup();
    expect(nota({ ...UF, productUfUnavailable: true }).getAttribute('role')).toBeNull();
  });
});

// ── The basket's UF grid (v1.108.26) ──────────────────────────────────────────────────────
// Four screens hold their maps and rankings by UF while an active basket's cube is on its way,
// or after it failed; each says why through window.cestaPorUf, in the same words.
describe('cestaPorUf — where an active basket’s UF grid stands, in words', () => {
  it('nothing to say with no basket, once its grid is here, or under a sub-UF recorte', () => {
    expect(window.cestaPorUf(null)).toBeNull();
    expect(window.cestaPorUf({})).toBeNull();
    expect(window.cestaPorUf({ basketGridPending: false, basketGeoLoadError: null })).toBeNull();
  });

  it('on its way: a sentence for a card and a clause for a KPI', () => {
    expect(window.cestaPorUf({ basketGridPending: true, basketGeoLoadError: null })).toEqual({
      estado: 'carregando',
      texto: 'Carregando a distribuição por UF da cesta selecionada…',
      curto: 'carregando a cesta por UF…',
    });
  });

  it('failed: ahead of "on its way", with the error', () => {
    const r = window.cestaPorUf({ basketGridPending: true, basketGeoLoadError: 'HTTP 503' });
    expect(r).toMatchObject({ estado: 'falha', erro: 'HTTP 503', curto: 'cesta por UF não carregada' });
    expect(r.texto).toBe('Não foi possível carregar a distribuição por UF da cesta selecionada.');
  });

  it('no state says the numbers are the whole banco’s: none is shown', () => {
    for (const f of [{ basketGridPending: true }, { basketGeoLoadError: 'HTTP 503' }]) {
      const r = window.cestaPorUf(f);
      expect(`${r.texto} ${r.curto}`).not.toMatch(/todos os produtos|reflete/);
    }
  });
});

describe('CestaPorUfNote — the alert above the geographic cards', () => {
  beforeEach(() => { window.Icon = () => null; });
  afterEach(() => { cleanup(); delete window.Icon; });
  const nota = (filtered, props = {}) => render(<window.CestaPorUfNote filtered={filtered} {...props} />)
    .container.querySelector('.na-note');

  it('only after a failure: while it loads each card says so itself', () => {
    expect(nota({ basketGridPending: true })).toBeNull();
    expect(nota({})).toBeNull();
    const n = nota({ basketGeoLoadError: 'HTTP 503' });
    expect(n.getAttribute('role')).toBe('alert');
    expect(n.textContent).toContain('Os mapas e os rankings por UF e por região ficam sem números');
    expect(n.textContent).toContain('Recarregue a página');
  });

  it('each screen names what goes without numbers', () => {
    const n = nota({ basketGeoLoadError: 'HTTP 503' }, { efeito: 'A concentração geográfica (por UF) fica sem números' });
    expect(n.textContent).toContain('A concentração geográfica (por UF) fica sem números (falha de rede');
    expect(n.textContent).not.toContain('Os mapas e os rankings');
  });
});

// ── A selection with no product (v1.108.31) ─────────────────────────────────────────────────
// The perspectives that read the selection (views.js `readsBasket`) show this in their place
// through MainScreen; until v1.108.31 they drew the whole banco under "Produtos 0 / 14".
const ORIGENS = [
  { value: 'all', label: 'Ambas' },
  { value: '289', label: 'Extração vegetal (nativa)' },
  { value: '291', label: 'Silvicultura (plantada)' },
];

describe('emptySelectionText — one reason, one sentence', () => {
  beforeEach(() => { window.tabelaOptionsFor = () => ORIGENS; });
  afterEach(() => { delete window.tabelaOptionsFor; });

  it('nothing to say while there is a selection', () => {
    expect(window.emptySelectionText(null)).toBeNull();
    expect(window.emptySelectionText({})).toBeNull();
    expect(window.emptySelectionText({ emptySelection: null })).toBeNull();
  });

  it('nothing selected', () => {
    expect(window.emptySelectionText({ emptySelection: 'none' })).toEqual({
      texto: 'Nenhum produto selecionado nos filtros.', acao: 'Escolha ao menos um produto',
    });
  });

  // The Cadastro de produtos' own word for the gate ("Exibição → Oculto", the action "Ocultar"),
  // never "indisponível", which reads as if the source lacked the data (v1.108.76).
  it('codes this banco does not have: from another banco, or hidden since', () => {
    const r = window.emptySelectionText({ emptySelection: 'not-in-banco' });
    expect(r.texto).toBe('Nenhum produto do filtro existe neste banco: os códigos vêm de outro '
      + 'banco ou de produtos que a Curadoria ocultou.');
    expect(r.acao).toBe('Escolha os produtos deste banco');
  });

  it('none of the chosen origin’s, which it names', () => {
    const r = window.emptySelectionText({ emptySelection: 'outside-origin' }, 'ibge_pevs', { tabela: '291' });
    expect(r.texto).toBe('Nenhum dos produtos selecionados é da origem escolhida nos filtros: '
      + 'Silvicultura (plantada).');
    expect(r.acao).toBe('Escolha um produto dessa origem, ou outra origem,');
  });

  it('an origin it cannot name is not invented: the sentence stops before it', () => {
    delete window.tabelaOptionsFor;
    expect(window.emptySelectionText({ emptySelection: 'outside-origin' }, 'ibge_pevs', { tabela: '289' }).texto)
      .toBe('Nenhum dos produtos selecionados é da origem escolhida nos filtros.');
  });

  it('no reason says the numbers are the whole banco’s, or that the banco has no data', () => {
    for (const emptySelection of ['none', 'not-in-banco', 'outside-origin']) {
      const r = window.emptySelectionText({ emptySelection }, 'ibge_pevs', { tabela: '289' });
      expect(`${r.texto} ${r.acao}`, emptySelection).not.toMatch(/todos os produtos|sem dados|não há dados/);
    }
  });
});

describe('EmptySelectionNote — the card in the perspective’s place', () => {
  beforeEach(() => {
    window.EmptyCard = ({ children }) => <div className="empty-card">{children}</div>;
    window.tabelaOptionsFor = () => ORIGENS;
  });
  afterEach(() => { cleanup(); delete window.EmptyCard; delete window.tabelaOptionsFor; });
  const cartao = (filtered, database, summary) => render(
    <window.EmptySelectionNote filtered={filtered} database={database} summary={summary} />
  ).container.querySelector('.empty-card');

  it('renders nothing while there is a selection', () => {
    expect(cartao({ emptySelection: null })).toBeNull();
    expect(cartao(undefined)).toBeNull();
  });

  it('says the reason and points to the button that fixes it', () => {
    const c = cartao({ emptySelection: 'outside-origin' }, 'ibge_pevs', { tabela: '289' });
    expect(c.textContent).toBe('Nenhum dos produtos selecionados é da origem escolhida nos filtros: '
      + 'Extração vegetal (nativa). Escolha um produto dessa origem, ou outra origem, em Editar filtros.');
    expect(c.querySelector('strong').textContent).toBe('Editar filtros');
  });
});

// ── The card names the recorte in full (v1.108.39) ────────────────────────────────────────────
// The card took the chip's text, which counts: three mesorregiões read "3 recortes (PA)", and a
// selection of municípios alone had no text, so the card did not appear over its numbers. It
// takes the long form of geoDrill.recorteTerritorial now. Past ten names that would be a wall of
// text over the map, so the list collapses as the materiality notes do: the counted form stays in
// view and the full one is a click away.
const REGRA = 'Os valores por UF abaixo somam apenas os municípios desse recorte — não a produção '
  + 'completa do estado.';

describe('RecorteNote — names the recorte in full, collapsing past ten names', () => {
  afterEach(cleanup);
  const card = (recorte) => render(<window.RecorteNote recorte={recorte} />).container;

  it('up to ten names: the long form, in full', () => {
    const c = card({
      curta: 'Marajó (PA) · 2 municípios',
      longa: 'Marajó (PA) · Breves (PA) e Melgaço (PA)',
      nomes: ['Marajó', 'Breves (PA)', 'Melgaço (PA)'],
    });
    expect(c.textContent.replace(/\s+/g, ' ').trim())
      .toBe(`Recorte territorial ativo: Marajó (PA) · Breves (PA) e Melgaço (PA). ${REGRA}`);
    expect(c.querySelector('strong').textContent).toBe('Marajó (PA) · Breves (PA) e Melgaço (PA)');
    expect(c.querySelector('details')).toBeNull();
  });

  it('past ten names: the short form in view, the long one a click away', () => {
    const munis = Array.from({ length: 11 }, (_, i) => `Município ${String(i + 1).padStart(2, '0')} (PA)`);
    const c = card({
      curta: 'Marajó (PA) · 11 municípios',
      longa: `Marajó (PA) · ${munis.join(', ')}`,
      nomes: ['Marajó', ...munis],
    });
    expect(c.querySelector('strong').textContent).toBe('Marajó (PA) · 11 municípios');
    const details = c.querySelector('details');
    expect(details).not.toBeNull();
    expect(details.querySelector('summary').textContent).toBe('Ver quais');
    expect(details.textContent).toContain(`Marajó (PA) · ${munis.join(', ')}`);
    expect(c.textContent).toContain(REGRA);
  });

  it('exactly ten names stay in view: the materiality notes\' threshold', () => {
    const nomes = Array.from({ length: 10 }, (_, i) => `M${i} (PA)`);
    const c = card({ curta: '1 UF · 10 municípios', longa: nomes.join(', '), nomes });
    expect(c.querySelector('details')).toBeNull();
    expect(c.querySelector('strong').textContent).toBe(nomes.join(', '));
  });

  it('a recorte with no município covered is still said ("0 municípios")', () => {
    const c = card({ curta: 'Marajó (PA) · 0 municípios', longa: 'Marajó (PA) · 0 municípios', nomes: ['Marajó'] });
    expect(c.querySelector('strong').textContent).toBe('Marajó (PA) · 0 municípios');
    cleanup();
    const d = card({ curta: '0 municípios', longa: '0 municípios', nomes: [] });
    expect(d.querySelector('strong').textContent).toBe('0 municípios');
  });

  it('a bare string is a name with one form; nothing at all renders nothing', () => {
    expect(card('Marajó (PA)').querySelector('strong').textContent).toBe('Marajó (PA)');
    cleanup();
    expect(card(null).textContent).toBe('');
  });
});

// A sub-UF recorte survives a banco switch (the link keeps me=/mn=). On a banco whose finest grain
// is the UF (MDIC COMEX) it leaves nothing: the município cube answers [] there, and the screen is
// empty. Until v1.108.39 the card over that empty screen said the values below summed the
// recorte's municípios — nothing was summed, nothing was below, and a trade flow is not
// "produção". It says why the screen is empty and where to undo it, in these exact words.
describe('RecorteNote — on a banco with no município grain, says why nothing is shown', () => {
  afterEach(cleanup);
  const FORMAS = {
    curta: 'Marajó (PA) · 1 município',
    longa: 'Marajó (PA) · Breves (PA)',
    nomes: ['Marajó', 'Breves (PA)'],
  };
  // "Só tem dados por UF", never "grão": on this panel "grão" is a product word ("Soja (em
  // grão)"). The exact sentence below holds that too.
  const SEM_MUNICIPIO = 'Este banco só tem dados por UF: não há como separar dele os municípios '
    + 'desse recorte, e por isso não há valores a mostrar. Para ver o estado inteiro, tire o '
    + 'recorte em Editar filtros.';

  it('still names the recorte, and the rule is the reason the screen is empty', () => {
    const c = render(<window.RecorteNote recorte={FORMAS} semMunicipio />).container;
    expect(c.textContent.replace(/\s+/g, ' ').trim())
      .toBe(`Recorte territorial ativo: Marajó (PA) · Breves (PA). ${SEM_MUNICIPIO}`);
    // The list is still the first emphasis; the rule's own are the UF and the button.
    expect([...c.querySelectorAll('strong')].map((s) => s.textContent))
      .toEqual(['Marajó (PA) · Breves (PA)', 'UF', 'Editar filtros']);
    expect(c.textContent).not.toContain('somam');
  });

  it('by default the rule is the sum of the recorte’s municípios, as before', () => {
    const c = render(<window.RecorteNote recorte={FORMAS} />).container;
    expect(c.textContent.replace(/\s+/g, ' ')).toContain(REGRA);
    expect(c.textContent).not.toContain('só tem dados por UF');
  });

  it('nothing to say without a recorte, whatever the banco', () => {
    expect(render(<window.RecorteNote recorte={null} semMunicipio />).container.textContent).toBe('');
  });
});

// Valor e volume draws series summed over the recorte, not values by UF (v1.108.49). Until then it
// mounted no card at all, and the card's one rule named "os valores por UF abaixo", a breakdown
// that screen does not draw. The series rule names no state: a recorte can span several UFs, and
// its sum is none of theirs.
describe('RecorteNote — alvo="serie": the rule names the series the screen sums', () => {
  afterEach(cleanup);
  const FORMAS = {
    curta: 'Marajó (PA) · 1 município',
    longa: 'Marajó (PA) · Breves (PA)',
    nomes: ['Marajó', 'Breves (PA)'],
  };
  const SERIE = 'As séries abaixo somam apenas os municípios desse recorte.';

  it('names the series, and neither a UF breakdown nor a state', () => {
    const c = render(<window.RecorteNote recorte={FORMAS} alvo="serie" />).container;
    expect(c.textContent.replace(/\s+/g, ' ').trim())
      .toBe(`Recorte territorial ativo: Marajó (PA) · Breves (PA). ${SERIE}`);
    expect([...c.querySelectorAll('strong')].map((s) => s.textContent))
      .toEqual(['Marajó (PA) · Breves (PA)', 'apenas']);
    expect(c.textContent).not.toMatch(/por UF|estado/);
  });

  it('on a banco with UF data only, the reason nothing is shown wins over it', () => {
    const c = render(<window.RecorteNote recorte={FORMAS} semMunicipio alvo="serie" />).container;
    expect(c.textContent.replace(/\s+/g, ' ')).toContain('Este banco só tem dados por UF');
    expect(c.textContent).not.toContain('séries');
  });

  it('the default is still the values by UF', () => {
    const c = render(<window.RecorteNote recorte={FORMAS} />).container;
    expect(c.textContent.replace(/\s+/g, ' ')).toContain(REGRA);
    expect(c.textContent).not.toContain('séries');
  });
});
