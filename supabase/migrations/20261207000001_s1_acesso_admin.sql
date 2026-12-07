-- Fase S / S1 (SEC-1): só administradores têm acesso de administrador no banco.
--
-- Antes: as policies de "admin" usavam `auth.uid() IS NOT NULL`, ou seja,
-- qualquer usuário logado (e o cadastro é aberto) podia alterar catálogo,
-- estoque, pedidos e clientes. Agora exigem public.is_admin().
--
-- Quem é admin: auth.users.raw_app_meta_data->>'role' = 'admin' (o "app_metadata"
-- do Supabase Auth). Só a service role consegue gravar esse campo; o usuário não
-- consegue se promover. É a mesma fonte que o app consulta (src/lib/auth/admin.ts).
-- Para tornar alguém admin, ver README ("Administradores").
--
-- Fora do escopo (próximas etapas da Fase S): leitura pública de pedidos e
-- INSERT público nas tabelas de pedido (S2/S3).

-- 1. is_admin(): lê auth.users a cada chamada (sem atraso de token ao promover
--    ou rebaixar alguém). Nas policies vai como (SELECT public.is_admin()), para
--    o Postgres avaliar uma vez por comando e não uma vez por linha.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(
    (SELECT u.raw_app_meta_data ->> 'role' = 'admin'
       FROM auth.users u
      WHERE u.id = auth.uid()),
    false
  )
$$;

REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

-- 2. Troca as policies "admin = qualquer logado" por "admin = is_admin()".
--    Todas TO authenticated: visitante anônimo nunca é admin.
DROP POLICY IF EXISTS "Admin tem acesso total a categorias" ON categories;
CREATE POLICY "Admin gerencia categorias" ON categories FOR ALL TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "Admin tem acesso total a produtos" ON products;
CREATE POLICY "Admin gerencia produtos" ON products FOR ALL TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "Admin tem acesso total a opções" ON options;
CREATE POLICY "Admin gerencia opções" ON options FOR ALL TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "Enable all access for authenticated users on product_options" ON product_options;
CREATE POLICY "Admin gerencia opções por produto" ON product_options FOR ALL TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "Admin total em links de categorias" ON product_category_links;
CREATE POLICY "Admin gerencia categorias por produto" ON product_category_links FOR ALL TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "Admin tem acesso total ao estoque" ON inventory;
CREATE POLICY "Admin gerencia estoque" ON inventory FOR ALL TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "Admin tem acesso total a pedidos" ON orders;
CREATE POLICY "Admin gerencia pedidos" ON orders FOR ALL TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "Admin tem acesso total a itens de pedido" ON order_items;
CREATE POLICY "Admin gerencia itens de pedido" ON order_items FOR ALL TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "Admin tem acesso total a extras de pedido" ON order_item_extras;
CREATE POLICY "Admin gerencia extras de pedido" ON order_item_extras FOR ALL TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "Admin tem acesso total aos clientes" ON customers;
CREATE POLICY "Admin gerencia clientes" ON customers FOR ALL TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

-- 3. O cliente edita o próprio cadastro ("Minha conta" > nome). Antes isso só
--    funcionava por causa da policy de admin aberta. Só nome, telefone e
--    updated_at: o e-mail fica de fora porque é por ele que o checkout liga um
--    pedido a uma conta, e trocá-lo permitiria se apropriar de pedidos alheios.
CREATE POLICY "Clientes podem atualizar seus próprios dados" ON customers FOR UPDATE TO authenticated
  USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

REVOKE UPDATE ON customers FROM anon, authenticated;
GRANT UPDATE (full_name, phone, updated_at) ON customers TO authenticated;

-- 4. Estoque legível pela vitrine. O catálogo (getFullCatalog) lê o estoque dos
--    extras para marcar o que está esgotado, mas não havia leitura pública:
--    o visitante via tudo como disponível e só descobria no checkout.
CREATE POLICY "Estoque é público para leitura" ON inventory FOR SELECT
  USING (true);

-- 5. Cancelamento: de "qualquer logado" para "só admin" (complementa SEC-6).
CREATE OR REPLACE FUNCTION cancel_order_restore_stock(p_order_id uuid)
RETURNS void AS $$
DECLARE
  v_current text;
  v_item record;
  v_all_options uuid[];
  v_opt_id uuid;
  v_extra record;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'não autorizado' USING ERRCODE = '42501';
  END IF;

  SELECT status INTO v_current FROM orders WHERE id = p_order_id;

  -- Pedido inexistente ou já cancelado: nada a fazer (evita devolução dupla)
  IF v_current IS NULL OR v_current = 'cancelled' THEN
    RETURN;
  END IF;

  FOR v_item IN
    SELECT id, primary_color_id, secondary_color_id, glitter_id,
           tassel_color_id, packaging_id, shipping_id
    FROM order_items
    WHERE order_id = p_order_id
  LOOP
    -- Opções simples do item
    v_all_options := ARRAY[
      v_item.primary_color_id, v_item.secondary_color_id, v_item.glitter_id,
      v_item.tassel_color_id, v_item.packaging_id, v_item.shipping_id
    ];
    FOR i IN 1 .. array_length(v_all_options, 1) LOOP
      v_opt_id := v_all_options[i];
      IF v_opt_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM options WHERE id = v_opt_id AND is_tangible = true
      ) THEN
        UPDATE inventory SET quantity = quantity + 1 WHERE option_id = v_opt_id;
      END IF;
    END LOOP;

    -- Extras do item
    FOR v_extra IN
      SELECT extra_option_id FROM order_item_extras WHERE order_item_id = v_item.id
    LOOP
      IF EXISTS (
        SELECT 1 FROM options WHERE id = v_extra.extra_option_id AND is_tangible = true
      ) THEN
        UPDATE inventory SET quantity = quantity + 1 WHERE option_id = v_extra.extra_option_id;
      END IF;
    END LOOP;
  END LOOP;

  UPDATE orders SET status = 'cancelled', updated_at = NOW() WHERE id = p_order_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION cancel_order_restore_stock(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION cancel_order_restore_stock(uuid) TO authenticated;

-- 6. Endurecimento: função de trigger SECURITY DEFINER sem search_path fixo.
ALTER FUNCTION public.handle_new_user() SET search_path = public;
