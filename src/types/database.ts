export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      catalogo_versao: {
        Row: {
          alterado_em: string
          id: boolean
          versao: number
        }
        Insert: {
          alterado_em?: string
          id?: boolean
          versao?: number
        }
        Update: {
          alterado_em?: string
          id?: boolean
          versao?: number
        }
        Relationships: []
      }
      categories: {
        Row: {
          created_at: string | null
          id: string
          name: string
          slug: string
        }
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
      compras_por_origem: {
        Row: {
          criado_em: string
          order_id: string
          origem: string | null
          situacao: string
        }
        Insert: {
          criado_em?: string
          order_id: string
          origem?: string | null
          situacao: string
        }
        Update: {
          criado_em?: string
          order_id?: string
          origem?: string | null
          situacao?: string
        }
        Relationships: [
          {
            foreignKeyName: "compras_por_origem_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compras_por_origem_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "situacao_financeira"
            referencedColumns: ["order_id"]
          },
        ]
      }
      configuracao_loja: {
        Row: {
          alterado_em: string
          id: boolean
          modo_demonstracao: boolean
        }
        Insert: {
          alterado_em?: string
          id?: boolean
          modo_demonstracao?: boolean
        }
        Update: {
          alterado_em?: string
          id?: boolean
          modo_demonstracao?: boolean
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
      ia_chamadas: {
        Row: {
          caminho: string | null
          chave: string
          com_instrucoes: boolean
          concluida_em: string | null
          conta: string
          criada_em: string
          custo_real: number | null
          custo_reservado: number
          erro: string | null
          estado: string
          ferramenta: string
          id: number
          modelo: string
          modo: string
          paleta: string | null
          pedido: string | null
          presets_versao: string
          produto: string | null
          resultado_sha256: string | null
          revisada_em: string | null
          uso: Json | null
        }
        Insert: {
          caminho?: string | null
          chave: string
          com_instrucoes?: boolean
          concluida_em?: string | null
          conta: string
          criada_em?: string
          custo_real?: number | null
          custo_reservado: number
          erro?: string | null
          estado?: string
          ferramenta: string
          id?: never
          modelo: string
          modo: string
          paleta?: string | null
          pedido?: string | null
          presets_versao: string
          produto?: string | null
          resultado_sha256?: string | null
          revisada_em?: string | null
          uso?: Json | null
        }
        Update: {
          caminho?: string | null
          chave?: string
          com_instrucoes?: boolean
          concluida_em?: string | null
          conta?: string
          criada_em?: string
          custo_real?: number | null
          custo_reservado?: number
          erro?: string | null
          estado?: string
          ferramenta?: string
          id?: never
          modelo?: string
          modo?: string
          paleta?: string | null
          pedido?: string | null
          presets_versao?: string
          produto?: string | null
          resultado_sha256?: string | null
          revisada_em?: string | null
          uso?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "ia_chamadas_produto_fkey"
            columns: ["produto"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      imagens_descartadas: {
        Row: {
          caminho: string
          motivo: string
          registrada_em: string
          removida_em: string | null
          reservada_em: string | null
          tentativas: number
          ultimo_erro: string | null
        }
        Insert: {
          caminho: string
          motivo: string
          registrada_em?: string
          removida_em?: string | null
          reservada_em?: string | null
          tentativas?: number
          ultimo_erro?: string | null
        }
        Update: {
          caminho?: string
          motivo?: string
          registrada_em?: string
          removida_em?: string | null
          reservada_em?: string | null
          tentativas?: number
          ultimo_erro?: string | null
        }
        Relationships: []
      }
      inventory: {
        Row: {
          id: string
          option_id: string | null
          quantity: number
          updated_at: string | null
        }
        Insert: {
          id?: string
          option_id?: string | null
          quantity?: number
          updated_at?: string | null
        }
        Update: {
          id?: string
          option_id?: string | null
          quantity?: number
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
          cor_hex: string | null
          created_at: string | null
          id: string
          is_active: boolean | null
          is_tangible: boolean | null
          name: string
          price: number
          type: string
        }
        Insert: {
          cor_hex?: string | null
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          is_tangible?: boolean | null
          name: string
          price?: number
          type: string
        }
        Update: {
          cor_hex?: string | null
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          is_tangible?: boolean | null
          name?: string
          price?: number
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
          personalizacao: Json | null
          personalization_name: string | null
          price: number
          primary_color_id: string | null
          product_id: string | null
          secondary_color_id: string | null
          shipping_id: string | null
          tassel_color_id: string | null
        }
        Insert: {
          created_at?: string | null
          glitter_id?: string | null
          id?: string
          linha_hash?: string | null
          order_id?: string | null
          packaging_id?: string | null
          personalizacao?: Json | null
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
          personalizacao?: Json | null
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
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "situacao_financeira"
            referencedColumns: ["order_id"]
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
      padrao_opcoes: {
        Row: {
          categoria: string
          opcao: string
        }
        Insert: {
          categoria: string
          opcao: string
        }
        Update: {
          categoria?: string
          opcao?: string
        }
        Relationships: [
          {
            foreignKeyName: "padrao_opcoes_categoria_fkey"
            columns: ["categoria"]
            isOneToOne: false
            referencedRelation: "padroes_personalizacao"
            referencedColumns: ["categoria"]
          },
          {
            foreignKeyName: "padrao_opcoes_opcao_fkey"
            columns: ["opcao"]
            isOneToOne: false
            referencedRelation: "options"
            referencedColumns: ["id"]
          },
        ]
      }
      padrao_referencias: {
        Row: {
          campo: string
          categoria: string
          id: number
          opcao: string
          uso: string
          vinculo_categoria: string | null
        }
        Insert: {
          campo: string
          categoria: string
          id?: never
          opcao: string
          uso: string
          vinculo_categoria?: string | null
        }
        Update: {
          campo?: string
          categoria?: string
          id?: never
          opcao?: string
          uso?: string
          vinculo_categoria?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "padrao_referencias_categoria_fkey"
            columns: ["categoria"]
            isOneToOne: false
            referencedRelation: "padroes_personalizacao"
            referencedColumns: ["categoria"]
          },
          {
            foreignKeyName: "padrao_referencias_opcao_fkey"
            columns: ["opcao"]
            isOneToOne: false
            referencedRelation: "options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "padrao_referencias_vinculo_fkey"
            columns: ["vinculo_categoria", "opcao"]
            isOneToOne: false
            referencedRelation: "padrao_opcoes"
            referencedColumns: ["categoria", "opcao"]
          },
        ]
      }
      padrao_seguidores: {
        Row: {
          categoria: string
          desde: string
          mapa: Json
          produto: string
        }
        Insert: {
          categoria: string
          desde?: string
          mapa?: Json
          produto: string
        }
        Update: {
          categoria?: string
          desde?: string
          mapa?: Json
          produto?: string
        }
        Relationships: [
          {
            foreignKeyName: "padrao_seguidores_categoria_fkey"
            columns: ["categoria"]
            isOneToOne: false
            referencedRelation: "padroes_personalizacao"
            referencedColumns: ["categoria"]
          },
          {
            foreignKeyName: "padrao_seguidores_produto_fkey"
            columns: ["produto", "categoria"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id", "category_id"]
          },
        ]
      }
      padrao_versoes: {
        Row: {
          categoria: string
          ultima: number
        }
        Insert: {
          categoria: string
          ultima: number
        }
        Update: {
          categoria?: string
          ultima?: number
        }
        Relationships: [
          {
            foreignKeyName: "padrao_versoes_categoria_fkey"
            columns: ["categoria"]
            isOneToOne: true
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      padroes_personalizacao: {
        Row: {
          alterado_em: string
          categoria: string
          criado_em: string
          personalizacao: Json
        }
        Insert: {
          alterado_em?: string
          categoria: string
          criado_em?: string
          personalizacao: Json
        }
        Update: {
          alterado_em?: string
          categoria?: string
          criado_em?: string
          personalizacao?: Json
        }
        Relationships: [
          {
            foreignKeyName: "padroes_personalizacao_categoria_fkey"
            columns: ["categoria"]
            isOneToOne: true
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      personalizacao_historico: {
        Row: {
          configuracao: Json
          gravado_em: string
          gravado_por: string | null
          id: number
          produto: string
          versao: number
        }
        Insert: {
          configuracao: Json
          gravado_em?: string
          gravado_por?: string | null
          id?: never
          produto: string
          versao: number
        }
        Update: {
          configuracao?: Json
          gravado_em?: string
          gravado_por?: string | null
          id?: never
          produto?: string
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "personalizacao_historico_produto_fkey"
            columns: ["produto"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      personalizacao_referencias: {
        Row: {
          campo: string
          id: number
          opcao: string
          produto: string
          uso: string
          vinculo_produto: string | null
        }
        Insert: {
          campo: string
          id?: never
          opcao: string
          produto: string
          uso: string
          vinculo_produto?: string | null
        }
        Update: {
          campo?: string
          id?: never
          opcao?: string
          produto?: string
          uso?: string
          vinculo_produto?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "personalizacao_referencias_opcao_fkey"
            columns: ["opcao"]
            isOneToOne: false
            referencedRelation: "options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personalizacao_referencias_produto_fkey"
            columns: ["produto"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personalizacao_referencias_vinculo_fkey"
            columns: ["vinculo_produto", "opcao"]
            isOneToOne: false
            referencedRelation: "product_options"
            referencedColumns: ["product_id", "option_id"]
          },
        ]
      }
      product_options: {
        Row: {
          option_id: string
          product_id: string
        }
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
          descricao: string
          id: string
          images: string[] | null
          name: string
          personalizacao: Json
          production_days_max: number
          production_days_min: number
          situacao: string
        }
        Insert: {
          base_price: number
          category_id?: string | null
          created_at?: string | null
          descricao?: string
          id?: string
          images?: string[] | null
          name: string
          personalizacao: Json
          production_days_max?: number
          production_days_min?: number
          situacao?: string
        }
        Update: {
          base_price?: number
          category_id?: string | null
          created_at?: string | null
          descricao?: string
          id?: string
          images?: string[] | null
          name?: string
          personalizacao?: Json
          production_days_max?: number
          production_days_min?: number
          situacao?: string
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
      recusas_por_limite: {
        Row: {
          criado_em: string
          id: number
          tipo: string
        }
        Insert: {
          criado_em?: string
          id?: number
          tipo: string
        }
        Update: {
          criado_em?: string
          id?: number
          tipo?: string
        }
        Relationships: []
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
      alterar_situacao_produto: {
        Args: {
          p_de: string
          p_para: string
          p_produto: string
          p_versao_esperada: number
        }
        Returns: string
      }
      alterar_vinculos_da_opcao: {
        Args: { p_adicionar: string[]; p_opcao: string; p_remover: string[] }
        Returns: undefined
      }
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
      caminho_da_imagem: { Args: { p_url: string }; Returns: string }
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
          p_catalogo_versao?: number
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
      criar_padrao_do_produto: {
        Args: { p_produto: string; p_seguir: boolean; p_versao_produto: number }
        Returns: number
      }
      devolucao_estoque_valida: { Args: { d: Json }; Returns: boolean }
      entrada_recebida: {
        Args: { p_codigos: string[] }
        Returns: {
          codigo: string
          falta_entrada: number
          recebido: number
        }[]
      }
      estado_protecao_compras: { Args: never; Returns: Json }
      estoque_reservado_valido: { Args: { r: Json }; Returns: boolean }
      excluir_categoria: {
        Args: { p_categoria: string; p_versao_padrao: number }
        Returns: undefined
      }
      excluir_produto: {
        Args: { p_produto: string; p_versao_esperada: number }
        Returns: undefined
      }
      ia_concluir: {
        Args: {
          p_conta: string
          p_custo_real: number
          p_erro: string
          p_estado: string
          p_id: number
          p_pedido: string
          p_sha256: string
          p_uso: Json
        }
        Returns: boolean
      }
      ia_impressoes_conhecidas: {
        Args: { p_conta: string; p_sha256: string[] }
        Returns: string[]
      }
      ia_inicio_do_mes: { Args: never; Returns: string }
      ia_registrar_caminho: {
        Args: { p_caminho: string; p_conta: string; p_sha256: string }
        Returns: boolean
      }
      ia_reservar: {
        Args: {
          p_chave: string
          p_com_instrucoes: boolean
          p_conta: string
          p_ferramenta: string
          p_limite_dolares: number
          p_limite_geracoes: number
          p_modelo: string
          p_modo: string
          p_paleta: string
          p_presets_versao: string
          p_produto: string
          p_reserva: number
        }
        Returns: Json
      }
      ia_resumo_do_mes: { Args: { p_ferramenta: string }; Returns: Json }
      instantaneo_valido: { Args: { p: Json }; Returns: boolean }
      is_admin: { Args: never; Returns: boolean }
      limpar_dados_de_origem: { Args: never; Returns: Json }
      liquido_do_pedido: { Args: { p_pedido: string }; Returns: number }
      livro_conferir_lancamento: {
        Args: {
          p_data: string
          p_id_transacao: string
          p_meio: string
          p_observacao: string
          p_pedido: string
          p_valor: number
        }
        Returns: string
      }
      livro_conferir_transacao: { Args: { p_id: string }; Returns: undefined }
      livro_mesmo_recebimento: {
        Args: { p_mov: string; p_rec: Json }
        Returns: boolean
      }
      livro_recebimento_informado: {
        Args: {
          p_chave: string
          p_confirmo_repetido: boolean
          p_pedido: string
          p_recebimento: Json
        }
        Returns: string
      }
      movimento_efetivo: { Args: { p_id: string }; Returns: boolean }
      padrao_confere_vinculo: {
        Args: { p_entra: boolean; p_opcao: string; p_produto: string }
        Returns: undefined
      }
      padrao_mapa_problemas: {
        Args: { p_atual: Json; p_mapa: Json; p_padrao: Json }
        Returns: string[]
      }
      padrao_propagar: { Args: { p_categoria: string }; Returns: number }
      padrao_proxima_versao: { Args: { p_categoria: string }; Returns: number }
      padrao_sincronizar_vinculos: {
        Args: { p_categoria: string; p_produto: string }
        Returns: boolean
      }
      padrao_vinculos_diferentes: {
        Args: { p_categoria: string; p_produto: string }
        Returns: boolean
      }
      pendencias_financeiras: { Args: { p_situacoes: string[] }; Returns: Json }
      personalizacao_condicao_problemas: {
        Args: { p_cond: Json; p_onde: string; p_vistos: Json }
        Returns: string[]
      }
      personalizacao_e_inicial: { Args: { p: Json }; Returns: boolean }
      personalizacao_inteiro: {
        Args: { j: Json; maximo: number; minimo: number }
        Returns: boolean
      }
      personalizacao_modelo: { Args: { p_ids: string[] }; Returns: Json }
      personalizacao_padrao: { Args: never; Returns: Json }
      personalizacao_papeis: {
        Args: { p_config: Json }
        Returns: {
          campo: string
          id: string
          ordem: number
          papel: string
          tipo: string
        }[]
      }
      personalizacao_preco: { Args: { j: Json }; Returns: boolean }
      personalizacao_problemas: { Args: { p_doc: Json }; Returns: string[] }
      personalizacao_remapeada: {
        Args: { p_config: Json; p_mapa: Json }
        Returns: Json
      }
      personalizacao_remapear_condicao: {
        Args: { p_cond: Json; p_mapa: Json }
        Returns: Json
      }
      personalizacao_remapear_id: {
        Args: { p_id: Json; p_mapa: Json }
        Returns: Json
      }
      personalizacao_texto: {
        Args: { j: Json; maximo: number; minimo: number }
        Returns: boolean
      }
      personalizacao_tipos: { Args: never; Returns: string[] }
      personalizacao_uuid: { Args: { j: Json }; Returns: boolean }
      piso_de_reversao: { Args: never; Returns: Json }
      pix_confere: {
        Args: { p_payload: string; p_txid: string; p_valor: number }
        Returns: boolean
      }
      pix_devolviveis: { Args: { p_pedido: string }; Returns: Json }
      produtos_dos_meus_pedidos: {
        Args: never
        Returns: {
          nome: string
          produto: string
        }[]
      }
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
      registrar_recusa_limite: { Args: { p_tipo: string }; Returns: undefined }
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
      remover_padrao: {
        Args: { p_categoria: string; p_versao_padrao: number }
        Returns: number
      }
      reservar_imagens_para_remocao: {
        Args: { p_limite: number }
        Returns: {
          caminho: string
          tentativas: number
        }[]
      }
      resumo_financeiro: {
        Args: { p_ate: string; p_de: string }
        Returns: Json
      }
      salvar_padrao: {
        Args: {
          p_categoria: string
          p_personalizacao: Json
          p_versao_esperada: number
          p_vinculos_adicionar: string[]
          p_vinculos_remover: string[]
        }
        Returns: Json
      }
      salvar_produto: {
        Args: {
          p_dados: Json
          p_produto: string
          p_tipos_editados: string[]
          p_versao_esperada?: number
        }
        Returns: string
      }
      seguir_padrao: {
        Args: {
          p_mapa: Json
          p_produto: string
          p_versao_padrao: number
          p_versao_produto: number
        }
        Returns: number
      }
      telefone_normalizado: { Args: { p: string }; Returns: string }
      tem_imagem: { Args: { p_imagens: string[] }; Returns: boolean }
      tornar_independente: {
        Args: { p_produto: string; p_versao_produto: number }
        Returns: number
      }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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

