// readsBasket.test.js — which perspectives give way to window.EmptySelectionNote when the product
// selection holds no product (v1.108.31).
//
// Until v1.108.31 the perspectives drew the whole banco under "Produtos 0 / 14": the UF grid and
// the readers that take the basket read an empty one as every product. MainScreen now shows one
// sentence in the place of every perspective whose numbers come from the selection (views.js
// `readsBasket`). This sweep makes the choice explicit for every live perspective of a banco: it
// either reads the selection or is listed below with the reason it does not, so a new perspective
// cannot slip back into drawing the whole banco under an empty selection unnoticed.

import { describe, expect, it } from 'vitest';
import './bancos.js';
import './views.js';

// The live perspectives of a banco that do NOT read the product selection, and why.
const NAO_LEEM_A_SELECAO = {
  productivity: 'Produtividade has its own crop selector; the product selection does not apply to it',
  quality: 'Qualidade dos dados describes the banco’s whole acervo by design; its per-product card '
    + 'already says "Nenhum produto selecionado"',
  dados: 'Estrutura de dados describes the banco’s tables, not a selection',
  glossary: 'Glossário describes the banco’s terms, not a selection',
};

const todas = () => (window.VIEW_GROUPS || []).flatMap((g) => g.views || []);
// Live perspectives of a single banco. The cross-banco and curated ones have their own agrupamento
// and series selectors, and MainScreen routes them before the banco's product selection is read.
const doBanco = () => todas().filter((v) => v.status === 'live' && !v.crossBanco);

describe('views.js readsBasket — every live perspective of a banco chooses', () => {
  it('the registry has the perspectives this sweep expects', () => {
    expect(doBanco().length).toBeGreaterThanOrEqual(14);
  });

  it('each one reads the selection, or is listed with the reason it does not', () => {
    const semEscolha = doBanco()
      .filter((v) => !v.readsBasket && !NAO_LEEM_A_SELECAO[v.id])
      .map((v) => v.id);
    expect(semEscolha).toEqual([]);
  });

  it('no stale exception: each listed one exists, is live and does not read the selection', () => {
    const porId = new Map(doBanco().map((v) => [v.id, v]));
    for (const id of Object.keys(NAO_LEEM_A_SELECAO)) {
      expect(porId.has(id), id).toBe(true);
      expect(porId.get(id).readsBasket, id).toBeFalsy();
    }
  });

  it('a cross-banco perspective never claims to read the banco’s selection', () => {
    const cruzadas = todas().filter((v) => v.crossBanco && v.readsBasket).map((v) => v.id);
    expect(cruzadas).toEqual([]);
  });

  it('the perspectives measured on 2026-11-29 drawing the whole banco under an empty selection read it', () => {
    for (const id of ['overview', 'value', 'geo', 'concentration', 'flows_territorial',
      'flows_partners', 'seasonality', 'territory_profile']) {
      expect(window.viewById(id).readsBasket, id).toBe(true);
    }
  });
});
