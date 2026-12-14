// Impressão digital da estrutura e das permissões do banco, para conferir que
// uma restauração ficou igual à origem (scripts/backup-completo.mjs grava,
// scripts/backup-restaurar-local.mjs compara). Uma consulta só, que devolve JSON.
//
// Cobre: funções de public (definição e quem executa), tabelas de public (RLS e
// permissões por papel da API, inclusive por coluna), restrições das tabelas
// de public (CHECK, chaves e unicidade; desde o item 39c-1), policies, gatilhos de
// public e gatilhos do projeto em esquemas gerenciados (ex.: auth.users), a
// publicação do realtime e o histórico de migrations.
//
// Desde o item 39c-2a: o estado de cada gatilho de public (uma guarda desligada
// passaria despercebida) e, em "registros_imutaveis", checksums do conteúdo do
// livro financeiro e dos registros de reserva e de devolução. Esses checksums
// são DADOS: a restauração só da estrutura não os compara. As tabelas e colunas
// são lidas por SQL dinâmico (query_to_xml), para a consulta funcionar também em
// bancos anteriores a elas (NULL).
//
// Compare com igualCanonico (a ordem das chaves não importa). A restauração
// compara só as chaves gravadas na origem: backups anteriores a uma chave nova
// continuam comparáveis.

const PAPEIS = "ARRAY['anon', 'authenticated', 'service_role']"
const PRIV_TABELA = "ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']"

export const SQL_IMPRESSAO = `SET search_path = pg_catalog;
SELECT json_build_object(
  'funcoes', (SELECT json_object_agg(p.oid::regprocedure::text, md5(pg_get_functiondef(p.oid)) ORDER BY p.oid::regprocedure::text)
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'),
  'executam_funcoes', (SELECT json_object_agg(p.oid::regprocedure::text,
       (SELECT string_agg(r || '=' || has_function_privilege(r, p.oid, 'EXECUTE'), ',' ORDER BY r) FROM unnest(${PAPEIS}) r) ORDER BY p.oid::regprocedure::text)
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'),
  'tabelas', (SELECT json_object_agg(c.relname, json_build_object(
       'rls', c.relrowsecurity,
       'permissoes', (SELECT string_agg(r || ':' || pv || '=' || has_table_privilege(r, c.oid, pv), ',' ORDER BY r, pv)
                        FROM unnest(${PAPEIS}) r, unnest(${PRIV_TABELA}) pv),
       'colunas', (SELECT md5(string_agg(a.attname || ':' || r || ':' || pv || '=' || has_column_privilege(r, c.oid, a.attnum, pv), ',' ORDER BY a.attname, r, pv))
                     FROM pg_attribute a, unnest(${PAPEIS}) r, unnest(ARRAY['SELECT', 'INSERT', 'UPDATE']) pv
                    WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped)
     ) ORDER BY c.relname)
     FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r'),
  'restricoes', (SELECT coalesce(json_object_agg(c.conrelid::regclass::text || '.' || c.conname, md5(pg_get_constraintdef(c.oid))
       ORDER BY c.conrelid::regclass::text, c.conname), '{}')
     FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = 'public' AND c.conrelid <> 0),
  'policies', (SELECT json_object_agg(schemaname || '.' || tablename || '.' || policyname,
       md5(permissive || cmd || roles::text || coalesce(qual, '') || coalesce(with_check, '')) ORDER BY schemaname, tablename, policyname)
     FROM pg_policies WHERE schemaname = 'public'),
  'gatilhos', (SELECT coalesce(json_object_agg(c.oid::regclass::text || '.' || t.tgname, md5(pg_get_triggerdef(t.oid)) ORDER BY c.oid::regclass::text, t.tgname), '{}')
     FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
     JOIN pg_proc p ON p.oid = t.tgfoid JOIN pg_namespace pn ON pn.oid = p.pronamespace
     WHERE NOT t.tgisinternal AND (n.nspname = 'public' OR pn.nspname = 'public')),
  'gatilhos_ativos', (SELECT coalesce(json_object_agg(c.oid::regclass::text || '.' || t.tgname, t.tgenabled ORDER BY c.oid::regclass::text, t.tgname), '{}')
     FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE NOT t.tgisinternal AND n.nspname = 'public'),
  'registros_imutaveis', json_build_object(
    'movimentos_do_pedido', CASE WHEN to_regclass('public.movimentos_do_pedido') IS NOT NULL THEN
      (xpath('/row/h/text()', query_to_xml('SELECT md5(coalesce(string_agg(m::text, ''|'' ORDER BY m.id), '''')) AS h FROM public.movimentos_do_pedido m', false, true, '')))[1]::text END,
    'confirmacoes_do_pedido', CASE WHEN to_regclass('public.confirmacoes_do_pedido') IS NOT NULL THEN
      (xpath('/row/h/text()', query_to_xml('SELECT md5(coalesce(string_agg(c::text, ''|'' ORDER BY c.id), '''')) AS h FROM public.confirmacoes_do_pedido c', false, true, '')))[1]::text END,
    'devolucao_estoque', CASE WHEN EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.orders'::regclass AND attname = 'devolucao_estoque' AND NOT attisdropped) THEN
      (xpath('/row/h/text()', query_to_xml('SELECT md5(coalesce(string_agg(o.id || ''='' || o.devolucao_estoque::text, ''|'' ORDER BY o.id) FILTER (WHERE o.devolucao_estoque IS NOT NULL), '''')) AS h FROM public.orders o', false, true, '')))[1]::text END,
    'estoque_reservado', CASE WHEN EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.orders'::regclass AND attname = 'estoque_reservado' AND NOT attisdropped) THEN
      (xpath('/row/h/text()', query_to_xml('SELECT md5(coalesce(string_agg(o.id || ''='' || o.estoque_reservado::text, ''|'' ORDER BY o.id) FILTER (WHERE o.estoque_reservado IS NOT NULL), '''')) AS h FROM public.orders o', false, true, '')))[1]::text END
  ),
  'realtime', (SELECT coalesce(json_agg(schemaname || '.' || tablename ORDER BY schemaname, tablename), '[]')
     FROM pg_publication_tables WHERE pubname = 'supabase_realtime'),
  'migrations', (SELECT coalesce(json_agg(version ORDER BY version), '[]') FROM supabase_migrations.schema_migrations)
)`

/** Igualdade de JSON sem depender da ordem das chaves dos objetos. */
export function igualCanonico(a, b) {
  return canonico(a) === canonico(b)
}

function canonico(v) {
  if (Array.isArray(v)) return `[${v.map(canonico).join(",")}]`
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonico(v[k])}`).join(",")}}`
  return JSON.stringify(v)
}
