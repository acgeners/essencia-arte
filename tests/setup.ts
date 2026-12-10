// Trava de segurança dos testes unitários: nenhum deles pode alcançar um banco.
// As chaves do Supabase são apagadas do ambiente antes de cada arquivo de teste;
// um import acidental do cliente real fica sem endereço e falha, em vez de
// chegar à produção (o .env.local tem as chaves de produção).
for (const name of [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_ACCESS_TOKEN",
]) {
  delete process.env[name]
}
