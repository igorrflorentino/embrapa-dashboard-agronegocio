// CsvExportModal — confirmation before the CSV download.
//
// The goal is for the researcher to know, BEFORE choosing where to save, whether the file is
// really what they expect. That is why the window does not describe the export in generic
// terms: it shows what was actually built — the file name, the subject, the exact columns, the
// row count and the size — from the SAME object that "Baixar" will write. Nothing here
// is recomputed: `preview.baixar()` writes the string that is already built.
//
// The recorte and the conventions come from the same resolvers that draw the two strips on
// screen (`window.activeFilterChips`), and not from a second reading of the state: a window that
// stated the recorte with a rule of its own could contradict the strip right above it.

function CsvExportModal({ preview, chips, conventions, onClose }) {
  const fecharComEsc = React.useCallback((e) => { if (e.key === 'Escape') onClose(); }, [onClose]);
  React.useEffect(() => {
    document.addEventListener('keydown', fecharComEsc);
    return () => document.removeEventListener('keydown', fecharComEsc);
  }, [fecharComEsc]);

  if (!preview) return null;

  // An error here is not an exception: it is the normal case of "não há o que baixar neste recorte".
  // Saying so is more useful than a button that does nothing (the previous
  // behaviour was just a console.warn, invisible to whoever uses it).
  if (preview.erro) {
    const MSG = {
      'sem-linhas': 'O recorte atual não deixou nenhuma linha. Amplie o período, os produtos ou a geografia e tente de novo.',
      'sem-territorios': 'Nenhum território foi escolhido para comparar. Adicione ao menos um e tente de novo.',
      'carregando': 'Parte dos territórios ainda está carregando. Espere o gráfico terminar e tente de novo, para o arquivo sair completo.',
      'falha-territorios': 'Não foi possível carregar os dados de parte dos territórios (falha de rede ou do servidor). Recarregue a página e tente de novo, para o arquivo sair completo.',
      'falha-recorte': 'Não foi possível carregar os dados do recorte geográfico escolhido (falha de rede ou do servidor). Recarregue a página e tente de novo.',
      'carregando-recorte': 'Os dados do recorte geográfico escolhido ainda estão carregando. Espere a tela terminar e tente de novo, para o arquivo sair com o recorte aplicado.',
      'recorte-nao-se-aplica': 'As séries por produto existem por UF inteira, não por município, e o recorte territorial abaixo da UF não se aplica a elas: o arquivo traria números de fora dos municípios escolhidos. Retire esse recorte do filtro de geografia para baixar estas séries.',
      'carregando-series-uf': 'As séries por produto das UFs escolhidas ainda estão carregando. Espere a tela terminar e tente de novo, para o arquivo sair com as UFs aplicadas.',
      'falha-series-uf': 'Não foi possível carregar as séries por produto das UFs escolhidas (falha de rede ou do servidor). Recarregue a página e tente de novo.',
      'carregando-cesta-uf': 'O cruzamento dos produtos escolhidos com as UFs ainda está carregando. Espere a tela terminar e tente de novo, para o arquivo sair com os dois filtros aplicados.',
      'falha-cesta-uf': 'Não foi possível carregar o cruzamento dos produtos escolhidos com as UFs (falha de rede ou do servidor). Recarregue a página e tente de novo.',
      'carregando-cesta-por-uf': 'A distribuição por UF dos produtos escolhidos ainda está carregando. Espere a tela terminar e tente de novo, para o arquivo sair com a cesta aplicada.',
      'falha-cesta-por-uf': 'Não foi possível carregar a distribuição por UF dos produtos escolhidos (falha de rede ou do servidor). Recarregue a página e tente de novo.',
      // A selection with no product (v1.108.31): the same reason the perspective writes in place of
      // the numbers (window.emptySelectionText), said for the file.
      'sem-produto': 'Nenhum produto selecionado nos filtros. Escolha ao menos um produto em "Editar filtros" e tente de novo.',
      'produtos-de-outro-banco': 'Nenhum produto do filtro existe neste banco: os códigos vêm de outro banco ou de produtos que a Curadoria ocultou. Escolha os produtos deste banco em "Editar filtros" e tente de novo.',
      'produtos-fora-da-origem': 'Nenhum dos produtos selecionados é da origem escolhida nos filtros. Escolha um produto dessa origem, ou outra origem, em "Editar filtros" e tente de novo.',
    };
    const msg = MSG[preview.motivo]
      || `O banco ${preview.banco} ainda não está liberado, então não há dados para baixar.`;
    return (
      <div className="cite-backdrop" onClick={onClose}>
        <div className="cite-modal csv-modal" onClick={(e) => e.stopPropagation()}
             role="alertdialog" aria-modal="true" aria-labelledby="csv-title">
          <header className="cite-head">
            <div>
              <div className="overline">Exportação</div>
              <h2 id="csv-title">Nada para baixar</h2>
              <p className="caption">{msg}</p>
            </div>
            <button className="fm-close" onClick={onClose} aria-label="Fechar">
              <window.Icon name="close" size={18}/>
            </button>
          </header>
          <div className="csv-foot">
            <button type="button" className="btn-secondary" onClick={onClose}>Entendi</button>
          </div>
        </div>
      </div>
    );
  }

  // The file follows the strip's currency and correction, never its units: every CSV is in
  // the base units (t, m³, and ONE of the thing counted: cabeças, ovos, frutos). Until
  // v1.108.7 this window listed the strip's units as applied — "kg", "dz" — beside a file in
  // tonnes and eggs. The units it shows now are the file's, read off the built rows.
  const conv = conventions || {};
  const convChips = [
    conv.currency && { k: 'Moeda', v: conv.currency },
    conv.correction && { k: 'Correção', v: conv.correction === 'Nominal' ? 'Sem correção' : conv.correction },
  ].filter(Boolean);
  const unidades = (preview.unidades || []).filter(Boolean).join(' · ');

  return (
    <div className="cite-backdrop" onClick={onClose}>
      <div className="cite-modal csv-modal" onClick={(e) => e.stopPropagation()}
           role="dialog" aria-modal="true" aria-labelledby="csv-title">
        <header className="cite-head">
          <div>
            <div className="overline">Exportação</div>
            <h2 id="csv-title">Confira antes de baixar</h2>
            <p className="caption">
              Isto é <strong>exatamente</strong> o que o arquivo vai conter — o recorte e as
              convenções ativos já estão aplicados. Nada é recalculado ao baixar.
            </p>
          </div>
          <button className="fm-close" onClick={onClose} aria-label="Fechar">
            <window.Icon name="close" size={18}/>
          </button>
        </header>

        <div className="cite-body csv-body">
          {/* What catches the eye first is what the researcher checks first: the
              size of what is coming. A "3 linhas" where they expected thousands answers the
              question before any other reading. */}
          <div className="csv-numeros">
            <div className="csv-num">
              <span className="csv-num-v">{preview.linhas.toLocaleString('pt-BR')}</span>
              <span className="csv-num-k">linha{preview.linhas === 1 ? '' : 's'}</span>
            </div>
            <div className="csv-num">
              <span className="csv-num-v">{preview.colunas.length}</span>
              <span className="csv-num-k">coluna{preview.colunas.length === 1 ? '' : 's'}</span>
            </div>
            <div className="csv-num">
              <span className="csv-num-v">{_csvTamanho(preview.bytes)}</span>
              <span className="csv-num-k">tamanho</span>
            </div>
          </div>

          <dl className="csv-lista">
            <div><dt>Conteúdo</dt><dd>{preview.assunto}</dd></div>
            <div><dt>Banco</dt><dd>{preview.banco}</dd></div>
            <div>
              <dt>Arquivo</dt>
              <dd><code className="csv-arquivo">{preview.arquivo}</code></dd>
            </div>
            {/* Only the file that carries its units in a column (`unidade`); the others carry
                them in the column names (qtd_massa_t, efetivo_cabecas), listed just below. */}
            {unidades && <div><dt>Unidades</dt><dd>{unidades}</dd></div>}
          </dl>

          {/* The columns are the most concrete answer to "é isto que eu espero?" — whoever downloads
              to a spreadsheet wants to know whether `valor_BRL` or `valor_USD` comes in the file. */}
          <section className="csv-secao">
            <h3 className="csv-h">Colunas do arquivo</h3>
            <div className="csv-colunas">
              {preview.colunas.map((c) => <code key={c} className="csv-col">{c}</code>)}
            </div>
          </section>

          {chips && chips.length > 0 && (
            <section className="csv-secao">
              <h3 className="csv-h">Recorte aplicado</h3>
              <div className="csv-chips">
                {chips.map((c, i) => (
                  <span key={i} className="fm-chip-filter">
                    <span className="fm-chip-k">{c.k}</span>{c.v}
                  </span>
                ))}
              </div>
            </section>
          )}

          {convChips.length > 0 && (
            <section className="csv-secao">
              <h3 className="csv-h">Convenções métricas</h3>
              <div className="csv-chips">
                {convChips.map((c, i) => (
                  <span key={i} className="fm-chip-filter">
                    <span className="fm-chip-k">{c.k}</span>{c.v}
                  </span>
                ))}
              </div>
            </section>
          )}

          <p className="caption csv-nota">
            Separador <strong>;</strong> e codificação <strong>UTF-8 com BOM</strong> — abre
            direto no Excel em português. O navegador perguntará onde salvar.
          </p>
        </div>

        <div className="csv-foot">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn-primary csv-baixar"
                  onClick={() => { preview.baixar(); onClose(); }}>
            <window.Icon name="download" size={16}/>
            Baixar {preview.arquivo.endsWith('.csv') ? 'CSV' : 'arquivo'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Readable size. Real bytes of the built string, not an estimate. */
function _csvTamanho(bytes) {
  if (bytes == null) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} kB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

window.CsvExportModal = CsvExportModal;
