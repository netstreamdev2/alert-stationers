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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      audit_log: {
        Row: {
          action: string
          actor: string | null
          actor_role: string
          at: string
          id: number
          new_row: Json | null
          old_row: Json | null
          row_key: string | null
          table_name: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          actor_role: string
          at?: string
          id?: never
          new_row?: Json | null
          old_row?: Json | null
          row_key?: string | null
          table_name?: string | null
        }
        Update: {
          action?: string
          actor?: string | null
          actor_role?: string
          at?: string
          id?: never
          new_row?: Json | null
          old_row?: Json | null
          row_key?: string | null
          table_name?: string | null
        }
        Relationships: []
      }
      cart_lines: {
        Row: {
          added_at: string
          cart_id: string
          qty: number
          updated_at: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          cart_id: string
          qty: number
          updated_at?: string
          variant_id: string
        }
        Update: {
          added_at?: string
          cart_id?: string
          qty?: number
          updated_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cart_lines_cart_id_fkey"
            columns: ["cart_id"]
            isOneToOne: false
            referencedRelation: "carts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cart_lines_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variants"
            referencedColumns: ["id"]
          },
        ]
      }
      carts: {
        Row: {
          created_at: string
          holds_expire_at: string | null
          id: string
          owner_id: string
          status: Database["public"]["Enums"]["cart_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          holds_expire_at?: string | null
          id?: string
          owner_id: string
          status?: Database["public"]["Enums"]["cart_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          holds_expire_at?: string | null
          id?: string
          owner_id?: string
          status?: Database["public"]["Enums"]["cart_status"]
          updated_at?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          active: boolean
          blurb: string
          name: string
          position: number
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          blurb?: string
          name: string
          position?: number
          slug: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          blurb?: string
          name?: string
          position?: number
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      content_documents: {
        Row: {
          created_at: string
          key: string
          kind: Database["public"]["Enums"]["content_kind"]
          published_at: string | null
          published_version: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          key: string
          kind: Database["public"]["Enums"]["content_kind"]
          published_at?: string | null
          published_version?: number | null
        }
        Update: {
          created_at?: string
          key?: string
          kind?: Database["public"]["Enums"]["content_kind"]
          published_at?: string | null
          published_version?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "content_documents_key_published_version_fkey"
            columns: ["key", "published_version"]
            isOneToOne: false
            referencedRelation: "content_versions"
            referencedColumns: ["document_key", "version"]
          },
        ]
      }
      content_drafts: {
        Row: {
          body: NonNullable<Json>
          document_key: string
          revision: number
          schema_version: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          body: NonNullable<Json>
          document_key: string
          revision?: number
          schema_version: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          body?: NonNullable<Json>
          document_key?: string
          revision?: number
          schema_version?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "content_drafts_document_key_fkey"
            columns: ["document_key"]
            isOneToOne: true
            referencedRelation: "content_documents"
            referencedColumns: ["key"]
          },
        ]
      }
      content_versions: {
        Row: {
          body: NonNullable<Json>
          created_at: string
          created_by: string | null
          document_key: string
          note: string | null
          schema_version: number
          version: number
        }
        ComputedFields: never
        Insert: {
          body: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          document_key: string
          note?: string | null
          schema_version: number
          version: number
        }
        Update: {
          body?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          document_key?: string
          note?: string | null
          schema_version?: number
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "content_versions_document_key_fkey"
            columns: ["document_key"]
            isOneToOne: false
            referencedRelation: "content_documents"
            referencedColumns: ["key"]
          },
        ]
      }
      locations: {
        Row: {
          active: boolean
          code: string
          created_at: string
          fulfils_online: boolean
          id: string
          is_demo: boolean
          kind: Database["public"]["Enums"]["location_kind"]
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          fulfils_online?: boolean
          id?: string
          is_demo?: boolean
          kind: Database["public"]["Enums"]["location_kind"]
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          fulfils_online?: boolean
          id?: string
          is_demo?: boolean
          kind?: Database["public"]["Enums"]["location_kind"]
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      media_assets: {
        Row: {
          alt: string
          created_at: string
          created_by: string | null
          focal_x: number
          focal_y: number
          height: number
          id: string
          path: string
          updated_at: string
          width: number
        }
        ComputedFields: never
        Insert: {
          alt: string
          created_at?: string
          created_by?: string | null
          focal_x?: number
          focal_y?: number
          height: number
          id?: string
          path: string
          updated_at?: string
          width: number
        }
        Update: {
          alt?: string
          created_at?: string
          created_by?: string | null
          focal_x?: number
          focal_y?: number
          height?: number
          id?: string
          path?: string
          updated_at?: string
          width?: number
        }
        Relationships: []
      }
      order_events: {
        Row: {
          actor: string | null
          at: string
          id: number
          kind: string
          note: string | null
          order_id: string
          status: Database["public"]["Enums"]["order_status"] | null
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          at?: string
          id?: never
          kind: string
          note?: string | null
          order_id: string
          status?: Database["public"]["Enums"]["order_status"] | null
        }
        Update: {
          actor?: string | null
          at?: string
          id?: never
          kind?: string
          note?: string | null
          order_id?: string
          status?: Database["public"]["Enums"]["order_status"] | null
        }
        Relationships: [
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_lines: {
        Row: {
          line_total_cents: number
          name: string
          option_key: string | null
          option_label: string | null
          order_id: string
          position: number
          product_slug: string
          qty: number
          short_qty: number
          sku: string
          unit_price_cents: number
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          line_total_cents: number
          name: string
          option_key?: string | null
          option_label?: string | null
          order_id: string
          position: number
          product_slug: string
          qty: number
          short_qty?: number
          sku: string
          unit_price_cents: number
          variant_id: string
        }
        Update: {
          line_total_cents?: number
          name?: string
          option_key?: string | null
          option_label?: string | null
          order_id?: string
          position?: number
          product_slug?: string
          qty?: number
          short_qty?: number
          sku?: string
          unit_price_cents?: number
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_lines_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_lines_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variants"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          address: Json | null
          channel: string
          contact: NonNullable<Json>
          created_at: string
          delivery_cents: number
          fulfilment: string
          id: string
          number: string
          paid_at: string | null
          payment_expires_at: string
          payment_method: string
          status: Database["public"]["Enums"]["order_status"]
          subtotal_cents: number
          total_cents: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address?: Json | null
          channel: string
          contact: NonNullable<Json>
          created_at?: string
          delivery_cents: number
          fulfilment: string
          id?: string
          number?: string
          paid_at?: string | null
          payment_expires_at: string
          payment_method: string
          status?: Database["public"]["Enums"]["order_status"]
          subtotal_cents: number
          total_cents: number
          updated_at?: string
          user_id: string
        }
        Update: {
          address?: Json | null
          channel?: string
          contact?: NonNullable<Json>
          created_at?: string
          delivery_cents?: number
          fulfilment?: string
          id?: string
          number?: string
          paid_at?: string | null
          payment_expires_at?: string
          payment_method?: string
          status?: Database["public"]["Enums"]["order_status"]
          subtotal_cents?: number
          total_cents?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      payment_notifications: {
        Row: {
          fields: NonNullable<Json>
          id: number
          order_ref: string | null
          provider: string
          provider_ref: string | null
          reason: string | null
          received_at: string
          source_ip: unknown
          verdict: string
        }
        ComputedFields: never
        Insert: {
          fields?: NonNullable<Json>
          id?: never
          order_ref?: string | null
          provider: string
          provider_ref?: string | null
          reason?: string | null
          received_at?: string
          source_ip?: unknown
          verdict: string
        }
        Update: {
          fields?: NonNullable<Json>
          id?: never
          order_ref?: string | null
          provider?: string
          provider_ref?: string | null
          reason?: string | null
          received_at?: string
          source_ip?: unknown
          verdict?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount_cents: number
          id: string
          order_id: string
          outcome: string
          provider: string
          provider_ref: string
          received_at: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          id?: string
          order_id: string
          outcome: string
          provider: string
          provider_ref: string
          received_at?: string
        }
        Update: {
          amount_cents?: number
          id?: string
          order_id?: string
          outcome?: string
          provider?: string
          provider_ref?: string
          received_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          brand: string
          bulk_min_qty: number | null
          bulk_price_cents: number | null
          category_slug: string
          created_at: string
          description: string
          dimensions_mm: Json | null
          gallery: unknown[]
          id: string
          image: string | null
          is_demo: boolean
          max_per_bag: number | null
          name: string
          online_buffer: number
          option_kind: Database["public"]["Enums"]["option_kind"] | null
          position: number
          price_cents: number
          slug: string
          special_ends_at: string | null
          special_price_cents: number | null
          special_starts_at: string | null
          specs: NonNullable<Json>
          status: Database["public"]["Enums"]["product_status"]
          subcategory_slug: string
          tags: string[]
          updated_at: string
          weight_grams: number | null
        }
        ComputedFields: never
        Insert: {
          brand: string
          bulk_min_qty?: number | null
          bulk_price_cents?: number | null
          category_slug: string
          created_at?: string
          description?: string
          dimensions_mm?: Json | null
          gallery?: unknown[]
          id?: string
          image?: string | null
          is_demo?: boolean
          max_per_bag?: number | null
          name: string
          online_buffer?: number
          option_kind?: Database["public"]["Enums"]["option_kind"] | null
          position?: number
          price_cents: number
          slug: string
          special_ends_at?: string | null
          special_price_cents?: number | null
          special_starts_at?: string | null
          specs?: NonNullable<Json>
          status?: Database["public"]["Enums"]["product_status"]
          subcategory_slug: string
          tags?: string[]
          updated_at?: string
          weight_grams?: number | null
        }
        Update: {
          brand?: string
          bulk_min_qty?: number | null
          bulk_price_cents?: number | null
          category_slug?: string
          created_at?: string
          description?: string
          dimensions_mm?: Json | null
          gallery?: unknown[]
          id?: string
          image?: string | null
          is_demo?: boolean
          max_per_bag?: number | null
          name?: string
          online_buffer?: number
          option_kind?: Database["public"]["Enums"]["option_kind"] | null
          position?: number
          price_cents?: number
          slug?: string
          special_ends_at?: string | null
          special_price_cents?: number | null
          special_starts_at?: string | null
          specs?: NonNullable<Json>
          status?: Database["public"]["Enums"]["product_status"]
          subcategory_slug?: string
          tags?: string[]
          updated_at?: string
          weight_grams?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "products_category_slug_subcategory_slug_fkey"
            columns: ["category_slug", "subcategory_slug"]
            isOneToOne: false
            referencedRelation: "subcategories"
            referencedColumns: ["category_slug", "slug"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          full_name: string | null
          marketing_consent: boolean
          marketing_consent_at: string | null
          phone: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name?: string | null
          marketing_consent?: boolean
          marketing_consent_at?: string | null
          phone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          full_name?: string | null
          marketing_consent?: boolean
          marketing_consent_at?: string | null
          phone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      school_list_items: {
        Row: {
          list_slug: string
          position: number
          qty: number
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          list_slug: string
          position: number
          qty: number
          variant_id: string
        }
        Update: {
          list_slug?: string
          position?: number
          qty?: number
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_list_items_list_slug_fkey"
            columns: ["list_slug"]
            isOneToOne: false
            referencedRelation: "school_lists"
            referencedColumns: ["slug"]
          },
          {
            foreignKeyName: "school_list_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variants"
            referencedColumns: ["id"]
          },
        ]
      }
      school_lists: {
        Row: {
          active: boolean
          grade: string
          is_demo: boolean
          position: number
          school: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          grade: string
          is_demo?: boolean
          position?: number
          school: string
          slug: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          grade?: string
          is_demo?: boolean
          position?: number
          school?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      shop_settings: {
        Row: {
          bag_hold_minutes: number
          bag_ops_per_minute: number
          default_max_per_item: number
          id: boolean
          max_bag_lines: number
          max_bag_units_account: number
          max_bag_units_guest: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bag_hold_minutes?: number
          bag_ops_per_minute?: number
          default_max_per_item?: number
          id?: boolean
          max_bag_lines?: number
          max_bag_units_account?: number
          max_bag_units_guest?: number
          updated_at?: string
        }
        Update: {
          bag_hold_minutes?: number
          bag_ops_per_minute?: number
          default_max_per_item?: number
          id?: boolean
          max_bag_lines?: number
          max_bag_units_account?: number
          max_bag_units_guest?: number
          updated_at?: string
        }
        Relationships: []
      }
      staff: {
        Row: {
          active: boolean
          created_at: string
          display_name: string
          role: Database["public"]["Enums"]["staff_role"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          display_name: string
          role: Database["public"]["Enums"]["staff_role"]
          updated_at?: string
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          display_name?: string
          role?: Database["public"]["Enums"]["staff_role"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      stock_holds: {
        Row: {
          cart_id: string | null
          created_at: string
          expires_at: string
          id: string
          kind: Database["public"]["Enums"]["hold_kind"]
          location_id: string
          order_id: string | null
          qty: number
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          cart_id?: string | null
          created_at?: string
          expires_at: string
          id?: string
          kind: Database["public"]["Enums"]["hold_kind"]
          location_id: string
          order_id?: string | null
          qty: number
          variant_id: string
        }
        Update: {
          cart_id?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["hold_kind"]
          location_id?: string
          order_id?: string | null
          qty?: number
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_holds_cart_id_fkey"
            columns: ["cart_id"]
            isOneToOne: false
            referencedRelation: "carts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_holds_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_holds_variant_id_location_id_fkey"
            columns: ["variant_id", "location_id"]
            isOneToOne: false
            referencedRelation: "stock_levels"
            referencedColumns: ["variant_id", "location_id"]
          },
        ]
      }
      stock_levels: {
        Row: {
          location_id: string
          on_hand: number
          updated_at: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          location_id: string
          on_hand?: number
          updated_at?: string
          variant_id: string
        }
        Update: {
          location_id?: string
          on_hand?: number
          updated_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_levels_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_levels_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variants"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          actor: string | null
          at: string
          id: number
          kind: Database["public"]["Enums"]["movement_kind"]
          location_id: string
          note: string | null
          qty: number
          reference: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          at?: string
          id?: never
          kind: Database["public"]["Enums"]["movement_kind"]
          location_id: string
          note?: string | null
          qty: number
          reference: string
          variant_id: string
        }
        Update: {
          actor?: string | null
          at?: string
          id?: never
          kind?: Database["public"]["Enums"]["movement_kind"]
          location_id?: string
          note?: string | null
          qty?: number
          reference?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variants"
            referencedColumns: ["id"]
          },
        ]
      }
      subcategories: {
        Row: {
          category_slug: string
          name: string
          position: number
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category_slug: string
          name: string
          position?: number
          slug: string
          updated_at?: string
        }
        Update: {
          category_slug?: string
          name?: string
          position?: number
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subcategories_category_slug_fkey"
            columns: ["category_slug"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["slug"]
          },
        ]
      }
      suppliers: {
        Row: {
          contact_email: string | null
          is_demo: boolean
          lead_time_days: number
          name: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          contact_email?: string | null
          is_demo?: boolean
          lead_time_days: number
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          contact_email?: string | null
          is_demo?: boolean
          lead_time_days?: number
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      variant_admin: {
        Row: {
          bin_location: string | null
          cost_price_cents: number | null
          reorder_point: number
          reorder_qty: number
          supplier_slug: string | null
          updated_at: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          bin_location?: string | null
          cost_price_cents?: number | null
          reorder_point?: number
          reorder_qty?: number
          supplier_slug?: string | null
          updated_at?: string
          variant_id: string
        }
        Update: {
          bin_location?: string | null
          cost_price_cents?: number | null
          reorder_point?: number
          reorder_qty?: number
          supplier_slug?: string | null
          updated_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "variant_admin_supplier_slug_fkey"
            columns: ["supplier_slug"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["slug"]
          },
          {
            foreignKeyName: "variant_admin_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: true
            referencedRelation: "variants"
            referencedColumns: ["id"]
          },
        ]
      }
      variants: {
        Row: {
          active: boolean
          barcode: string | null
          created_at: string
          id: string
          image: string | null
          option_key: string | null
          option_label: string | null
          position: number
          price_cents: number | null
          product_id: string
          sku: string
          swatch: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          barcode?: string | null
          created_at?: string
          id?: string
          image?: string | null
          option_key?: string | null
          option_label?: string | null
          position?: number
          price_cents?: number | null
          product_id: string
          sku: string
          swatch?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          barcode?: string | null
          created_at?: string
          id?: string
          image?: string | null
          option_key?: string | null
          option_label?: string | null
          position?: number
          price_cents?: number | null
          product_id?: string
          sku?: string
          swatch?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      bag_clear: { Args: Record<PropertyKey, never>; Returns: Json }
      bag_get: { Args: Record<PropertyKey, never>; Returns: Json }
      bag_handoff_claim: { Args: { p_token: string }; Returns: Json }
      bag_handoff_create: { Args: Record<PropertyKey, never>; Returns: string }
      bag_refresh: { Args: Record<PropertyKey, never>; Returns: Json }
      bag_set_line: {
        Args: { p_mode?: string; p_qty: number; p_variant_id: string }
        Returns: Json
      }
      cms_publish: {
        Args: { p_expected_revision: number; p_key: string; p_note?: string }
        Returns: number
      }
      cms_restore: {
        Args: { p_key: string; p_version: number }
        Returns: number
      }
      cms_save_draft: {
        Args: {
          p_body: Json
          p_expected_revision: number
          p_key: string
          p_schema_version: number
        }
        Returns: number
      }
      content_published: {
        Args: { p_key: string }
        Returns: {
          body: Json
          published_at: string
          schema_version: number
          version: number
        }[]
      }
      get_availability: {
        Args: { p_variant_ids?: string[] }
        Returns: {
          available: number
          variant_id: string
        }[]
      }
      live_special_product_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      order_advance: {
        Args: {
          p_expected: Database["public"]["Enums"]["order_status"]
          p_note?: string
          p_order: string
        }
        Returns: Database["public"]["Enums"]["order_status"]
      }
      order_cancel_unpaid: {
        Args: { p_order: string; p_reason: string }
        Returns: Database["public"]["Enums"]["order_status"]
      }
      order_create: {
        Args: {
          p_address: Json
          p_channel: string
          p_contact: Json
          p_delivery_cents: number
          p_fulfilment: string
          p_lines: Json
          p_payment: string
          p_payment_minutes?: number
          p_user: string
        }
        Returns: Json
      }
      order_record_payment: {
        Args: {
          p_amount_cents: number
          p_order: string
          p_outcome: string
          p_provider: string
          p_provider_ref: string
        }
        Returns: Json
      }
    }
    Enums: {
      cart_status: "active" | "converted" | "abandoned"
      content_kind: "page" | "copy"
      hold_kind: "bag" | "order"
      location_kind: "store" | "warehouse"
      movement_kind:
        | "opening"
        | "receive"
        | "sale"
        | "return"
        | "adjust"
        | "stocktake"
        | "transfer_in"
        | "transfer_out"
      option_kind: "colour" | "pack"
      order_status:
        | "awaiting_payment"
        | "paid"
        | "packing"
        | "ready"
        | "out_for_delivery"
        | "completed"
        | "cancelled"
        | "expired"
        | "packed"
        | "shipped"
        | "delivered"
        | "collected"
      product_status: "draft" | "active" | "archived"
      staff_role: "owner" | "content_editor" | "stock_manager" | "order_handler"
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
    Enums: {
      cart_status: ["active", "converted", "abandoned"],
      content_kind: ["page", "copy"],
      hold_kind: ["bag", "order"],
      location_kind: ["store", "warehouse"],
      movement_kind: [
        "opening",
        "receive",
        "sale",
        "return",
        "adjust",
        "stocktake",
        "transfer_in",
        "transfer_out",
      ],
      option_kind: ["colour", "pack"],
      order_status: [
        "awaiting_payment",
        "paid",
        "packing",
        "ready",
        "out_for_delivery",
        "completed",
        "cancelled",
        "expired",
        "packed",
        "shipped",
        "delivered",
        "collected",
      ],
      product_status: ["draft", "active", "archived"],
      staff_role: ["owner", "content_editor", "stock_manager", "order_handler"],
    },
  },
} as const
