export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      categories: {
        Row: {
          created_at: string | null
          id: string
          name: string
          slug: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          name: string
          slug: string
        }
        Update: {
          created_at?: string | null
          id?: string
          name?: string
          slug?: string
        }
        Relationships: []
      }
      confirmacoes_do_pedido: {
        Row: {
          chave: string
          declaracao: string | null
          id: string
          liquido: number
          order_id: string
          recebimento_id: string | null
          registrado_em: string
          registrado_por: string
          saldo_declarado: number | null
          status_anterior: string
          tipo: string
        }
        Insert: {
          chave: string
          declaracao?: string | null
          id?: string
          liquido: number
          order_id: string
          recebimento_id?: string | null
          registrado_em?: string
          registrado_por: string
          saldo_declarado?: number | null
          status_anterior: string
          tipo: string
        }
        Update: {
          chave?: string
          declaracao?: string | null
          id?: string
          liquido?: number
          order_id?: string
          recebimento_id?: string | null
          registrado_em?: string
          registrado_por?: string
          saldo_declarado?: number | null
          status_anterior?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "confirmacoes_do_pedido_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "confirmacoes_do_pedido_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "situacao_financeira"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "confirmacoes_do_pedido_recebimento_id_fkey"
            columns: ["recebimento_id"]
            isOneToOne: false
            referencedRelation: "movimentos_do_pedido"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_addresses: {
        Row: {
          city: string
          complement: string | null
          created_at: string | null
          customer_id: string
          district: string
          id: string
          is_default: boolean
          label: string | null
          number: string
          state: string
          street: string
          updated_at: string | null
          zip_code: string
        }
        ComputedFields: never
        Insert: {
          city: string
          complement?: string | null
          created_at?: string | null
          customer_id: string
          district: string
          id?: string
          is_default?: boolean
          label?: string | null
          number: string
          state: string
          street: string
          updated_at?: string | null
          zip_code: string
        }
        Update: {
          city?: string
          complement?: string | null
          created_at?: string | null
          customer_id?: string
          district?: string
          id?: string
          is_default?: boolean
          label?: string | null
          number?: string
          state?: string
          street?: string
          updated_at?: string | null
          zip_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_addresses_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          created_at: string | null
          email: string
          full_name: string
          id: string
          phone: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          email: string
          full_name: string
          id: string
          phone?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          email?: string
          full_name?: string
          id?: string
          phone?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      inventory: {
        Row: {
          id: string
          option_id: string | null
          quantity: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          option_id?: string | null
          quantity?: number | null
          updated_at?: string | null
        }
        Update: {
          id?: string
          option_id?: string | null
          quantity?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_option_id_fkey"
            columns: ["option_id"]
            isOneToOne: true
            referencedRelation: "options"
            referencedColumns: ["id"]
          },
        ]
      }
      livro_financeiro: {
        Row: {
          id: boolean
          inicio: string
        }
        Insert: {
          id?: boolean
          inicio?: string
        }
        Update: {
          id?: boolean
          inicio?: string
        }
        Relationships: []
      }
      movimentos_do_pedido: {
        Row: {
          anula_id: string | null
          chave: string
          consentimento: Json | null
          data_no_banco: string | null
          devolve_id: string | null
          id: string
          id_transacao: string | null
          meio: string | null
          motivo: string | null
          observacao: string | null
          order_id: string
          par_id: string | null
          pedido_relacionado: string | null
          registrado_em: string
          registrado_por: string
          tipo: string
          valor: number | null
        }
        Insert: {
          anula_id?: string | null
          chave: string
          consentimento?: Json | null
          data_no_banco?: string | null
          devolve_id?: string | null
          id?: string
          id_transacao?: string | null
          meio?: string | null
          motivo?: string | null
          observacao?: string | null
          order_id: string
          par_id?: string | null
          pedido_relacionado?: string | null
          registrado_em?: string
          registrado_por: string
          tipo: string
          valor?: number | null
        }
        Update: {
          anula_id?: string | null
          chave?: string
          consentimento?: Json | null
          data_no_banco?: string | null
          devolve_id?: string | null
          id?: string
          id_transacao?: string | null
          meio?: string | null
          motivo?: string | null
          observacao?: string | null
          order_id?: string
          par_id?: string | null
          pedido_relacionado?: string | null
          registrado_em?: string
          registrado_por?: string
          tipo?: string
          valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "movimentos_do_pedido_anula_id_fkey"
            columns: ["anula_id"]
            isOneToOne: true
            referencedRelation: "movimentos_do_pedido"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimentos_do_pedido_devolve_id_fkey"
            columns: ["devolve_id"]
            isOneToOne: false
            referencedRelation: "movimentos_do_pedido"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimentos_do_pedido_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimentos_do_pedido_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "situacao_financeira"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "movimentos_do_pedido_pedido_relacionado_fkey"
            columns: ["pedido_relacionado"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimentos_do_pedido_pedido_relacionado_fkey"
            columns: ["pedido_relacionado"]
            isOneToOne: false
            referencedRelation: "situacao_financeira"
            referencedColumns: ["order_id"]
          },
        ]
      }
      options: {
        Row: {
          created_at: string | null
          id: string
          is_active: boolean | null
          is_tangible: boolean | null
          name: string
          price: number | null
          type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          is_tangible?: boolean | null
          name: string
          price?: number | null
          type: string
        }
        Update: {
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          is_tangible?: boolean | null
          name?: string
          price?: number | null
          type?: string
        }
        Relationships: []
      }
      order_item_extras: {
        Row: {
          extra_option_id: string
          order_item_id: string
          price: number
        }
        ComputedFields: never
        Insert: {
          extra_option_id: string
          order_item_id: string
          price: number
        }
        Update: {
          extra_option_id?: string
          order_item_id?: string
          price?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_item_extras_extra_option_id_fkey"
            columns: ["extra_option_id"]
            isOneToOne: false
            referencedRelation: "options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_item_extras_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          created_at: string | null
          glitter_id: string | null
          id: string
          linha_hash: string | null
          order_id: string | null
          packaging_id: string | null
          personalization_name: string | null
          price: number
          primary_color_id: string | null
          product_id: string | null
          secondary_color_id: string | null
          shipping_id: string | null
          tassel_color_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          glitter_id?: string | null
          id?: string
          linha_hash?: string | null
          order_id?: string | null
          packaging_id?: string | null
          personalization_name?: string | null
          price: number
          primary_color_id?: string | null
          product_id?: string | null
          secondary_color_id?: string | null
          shipping_id?: string | null
          tassel_color_id?: string | null
        }
        Update: {
          created_at?: string | null
          glitter_id?: string | null
          id?: string
          linha_hash?: string | null
          order_id?: string | null
          packaging_id?: string | null
          personalization_name?: string | null
          price?: number
          primary_color_id?: string | null
          product_id?: string | null
          secondary_color_id?: string | null
          shipping_id?: string | null
          tassel_color_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_items_glitter_id_fkey"
            columns: ["glitter_id"]
            isOneToOne: false
            referencedRelation: "options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_packaging_id_fkey"
            columns: ["packaging_id"]
            isOneToOne: false
            referencedRelation: "options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_primary_color_id_fkey"
            columns: ["primary_color_id"]
            isOneToOne: false
            referencedRelation: "options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_secondary_color_id_fkey"
            columns: ["secondary_color_id"]
            isOneToOne: false
            referencedRelation: "options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_shipping_id_fkey"
            columns: ["shipping_id"]
            isOneToOne: false
            referencedRelation: "options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_tassel_color_id_fkey"
            columns: ["tassel_color_id"]
            isOneToOne: false
            referencedRelation: "options"
            referencedColumns: ["id"]
          },
        ]
      }
      order_status_transitions: {
        Row: {
          from_status: string
          to_status: string
        }
        ComputedFields: never
        Insert: {
          from_status: string
          to_status: string
        }
        Update: {
          from_status?: string
          to_status?: string
        }
        Relationships: []
      }
      orders: {
        Row: {
          balance: number
          code: string
          conteudo_hash: string | null
          created_at: string | null
          customer_email: string | null
          customer_id: string | null
          customer_name: string
          customer_notes: string | null
          customer_phone: string
          deposit: number
          devolucao_estoque: Json | null
          estoque_reservado: Json | null
          id: string
          pix_copia_e_cola: string | null
          pix_txid: string | null
          shipping_city: string | null
          shipping_complement: string | null
          shipping_cost: number
          shipping_district: string | null
          shipping_number: string | null
          shipping_state: string | null
          shipping_street: string | null
          shipping_zip_code: string | null
          status: string
          subtotal: number
          total: number
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          balance: number
          code: string
          conteudo_hash?: string | null
          created_at?: string | null
          customer_email?: string | null
          customer_id?: string | null
          customer_name: string
          customer_notes?: string | null
          customer_phone: string
          deposit: number
          devolucao_estoque?: Json | null
          estoque_reservado?: Json | null
          id?: string
          pix_copia_e_cola?: string | null
          pix_txid?: string | null
          shipping_city?: string | null
          shipping_complement?: string | null
          shipping_cost?: number
          shipping_district?: string | null
          shipping_number?: string | null
          shipping_state?: string | null
          shipping_street?: string | null
          shipping_zip_code?: string | null
          status?: string
          subtotal: number
          total: number
          updated_at?: string | null
        }
        Update: {
          balance?: number
          code?: string
          conteudo_hash?: string | null
          created_at?: string | null
          customer_email?: string | null
          customer_id?: string | null
          customer_name?: string
          customer_notes?: string | null
          customer_phone?: string
          deposit?: number
          devolucao_estoque?: Json | null
          estoque_reservado?: Json | null
          id?: string
          pix_copia_e_cola?: string | null
          pix_txid?: string | null
          shipping_city?: string | null
          shipping_complement?: string | null
          shipping_cost?: number
          shipping_district?: string | null
          shipping_number?: string | null
          shipping_state?: string | null
          shipping_street?: string | null
          shipping_zip_code?: string | null
          status?: string
          subtotal?: number
          total?: number
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      product_options: {
        Row: {
          option_id: string
          product_id: string
        }
        ComputedFields: never
        Insert: {
          option_id: string
          product_id: string
        }
        Update: {
          option_id?: string
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_options_option_id_fkey"
            columns: ["option_id"]
            isOneToOne: false
            referencedRelation: "options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_options_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          base_price: number
          category_id: string | null
          created_at: string | null
          id: string
          images: string[] | null
          name: string
          option_ids: string[] | null
          production_days_max: number
          production_days_min: number
        }
        ComputedFields: never
        Insert: {
          base_price: number
          category_id?: string | null
          created_at?: string | null
          id?: string
          images?: string[] | null
          name: string
          option_ids?: string[] | null
          production_days_max?: number
          production_days_min?: number
        }
        Update: {
          base_price?: number
          category_id?: string | null
          created_at?: string | null
          id?: string
          images?: string[] | null
          name?: string
          option_ids?: string[] | null
          production_days_max?: number
          production_days_min?: number
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      situacao_financeira: {
        Row: {
          anterior_ao_livro: boolean | null
          anulacoes: number | null
          aplicado_entrada: number | null
          aplicado_saida: number | null
          code: string | null
          created_at: string | null
          customer_name: string | null
          deposit: number | null
          lancamentos: number | null
          liquido: number | null
          order_id: string | null
          recebido: number | null
          saidas: number | null
          situacao: string | null
          status: string | null
          total: number | null
          valor_pendente: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      anular_movimento: {
        Args: {
          p_chave?: string
          p_confirmo_inconsistencia?: boolean
          p_motivo: string
          p_movimento: string
        }
        Returns: Json
      }
      aplicar_valor: {
        Args: {
          p_chave?: string
          p_confirmo_titulares_diferentes?: boolean
          p_consentimento: Json
          p_destino: string
          p_origem: string
          p_valor: number
        }
        Returns: Json
      }
      cancel_order_restore_stock: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      cancelar_pedido: {
        Args: { p_devolver?: Json; p_pedido: string; p_status_esperado: string }
        Returns: Json
      }
      compra_existente: {
        Args: {
          p_conteudo_hash: string
          p_hashes: string[]
          p_order_id: string
        }
        Returns: string
      }
      conciliacao: { Args: { p_ate: string; p_de: string }; Returns: Json }
      confirmar_entrega: {
        Args: {
          p_chave?: string
          p_confirmo_repetido?: boolean
          p_confirmo_saldo?: boolean
          p_declaracao?: string
          p_pedido: string
          p_recebimento?: Json
          p_status_esperado: string
        }
        Returns: Json
      }
      confirmar_pagamento: {
        Args: {
          p_chave?: string
          p_confirmo_repetido?: boolean
          p_pedido: string
          p_recebimento?: Json
          p_status_esperado: string
        }
        Returns: Json
      }
      create_order_from_cart: {
        Args: {
          p_balance: number
          p_code?: string
          p_conteudo_hash?: string
          p_customer_email: string
          p_customer_id: string
          p_customer_name: string
          p_customer_notes: string
          p_customer_phone: string
          p_deposit: number
          p_items: Json
          p_origem?: Json
          p_pix_copia_e_cola?: string
          p_pix_txid?: string
          p_shipping_address: Json
          p_shipping_cost: number
          p_shipping_id: string
          p_subtotal: number
          p_total: number
        }
        Returns: string
      }
      entrada_recebida: {
        Args: { p_codigos: string[] }
        Returns: {
          codigo: string
          falta_entrada: number
          recebido: number
        }[]
      }
      estado_protecao_compras: { Args: Record<PropertyKey, never>; Returns: Json }
      estoque_reservado_valido: { Args: { r: Json }; Returns: boolean }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      pix_confere: {
        Args: { p_payload: string; p_txid: string; p_valor: number }
        Returns: boolean
      }
      pendencias_financeiras: { Args: { p_situacoes: string[] }; Returns: Json }
      pix_devolviveis: { Args: { p_pedido: string }; Returns: Json }
      registrar_recebimento: {
        Args: {
          p_chave?: string
          p_confirmo_repetido?: boolean
          p_data: string
          p_id_transacao?: string
          p_meio: string
          p_observacao?: string
          p_pedido: string
          p_valor: number
        }
        Returns: Json
      }
      registrar_saida: {
        Args: {
          p_chave?: string
          p_confirmo_inconsistencia?: boolean
          p_confirmo_repetido?: boolean
          p_data: string
          p_devolve?: string
          p_id_transacao?: string
          p_meio: string
          p_motivo: string
          p_observacao?: string
          p_pedido: string
          p_valor: number
        }
        Returns: Json
      }
      registrar_recusa_limite: { Args: { p_tipo: string }; Returns: undefined }
      resumo_financeiro: {
        Args: { p_ate: string; p_de: string }
        Returns: Json
      }
      telefone_normalizado: { Args: { p: string }; Returns: string }
      track_order: {
        Args: { p_code: string }
        Returns: {
          code: string
          created_at: string
          product_name: string
          status: string
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
