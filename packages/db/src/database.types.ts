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
      account_blocks: {
        Row: {
          blocked_at: string
          blocked_by: string
          reason: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          blocked_at?: string
          blocked_by?: string
          reason: string
          user_id: string
        }
        Update: {
          blocked_at?: string
          blocked_by?: string
          reason?: string
          user_id?: string
        }
        Relationships: []
      }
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
      collect_attempts: {
        Row: {
          at: string
          id: number
          ok: boolean
          order_id: string | null
          staff_id: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          id?: never
          ok: boolean
          order_id?: string | null
          staff_id: string
        }
        Update: {
          at?: string
          id?: never
          ok?: boolean
          order_id?: string | null
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "collect_attempts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collect_attempts_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["user_id"]
          },
        ]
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
      delivery_costs: {
        Row: {
          booked_cents: number | null
          booked_kg: number | null
          order_id: string
          quote_cents: number | null
          quote_service: string | null
          regional: boolean | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          booked_cents?: number | null
          booked_kg?: number | null
          order_id: string
          quote_cents?: number | null
          quote_service?: string | null
          regional?: boolean | null
          updated_at?: string
        }
        Update: {
          booked_cents?: number | null
          booked_kg?: number | null
          order_id?: string
          quote_cents?: number | null
          quote_service?: string | null
          regional?: boolean | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_costs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      handheld_people: {
        Row: {
          added_at: string
          device_id: string
          device_name: string
          id: number
          opened_at: string
          removed_at: string | null
          session_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          device_id: string
          device_name: string
          id?: never
          opened_at?: string
          removed_at?: string | null
          session_id?: string | null
          user_id: string
        }
        Update: {
          added_at?: string
          device_id?: string
          device_name?: string
          id?: never
          opened_at?: string
          removed_at?: string | null
          session_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "handheld_people_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["user_id"]
          },
        ]
      }
      location_hours: {
        Row: {
          closes: string
          kind: string
          location_id: string
          opens: string
          weekday: number
        }
        ComputedFields: never
        Insert: {
          closes: string
          kind: string
          location_id: string
          opens: string
          weekday: number
        }
        Update: {
          closes?: string
          kind?: string
          location_id?: string
          opens?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "location_hours_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      locations: {
        Row: {
          active: boolean
          city: string | null
          code: string
          collect_note: string | null
          collect_same_hours: boolean
          collects: boolean
          created_at: string
          fulfils_online: boolean
          hold_days: number | null
          id: string
          is_demo: boolean
          kind: Database["public"]["Enums"]["location_kind"]
          lat: number | null
          lng: number | null
          name: string
          phone: string | null
          postal_code: string | null
          province: string
          ready_hours: number | null
          street: string | null
          suburb: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          city?: string | null
          code: string
          collect_note?: string | null
          collect_same_hours?: boolean
          collects?: boolean
          created_at?: string
          fulfils_online?: boolean
          hold_days?: number | null
          id?: string
          is_demo?: boolean
          kind: Database["public"]["Enums"]["location_kind"]
          lat?: number | null
          lng?: number | null
          name: string
          phone?: string | null
          postal_code?: string | null
          province?: string
          ready_hours?: number | null
          street?: string | null
          suburb?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          city?: string | null
          code?: string
          collect_note?: string | null
          collect_same_hours?: boolean
          collects?: boolean
          created_at?: string
          fulfils_online?: boolean
          hold_days?: number | null
          id?: string
          is_demo?: boolean
          kind?: Database["public"]["Enums"]["location_kind"]
          lat?: number | null
          lng?: number | null
          name?: string
          phone?: string | null
          postal_code?: string | null
          province?: string
          ready_hours?: number | null
          street?: string | null
          suburb?: string | null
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
      notification_deliveries: {
        Row: {
          attempts: number
          channel: string
          id: number
          last_error: string | null
          next_try_at: string
          notification_id: number
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          channel: string
          id?: never
          last_error?: string | null
          next_try_at?: string
          notification_id: number
          sent_at?: string | null
          status?: string
        }
        Update: {
          attempts?: number
          channel?: string
          id?: never
          last_error?: string | null
          next_try_at?: string
          notification_id?: number
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_deliveries_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          href: string | null
          id: number
          kind: string
          needs_action: boolean
          order_id: string | null
          read_at: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          href?: string | null
          id?: never
          kind: string
          needs_action?: boolean
          order_id?: string | null
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          href?: string | null
          id?: never
          kind?: string
          needs_action?: boolean
          order_id?: string | null
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_claims: {
        Row: {
          claimed_at: string
          id: number
          order_id: string
          released_at: string | null
          staff_id: string
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string
          id?: never
          order_id: string
          released_at?: string | null
          staff_id: string
        }
        Update: {
          claimed_at?: string
          id?: never
          order_id?: string
          released_at?: string | null
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_claims_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_claims_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["user_id"]
          },
        ]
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
      order_parcels: {
        Row: {
          height_cm: number
          length_cm: number
          order_id: string
          position: number
          recorded_at: string
          recorded_by: string | null
          weight_grams: number
          width_cm: number
        }
        ComputedFields: never
        Insert: {
          height_cm: number
          length_cm: number
          order_id: string
          position: number
          recorded_at?: string
          recorded_by?: string | null
          weight_grams: number
          width_cm: number
        }
        Update: {
          height_cm?: number
          length_cm?: number
          order_id?: string
          position?: number
          recorded_at?: string
          recorded_by?: string | null
          weight_grams?: number
          width_cm?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_parcels_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_picks: {
        Row: {
          alternative: boolean
          order_id: string
          position: number
          qty: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          alternative?: boolean
          order_id: string
          position: number
          qty: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          alternative?: boolean
          order_id?: string
          position?: number
          qty?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_picks_order_id_position_fkey"
            columns: ["order_id", "position"]
            isOneToOne: false
            referencedRelation: "order_lines"
            referencedColumns: ["order_id", "position"]
          },
        ]
      }
      order_shortfall_options: {
        Row: {
          image: string | null
          name: string
          rank: number
          shortfall_id: number
          source: string
          unit_cents: number
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          image?: string | null
          name: string
          rank: number
          shortfall_id: number
          source: string
          unit_cents: number
          variant_id: string
        }
        Update: {
          image?: string | null
          name?: string
          rank?: number
          shortfall_id?: number
          source?: string
          unit_cents?: number
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_shortfall_options_shortfall_id_fkey"
            columns: ["shortfall_id"]
            isOneToOne: false
            referencedRelation: "order_shortfalls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_shortfall_options_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variants"
            referencedColumns: ["id"]
          },
        ]
      }
      order_shortfalls: {
        Row: {
          alternative_image: string | null
          alternative_name: string | null
          alternative_unit_cents: number | null
          alternative_variant_id: string | null
          choice: string | null
          chosen_at: string | null
          chosen_by: string | null
          credit_cents: number
          credit_kept: number
          decide_by: string
          failed_alternatives: string[]
          failed_name: string | null
          id: number
          order_id: string
          position: number
          qty: number
          reason: string
          refund_cents: number
          reported_at: string
          reported_by: string | null
          resolved_at: string | null
          shelf_qty: number
          unit_price_cents: number
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          alternative_image?: string | null
          alternative_name?: string | null
          alternative_unit_cents?: number | null
          alternative_variant_id?: string | null
          choice?: string | null
          chosen_at?: string | null
          chosen_by?: string | null
          credit_cents?: number
          credit_kept?: number
          decide_by: string
          failed_alternatives?: string[]
          failed_name?: string | null
          id?: never
          order_id: string
          position: number
          qty: number
          reason?: string
          refund_cents?: number
          reported_at?: string
          reported_by?: string | null
          resolved_at?: string | null
          shelf_qty?: number
          unit_price_cents: number
          variant_id: string
        }
        Update: {
          alternative_image?: string | null
          alternative_name?: string | null
          alternative_unit_cents?: number | null
          alternative_variant_id?: string | null
          choice?: string | null
          chosen_at?: string | null
          chosen_by?: string | null
          credit_cents?: number
          credit_kept?: number
          decide_by?: string
          failed_alternatives?: string[]
          failed_name?: string | null
          id?: never
          order_id?: string
          position?: number
          qty?: number
          reason?: string
          refund_cents?: number
          reported_at?: string
          reported_by?: string | null
          resolved_at?: string | null
          shelf_qty?: number
          unit_price_cents?: number
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_shortfalls_alternative_variant_id_fkey"
            columns: ["alternative_variant_id"]
            isOneToOne: false
            referencedRelation: "variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_shortfalls_order_id_position_fkey"
            columns: ["order_id", "position"]
            isOneToOne: true
            referencedRelation: "order_lines"
            referencedColumns: ["order_id", "position"]
          },
          {
            foreignKeyName: "order_shortfalls_variant_id_fkey"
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
          collect_location_id: string | null
          contact: NonNullable<Json>
          created_at: string
          delivery_cents: number
          delivery_heavy_cents: number
          delivery_remote_cents: number
          fulfilment: string
          id: string
          number: string
          paid_at: string | null
          payment_expires_at: string
          payment_method: string
          shipping_kg: number | null
          status: Database["public"]["Enums"]["order_status"]
          subtotal_cents: number
          total_cents: number
          updated_at: string
          user_id: string
          wallet_cents: number
          weights_learned_at: string | null
        }
        ComputedFields: never
        Insert: {
          address?: Json | null
          channel: string
          collect_location_id?: string | null
          contact: NonNullable<Json>
          created_at?: string
          delivery_cents: number
          delivery_heavy_cents?: number
          delivery_remote_cents?: number
          fulfilment: string
          id?: string
          number?: string
          paid_at?: string | null
          payment_expires_at: string
          payment_method: string
          shipping_kg?: number | null
          status?: Database["public"]["Enums"]["order_status"]
          subtotal_cents: number
          total_cents: number
          updated_at?: string
          user_id: string
          wallet_cents?: number
          weights_learned_at?: string | null
        }
        Update: {
          address?: Json | null
          channel?: string
          collect_location_id?: string | null
          contact?: NonNullable<Json>
          created_at?: string
          delivery_cents?: number
          delivery_heavy_cents?: number
          delivery_remote_cents?: number
          fulfilment?: string
          id?: string
          number?: string
          paid_at?: string | null
          payment_expires_at?: string
          payment_method?: string
          shipping_kg?: number | null
          status?: Database["public"]["Enums"]["order_status"]
          subtotal_cents?: number
          total_cents?: number
          updated_at?: string
          user_id?: string
          wallet_cents?: number
          weights_learned_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_collect_location_id_fkey"
            columns: ["collect_location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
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
          weight_boxes: number
          weight_grams: number | null
          weight_source: string | null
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
          weight_boxes?: number
          weight_grams?: number | null
          weight_source?: string | null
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
          weight_boxes?: number
          weight_grams?: number | null
          weight_source?: string | null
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
      push_tokens: {
        Row: {
          created_at: string
          last_seen_at: string
          platform: string
          token: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          last_seen_at?: string
          platform: string
          token: string
          user_id: string
        }
        Update: {
          created_at?: string
          last_seen_at?: string
          platform?: string
          token?: string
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
      shipment_events: {
        Row: {
          at: string
          description: string
          id: number
          location: string | null
          shipment_id: string
          status: Database["public"]["Enums"]["shipment_status"]
        }
        ComputedFields: never
        Insert: {
          at: string
          description: string
          id?: never
          location?: string | null
          shipment_id: string
          status: Database["public"]["Enums"]["shipment_status"]
        }
        Update: {
          at?: string
          description?: string
          id?: never
          location?: string | null
          shipment_id?: string
          status?: Database["public"]["Enums"]["shipment_status"]
        }
        Relationships: [
          {
            foreignKeyName: "shipment_events_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      shipments: {
        Row: {
          booked_by: string | null
          checked_at: string | null
          created_at: string
          eta_from: string | null
          eta_to: string | null
          from_hub: string | null
          from_location_id: string
          id: string
          order_id: string
          parcels: NonNullable<Json>
          problem: string | null
          provider: string | null
          provider_ref: string | null
          service: string | null
          status: Database["public"]["Enums"]["shipment_status"]
          to_hub: string | null
          tracking_ref: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          booked_by?: string | null
          checked_at?: string | null
          created_at?: string
          eta_from?: string | null
          eta_to?: string | null
          from_hub?: string | null
          from_location_id: string
          id?: string
          order_id: string
          parcels?: NonNullable<Json>
          problem?: string | null
          provider?: string | null
          provider_ref?: string | null
          service?: string | null
          status?: Database["public"]["Enums"]["shipment_status"]
          to_hub?: string | null
          tracking_ref?: string | null
          updated_at?: string
        }
        Update: {
          booked_by?: string | null
          checked_at?: string | null
          created_at?: string
          eta_from?: string | null
          eta_to?: string | null
          from_hub?: string | null
          from_location_id?: string
          id?: string
          order_id?: string
          parcels?: NonNullable<Json>
          problem?: string | null
          provider?: string | null
          provider_ref?: string | null
          service?: string | null
          status?: Database["public"]["Enums"]["shipment_status"]
          to_hub?: string | null
          tracking_ref?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipments_from_location_id_fkey"
            columns: ["from_location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_settings: {
        Row: {
          bag_hold_minutes: number
          bag_ops_per_minute: number
          courier_from_location_id: string | null
          default_max_per_item: number
          delivery_fee_cents: number
          free_delivery_from_cents: number | null
          heavy_bands: NonNullable<Json>
          id: boolean
          max_bag_lines: number
          max_bag_units_account: number
          max_bag_units_guest: number
          min_order_cents: number
          remote_surcharge_cents: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bag_hold_minutes?: number
          bag_ops_per_minute?: number
          courier_from_location_id?: string | null
          default_max_per_item?: number
          delivery_fee_cents?: number
          free_delivery_from_cents?: number | null
          heavy_bands?: NonNullable<Json>
          id?: boolean
          max_bag_lines?: number
          max_bag_units_account?: number
          max_bag_units_guest?: number
          min_order_cents?: number
          remote_surcharge_cents?: number
          updated_at?: string
        }
        Update: {
          bag_hold_minutes?: number
          bag_ops_per_minute?: number
          courier_from_location_id?: string | null
          default_max_per_item?: number
          delivery_fee_cents?: number
          free_delivery_from_cents?: number | null
          heavy_bands?: NonNullable<Json>
          id?: boolean
          max_bag_lines?: number
          max_bag_units_account?: number
          max_bag_units_guest?: number
          min_order_cents?: number
          remote_surcharge_cents?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_settings_courier_from_location_id_fkey"
            columns: ["courier_from_location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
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
      wallet_entries: {
        Row: {
          actor: string | null
          at: string
          cents: number
          for_order: string | null
          id: number
          kind: string
          note: string
          order_id: string
          shortfall_id: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          at?: string
          cents: number
          for_order?: string | null
          id?: never
          kind: string
          note: string
          order_id: string
          shortfall_id?: number | null
          user_id: string
        }
        Update: {
          actor?: string | null
          at?: string
          cents?: number
          for_order?: string | null
          id?: never
          kind?: string
          note?: string
          order_id?: string
          shortfall_id?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallet_entries_for_order_fkey"
            columns: ["for_order"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_entries_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_entries_shortfall_id_fkey"
            columns: ["shortfall_id"]
            isOneToOne: false
            referencedRelation: "order_shortfalls"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_add_staff: {
        Args: {
          p_display_name: string
          p_email: string
          p_role: Database["public"]["Enums"]["staff_role"]
        }
        Returns: string
      }
      admin_customer_contact: {
        Args: { p_user: string }
        Returns: {
          email: string
          full_name: string
          phone: string
        }[]
      }
      admin_customer_kpis: {
        Args: Record<PropertyKey, never>
        Returns: {
          blocked: number
          buyers: number
          customers: number
          marketing: number
          new_this_month: number
          repeat_buyers: number
          spent_cents: number
        }[]
      }
      admin_customers: {
        Args: {
          p_filter?: string
          p_limit?: number
          p_offset?: number
          p_query?: string
          p_sort?: string
          p_user?: string
        }
        Returns: {
          avg_order_cents: number
          block_reason: string
          blocked_at: string
          email_masked: string
          first_paid_at: string
          handle: string
          joined_at: string
          last_order_at: string
          last_sign_in_at: string
          marketing_consent: boolean
          orders: number
          paid_orders: number
          spent_cents: number
          total_count: number
          user_id: string
        }[]
      }
      admin_staff: {
        Args: Record<PropertyKey, never>
        Returns: {
          active: boolean
          created_at: string
          display_name: string
          email: string
          has_authenticator: boolean
          last_sign_in_at: string
          role: Database["public"]["Enums"]["staff_role"]
          user_id: string
        }[]
      }
      am_i_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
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
      collect_lookup: { Args: { p_code: string }; Returns: Json }
      content_published: {
        Args: { p_key: string }
        Returns: {
          body: Json
          published_at: string
          schema_version: number
          version: number
        }[]
      }
      delivery_check_quota: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      get_availability: {
        Args: { p_variant_ids?: string[] }
        Returns: {
          available: number
          variant_id: string
        }[]
      }
      handheld_join: {
        Args: { p_device: string; p_name: string }
        Returns: undefined
      }
      handheld_open: {
        Args: { p_device: string; p_name: string }
        Returns: Json
      }
      handheld_remove: { Args: { p_id: number }; Returns: undefined }
      live_special_product_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      location_save: {
        Args: { p_hours: Json; p_id: string; p_store: Json }
        Returns: string
      }
      my_collect_code: { Args: { p_order: string }; Returns: string }
      notification_claim: {
        Args: { p_limit?: number }
        Returns: {
          body: string
          channel: string
          delivery_id: number
          email: string
          href: string
          needs_action: boolean
          push_tokens: string[]
          title: string
        }[]
      }
      notification_settle: {
        Args: { p_delivery: number; p_error?: string; p_outcome: string }
        Returns: undefined
      }
      notifications_mark_read: { Args: { p_ids?: number[] }; Returns: number }
      order_advance: {
        Args: {
          p_expected: Database["public"]["Enums"]["order_status"]
          p_note?: string
          p_order: string
        }
        Returns: Database["public"]["Enums"]["order_status"]
      }
      order_alternative_missing: {
        Args: { p_order: string; p_position: number; p_reason: string }
        Returns: Json
      }
      order_cancel_unpaid: {
        Args: { p_order: string; p_reason: string }
        Returns: Database["public"]["Enums"]["order_status"]
      }
      order_choose_shortfall: {
        Args: { p_alternative?: string; p_choice: string; p_shortfall: number }
        Returns: Json
      }
      order_claim: { Args: { p_order: string }; Returns: undefined }
      order_claim_release: { Args: { p_order: string }; Returns: undefined }
      order_create: {
        Args: {
          p_address: Json
          p_channel: string
          p_collect_location?: string
          p_contact: Json
          p_delivery?: Json
          p_delivery_cents: number
          p_fulfilment: string
          p_lines: Json
          p_payment: string
          p_payment_minutes?: number
          p_use_wallet?: boolean
          p_user: string
        }
        Returns: Json
      }
      order_hand_over: {
        Args: { p_order: string }
        Returns: Database["public"]["Enums"]["order_status"]
      }
      order_pick_reset: { Args: { p_order: string }; Returns: undefined }
      order_pick_scan: {
        Args: { p_code: string; p_order: string }
        Returns: Json
      }
      order_pick_scan_held: {
        Args: { p_code: string; p_order: string }
        Returns: Json
      }
      order_pick_set: {
        Args: {
          p_alternative: boolean
          p_order: string
          p_position: number
          p_qty: number
        }
        Returns: number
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
      order_report_shortfall: {
        Args: { p_lines: Json; p_order: string }
        Returns: number
      }
      order_set_parcels: {
        Args: { p_order: string; p_parcels: Json }
        Returns: number
      }
      order_settle_shortfalls: {
        Args: { p_order?: string }
        Returns: undefined
      }
      order_shortfall_restocked: {
        Args: { p_shortfall: number }
        Returns: undefined
      }
      push_token_forget: { Args: { p_token: string }; Returns: undefined }
      push_token_register: {
        Args: { p_platform: string; p_token: string }
        Returns: undefined
      }
      push_token_remove: { Args: { p_token: string }; Returns: undefined }
      shipment_begin: { Args: { p_order: string }; Returns: Json }
      shipment_booked: {
        Args: {
          p_charged_kg?: number
          p_cost_cents?: number
          p_parcels: Json
          p_provider: string
          p_provider_ref: string
          p_service: string
          p_shipment: string
          p_tracking_ref: string
        }
        Returns: undefined
      }
      shipment_claim_ask: {
        Args: { p_seconds: number; p_shipment: string }
        Returns: boolean
      }
      shipment_failed: {
        Args: { p_problem: string; p_shipment: string }
        Returns: undefined
      }
      shipment_track: {
        Args: {
          p_details?: Json
          p_events: Json
          p_shipment: string
          p_status: Database["public"]["Enums"]["shipment_status"]
        }
        Returns: Json
      }
      store_route_quota: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      wallet_balance: { Args: Record<PropertyKey, never>; Returns: number }
      wallet_withdraw: { Args: { p_cents: number }; Returns: number }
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
      shipment_status:
        | "booking"
        | "booked"
        | "collected"
        | "in_transit"
        | "out_for_delivery"
        | "delivered"
        | "failed"
        | "cancelled"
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
      shipment_status: [
        "booking",
        "booked",
        "collected",
        "in_transit",
        "out_for_delivery",
        "delivered",
        "failed",
        "cancelled",
      ],
      staff_role: ["owner", "content_editor", "stock_manager", "order_handler"],
    },
  },
} as const
