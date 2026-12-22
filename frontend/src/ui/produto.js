// produto.js — THE PRODUCT NAME, IN ONE PLACE.
//
// To rename the dashboard, change `ESCOPO` (and `ESCOPO_TITULO`, the title-case variant
// used in the tab title). Everything else is derived: the name in the header, the title
// of the work in the ABNT citation, the title of the Sobre page and the prose that describes the acervo.
//
// Why it exists: until v1.50.0 the name was literal in five places — and they had already
// DIVERGED. The header said "Análise histórica de produtos agrícolas", the Sobre page
// said "dos produtos agrícolas brasileiros", and the citation carried a third form.
// The comment in AppShell.jsx records that the three levels of the citation had already diverged
// from each other once and had to be reconciled; the lesson had not reached the name.
//
// Why the name CHANGED (v1.50.0): "produtos agrícolas" described less than a third of the
// acervo. Measured in production 2026-09-07, the production bancos carry 35 produtos, of
// which only 11 are lavouras — the other 24 are livestock and animal-origin products
// (bovino, suíno, leite, ovos, mel, LÃ, CASULOS DO BICHO-DA-SEDA), plant extraction from
// native forest (castanha-do-pará, açaí, madeira em tora, lenha, CARVÃO VEGETAL) and
// silviculture of planted forest. Sericulture and charcoal making are not agriculture by
// any reading, and the citation contradicted itself: the author line already said
// "EMPRESA BRASILEIRA DE PESQUISA AGROPECUÁRIA" over a title that said "agrícolas".
//
// ONE name, not two. A short variant for the header and a long one for the citation
// would recreate exactly the defect this file eliminates.

// The thematic scope of the acervo — the ONLY line to change in a future rename.
const ESCOPO = 'produtos agropecuários e florestais';

// The same thing in title case, for the tab's <title> (the only place where the
// scope appears capitalized). It changes TOGETHER with ESCOPO — the capitalization of "e" and of the
// accents cannot be safely derived by code.
const ESCOPO_TITULO = 'Produtos Agropecuários e Florestais';

window.PRODUTO = {
  escopo: ESCOPO,
  escopoTitulo: ESCOPO_TITULO,
  // The name of the work, in sentence case (the form of ABNT NBR 6023:2025).
  nome: `Análise histórica de ${ESCOPO}`,
  // The title in the ABNT reference: the same name, preceded by the type of the work.
  tituloCitacao: `Painel de análise histórica de ${ESCOPO}`,
  // The browser tab's <title>. STATICALLY duplicated in index.html (the HTML is
  // served before the JS runs, and a tab with no name until hydration would be worse), and that
  // duplication is pinned by the produto.test.js test — it cannot diverge silently.
  tituloAba: `Embrapa · Inteligência de Mercado · ${ESCOPO_TITULO}`,
};

// Rewrites the <title> from the constant, so that a future rename reaches the tab
// even if someone forgets index.html (the test enforces it, but the screen is not wrong).
if (typeof document !== 'undefined') document.title = window.PRODUTO.tituloAba;
