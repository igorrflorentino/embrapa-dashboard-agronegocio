import './CollapsingNameList.jsx';

// RecorteNote — states the active sub-UF recorte directly above the territorial cards.
//
// A meso/micro/intermediária/imediata narrowing restricts the data to a FRACTION of one
// state WITHOUT removing that state from the selection, so every UF row still carries
// the state's name while carrying only part of its production: "Pará · R$ 655 mi" for
// what is really the Marajó. The filter chip and the ABNT citation now name the recorte
// for the panel (v1.33.28), but those sit in the chrome — a reader looking at the map
// reads the map. This puts the same sentence where the numbers are.
//
// One component, three views, so the three cannot describe one recorte three ways.
// Renders nothing when nothing narrows.
//
// `recorte` is applyFilters' recorteFormas (geoDrill.recorteTerritorial, v1.108.39). The card
// names the recorte in full, municípios included. Past ten names the list collapses, as the
// materiality notes do (CollapsingNameList): the counted form stays in view ("Marajó (PA) ·
// 15 municípios") and the full one is a click away. A bare string is a name with one form.
//
// `semMunicipio` is applyFilters' recorteSemMunicipio: the banco's finest grain is the UF (MDIC
// COMEX), so the recorte, carried over from an IBGE banco, leaves nothing in it and the screen is
// empty. The rule below would then be false three times over: nothing is summed, there are no
// values below it, and a trade flow is not "produção". The card says why the screen is empty and
// where to undo it, as EmptySelectionNote does for a basket outside the origin (v1.108.39). It
// says "só tem dados por UF", not "grão": on this panel "grão" is a product word ("Soja (em
// grão)"), and a researcher reads the sentence without the data model behind it.
//
// `alvo` is what the screen draws below the card, so the rule names that (v1.108.49), as
// ValueGapNote's `alvo` does. 'uf', the default: values by UF (the map, the rankings, the
// concentration). 'serie': series summed over the recorte (Valor e volume), where "os valores por
// UF" would name a breakdown the screen does not draw. The series rule names no state: a recorte
// can span several UFs ("2 UFs · 3 municípios"), and its sum is none of theirs. `semMunicipio`
// wins over both, since then nothing is drawn below.

function RecorteNote({ recorte, semMunicipio = false, alvo = 'uf' }) {
  if (!recorte) return null;
  const formas = typeof recorte === 'string'
    ? { curta: recorte, longa: recorte, nomes: [recorte] }
    : recorte;
  return (
    <div className="card subtle" style={{ marginBottom: 12, padding: '10px 12px' }}>
      <window.CollapsingNameList
        titulo="Recorte territorial ativo"
        // A recorte with no name left to list ("0 municípios") is still one recorte.
        itens={formas.nomes && formas.nomes.length ? formas.nomes : [formas.longa]}
        texto={formas.longa}
        resumo={formas.curta}
        marginTop={0}
        regra={semMunicipio ? (
          <>
            Este banco só tem dados por <strong>UF</strong>: não há como separar dele os
            municípios desse recorte, e por isso não há valores a mostrar. Para ver o estado
            inteiro, tire o recorte em <strong>Editar filtros</strong>.
          </>
        ) : alvo === 'serie' ? (
          <>
            As séries abaixo somam <strong>apenas</strong> os municípios desse recorte.
          </>
        ) : (
          <>
            Os valores por UF abaixo somam <strong>apenas</strong> os municípios desse
            recorte — não a produção completa do estado.
          </>
        )}
      />
    </div>
  );
}

// The perspectives whose series exist only for the whole country or for whole states
// (Perfil do produto, Comparativo entre produtos, Rebanho, Produtividade) cannot apply a
// sub-UF recorte at all, and until v1.108.2 they drew national numbers under its chip
// without a word — while it loaded, after it failed and once it had loaded. This is the
// sentence each one shows instead, through the NotApplicableNote the product basket and the
// UF filter already use for a filter a screen cannot honour. The same in all three states of
// the recorte: none of these screens reads it, so its loading or failing changes nothing
// they draw. `porque` is the reason true for the screen, as a full sentence.
// Undefined when no sub-UF recorte is asked for, so NotApplicableNote renders nothing.
window.recorteNaoSeAplica = function recorteNaoSeAplica(filtered, porque) {
  if (!filtered || !filtered.subUfRequested) return undefined;
  return `O recorte territorial abaixo da UF não se aplica a esta perspectiva: ${porque} `
    + 'Os números abaixo não se limitam aos municípios escolhidos.';
};

// The per-product series of a UF subset (v1.108.3), in the state their read is in — what a
// per-product card says instead of its numbers, or beside them. One place for the wording,
// so the six screens that draw these series cannot describe one read six ways.
//   { estado: 'carregando', texto }      — held: the UFs' series are on their way;
//   { estado: 'falha', erro, texto }     — held: the read failed for good;
//   { estado: 'nacional', texto }        — the NATIONAL series stand, and this says so;
// null when nothing needs saying: no UF subset, or the UFs' own series are here. In the two
// held states applyFilters leaves the series EMPTY, so a card that drew them anyway would say
// "nenhum produto", which is not what happened: read this first.
// No text names a position ("abaixo", "acima"): the screens mount it above their numbers and
// Visão geral below its donut, so a direction would be false on one of them.
window.seriesPorUf = function seriesPorUf(filtered) {
  if (!filtered || !filtered.productUfRequested) return null;
  if (filtered.productUfLoadError) {
    return {
      estado: 'falha',
      erro: filtered.productUfLoadError,
      texto: 'Não foi possível carregar as séries por produto das UFs escolhidas (falha de rede '
        + 'ou do servidor). Recarregue a página para tentar de novo.',
    };
  }
  if (filtered.productUfLoading) {
    return { estado: 'carregando', texto: 'Carregando as séries por produto das UFs escolhidas…' };
  }
  if (filtered.productUfUnavailable) {
    return {
      estado: 'nacional',
      texto: 'As séries por produto deste banco existem só para o Brasil inteiro: os números '
        + 'por produto desta perspectiva não se limitam às UFs escolhidas.',
    };
  }
  return null;
};

// The card a per-product chart shows IN ITS PLACE while the UFs' series are held (loading,
// failed), or beside it when they are national. Renders nothing when nothing needs saying.
// A failure is an alert, like LoadErrorNote — whose generic sentence ("os valores exibidos
// podem estar incompletos") would be wrong here: nothing per product is shown at all.
function SeriesPorUfNote({ filtered }) {
  const porUf = window.seriesPorUf(filtered);
  if (!porUf) return null;
  const falhou = porUf.estado === 'falha';
  return (
    <div className="card subtle na-note" role={falhou ? 'alert' : undefined}
         style={falhou ? { borderLeft: '4px solid var(--err, #b71c1c)' } : undefined}>
      <p className="cs-note" style={{ margin: 0 }}>
        <window.Icon name={falhou ? 'warning' : 'info'} size={14} />
        <span>{porUf.texto}</span>
      </p>
    </div>
  );
}
window.SeriesPorUfNote = SeriesPorUfNote;

// Where an active basket's UF grid stands (applyFilters' basketGridPending and
// basketGeoLoadError, v1.108.26) — what a geographic card says in its numbers' place. Until the
// basket's cube lands, or after it failed, the grid is EMPTY: the all-products grid is not the
// basket's, and until v1.108.26 the cards drew it under a note ("reflete todos os produtos"),
// so a screen read the whole banco under the basket's chip for the seconds of a cold cube, and
// for good after a failure. One place for the wording, so the screens that hold their maps,
// rankings and concentration by UF cannot describe one read in different words.
//   { estado: 'carregando', texto, curto }     — on its way;
//   { estado: 'falha', erro, texto, curto }    — failed for good;
// `texto` is a sentence for a card's body, `curto` a clause for a KPI's subtitle. Null when
// nothing needs saying: no basket, its cube is here, or a sub-UF recorte owns the grid (its
// own state is said apart).
window.cestaPorUf = function cestaPorUf(filtered) {
  if (!filtered) return null;
  if (filtered.basketGeoLoadError) {
    return {
      estado: 'falha',
      erro: filtered.basketGeoLoadError,
      texto: 'Não foi possível carregar a distribuição por UF da cesta selecionada.',
      curto: 'cesta por UF não carregada',
    };
  }
  if (filtered.basketGridPending) {
    return {
      estado: 'carregando',
      texto: 'Carregando a distribuição por UF da cesta selecionada…',
      curto: 'carregando a cesta por UF…',
    };
  }
  return null;
};

// The alert a screen shows above its geographic cards when the basket's UF grid FAILED: each
// card then says it has no number and points here. Nothing while it loads (each card says that
// itself) or with nothing to say. LoadErrorNote's generic sentence ("os valores exibidos podem
// estar incompletos") would be wrong here: no value of the basket by UF is shown at all.
// `efeito` names what goes without numbers on the screen that mounts it, as a clause.
function CestaPorUfNote({ filtered, efeito = 'Os mapas e os rankings por UF e por região ficam sem números' }) {
  const cesta = window.cestaPorUf(filtered);
  if (!cesta || cesta.estado !== 'falha') return null;
  return (
    <div className="card subtle na-note" role="alert"
         style={{ borderLeft: '4px solid var(--err, #b71c1c)' }}>
      <p className="cs-note" style={{ margin: 0 }}>
        <window.Icon name="warning" size={14} />
        <span>
          {cesta.texto} {efeito} (falha de rede ou do servidor). Recarregue a página para tentar
          de novo.
        </span>
      </p>
    </div>
  );
}
window.CestaPorUfNote = CestaPorUfNote;

// A selection with NO product (applyFilters' emptySelection, v1.108.31): what a perspective that
// reads the selection (views.js `readsBasket`) says in its place, through MainScreen. One reason,
// one sentence:
//   'none'           — nothing is selected;
//   'not-in-banco'   — the codes are not this banco's (a link from another banco, or produtos the
//                      Curadoria has hidden since, "Oculto" in the Cadastro de produtos);
//   'outside-origin' — none of them is the chosen origin's, named.
// `acao` is what to do about it, finished by the screen with the button's name. Null when there is
// a selection. Until v1.108.31 these screens drew the whole banco under "Produtos 0 / 14": the UF
// grid and the readers that take the basket read an empty one as every product.
window.emptySelectionText = function emptySelectionText(filtered, database, summary) {
  const motivo = filtered && filtered.emptySelection;
  if (motivo === 'none') {
    return { texto: 'Nenhum produto selecionado nos filtros.', acao: 'Escolha ao menos um produto' };
  }
  if (motivo === 'not-in-banco') {
    return {
      texto: 'Nenhum produto do filtro existe neste banco: os códigos vêm de outro banco ou de '
        + 'produtos que a Curadoria ocultou.',
      acao: 'Escolha os produtos deste banco',
    };
  }
  if (motivo === 'outside-origin') {
    const tabela = summary && summary.tabela;
    const opcoes = (window.tabelaOptionsFor && window.tabelaOptionsFor(database)) || [];
    const origem = (opcoes.find((o) => o.value === tabela) || {}).label;
    return {
      texto: origem
        ? `Nenhum dos produtos selecionados é da origem escolhida nos filtros: ${origem}.`
        : 'Nenhum dos produtos selecionados é da origem escolhida nos filtros.',
      acao: 'Escolha um produto dessa origem, ou outra origem,',
    };
  }
  return null;
};

// The card itself, in the screen's place. Renders nothing when there is a selection.
function EmptySelectionNote({ filtered, database, summary }) {
  const vazia = window.emptySelectionText(filtered, database, summary);
  if (!vazia) return null;
  return (
    <window.EmptyCard>
      {vazia.texto} {vazia.acao} em <strong>Editar filtros</strong>.
    </window.EmptyCard>
  );
}
window.EmptySelectionNote = EmptySelectionNote;

window.RecorteNote = RecorteNote;
export default RecorteNote;
