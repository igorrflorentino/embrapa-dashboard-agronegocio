// sidraTables.js — the NAMES of the SIDRA tables, in one place.
//
// A produto's identity is (banco, tabela, código), and in the three IBGE bancos the table is a
// SIDRA table id: PEVS has two (289, extraction from native forest; 291, silviculture from
// planted forest), PPM two (3939, the herd headcount; 74, animal production) and PAM one
// (5457). The data carries the id; the NAME is what the researcher reads, and it lives here.
//
// Until v1.108.84 each screen that named a table held its own copy, and the copies had
// drifted: the "Origem da produção" filter wrote "Extração vegetal (nativa)" where the
// Cadastro de produtos wrote "Extração vegetal", the export coefficient named the PAM table in
// its own file, and the PPM tables had names only in the Cadastro. The industrialization
// editor, with no names to group by, filed the codes of the SIDRA bancos under NCM chapter
// numbers, which meant rubber, ores and tanning there.
//
// Who reads it:
//   - TABELA_OPTIONS (filtersSchema.js), the options of the "Origem da produção" FILTER. It
//     takes the PEVS tables only, plus "Ambas": a banco listed there gets a table filter, and
//     no other banco has one;
//   - the Cadastro de produtos' table field (ViewCadastroProdutos.jsx);
//   - the industrialization editor: its chapters by table (data/enrichment.js) and the table
//     of a row (ViewCuration.jsx);
//   - the export coefficient's halves (ViewsMultiSource.jsx).
// sidraTables.test.js pins the names and fails on a copy of one in a screen.
//
// `value` is the table id, the `tabela` the data carries. The ids must match config.py
// (ibge_table_id, silvicultura_table_id, pam_table_id, ppm_herd_table_id,
// ppm_animal_table_id), which tests/test_sidra_tables_registry.py checks. `label` is the name;
// `short` is the name where the room is a chart category or an item in a sentence. The order
// is the order the screens list the tables in.
//
// A plain object literal, frozen below, and not a call: the pytest reader parses it.
window.SIDRA_TABLES = {
  ibge_pevs: [
    { value: '289', label: 'Extração vegetal (nativa)', short: 'extração' },
    { value: '291', label: 'Silvicultura (plantada)', short: 'silvicultura' },
  ],
  ibge_pam: [
    { value: '5457', label: 'Lavoura plantada', short: 'lavoura' },
  ],
  ibge_ppm: [
    { value: '3939', label: 'Rebanho (efetivo)', short: 'rebanho' },
    { value: '74', label: 'Produção animal', short: 'produção animal' },
  ],
};
Object.values(window.SIDRA_TABLES).forEach((tables) => {
  tables.forEach(Object.freeze);
  Object.freeze(tables);
});
Object.freeze(window.SIDRA_TABLES);

/**
 * The SIDRA tables of a banco, in the registry's order, or null for a banco whose table is
 * no SIDRA table (COMEX, COMTRADE) or that the registry does not know.
 *
 * @param {string} bancoId e.g. 'ibge_pevs'
 * @returns {ReadonlyArray<{value: string, label: string, short: string}>|null}
 */
window.sidraTablesOf = (bancoId) => window.SIDRA_TABLES[bancoId] || null;

/**
 * One SIDRA table of a banco by its id, or null when the registry does not name it.
 *
 * @param {string} bancoId e.g. 'ibge_ppm'
 * @param {string|number|null|undefined} tabela the table id, e.g. '3939'
 * @returns {{value: string, label: string, short: string}|null}
 */
window.sidraTable = (bancoId, tabela) =>
  (window.sidraTablesOf(bancoId) || []).find((t) => t.value === String(tabela)) || null;
