export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      app_config: {
        Row: {
          key: string;
          updated_at: string;
          updated_by: string | null;
          value: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          key: string;
          updated_at?: string;
          updated_by?: string | null;
          value: NonNullable<Json>;
        };
        Update: {
          key?: string;
          updated_at?: string;
          updated_by?: string | null;
          value?: NonNullable<Json>;
        };
        Relationships: [];
      };
      audit_log: {
        Row: {
          action: string;
          actor: string | null;
          at: string;
          id: number;
          new_data: Json | null;
          old_data: Json | null;
          row_id: string;
          table_name: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor?: string | null;
          at?: string;
          id?: never;
          new_data?: Json | null;
          old_data?: Json | null;
          row_id: string;
          table_name: string;
        };
        Update: {
          action?: string;
          actor?: string | null;
          at?: string;
          id?: never;
          new_data?: Json | null;
          old_data?: Json | null;
          row_id?: string;
          table_name?: string;
        };
        Relationships: [];
      };
      booking_events: {
        Row: {
          actor: string | null;
          at: string;
          booking_id: string;
          from_status: Database['public']['Enums']['booking_status'] | null;
          id: number;
          reason: string | null;
          to_status: Database['public']['Enums']['booking_status'];
        };
        ComputedFields: never;
        Insert: {
          actor?: string | null;
          at?: string;
          booking_id: string;
          from_status?: Database['public']['Enums']['booking_status'] | null;
          id?: never;
          reason?: string | null;
          to_status: Database['public']['Enums']['booking_status'];
        };
        Update: {
          actor?: string | null;
          at?: string;
          booking_id?: string;
          from_status?: Database['public']['Enums']['booking_status'] | null;
          id?: never;
          reason?: string | null;
          to_status?: Database['public']['Enums']['booking_status'];
        };
        Relationships: [
          {
            foreignKeyName: 'booking_events_booking_id_fkey';
            columns: ['booking_id'];
            isOneToOne: false;
            referencedRelation: 'bookings';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'booking_events_booking_id_fkey';
            columns: ['booking_id'];
            isOneToOne: false;
            referencedRelation: 'manager_bookings_v';
            referencedColumns: ['id'];
          },
        ];
      };
      bookings: {
        Row: {
          advance_paise: number;
          balance_due_at: string | null;
          balance_paid: boolean;
          balance_paid_at: string | null;
          balance_paise: number;
          block_range: unknown;
          cancel_reason: string | null;
          cancelled_by: string | null;
          code: string;
          contact_name: string;
          contact_phone: string;
          created_at: string;
          customer_id: string;
          ends_at: string;
          event_type: string;
          expires_at: string | null;
          guest_count: number;
          hall_id: string;
          id: string;
          idempotency_key: string;
          issue_at: string | null;
          issue_kind: string | null;
          issue_note: string | null;
          notes: string | null;
          policy_snapshot: NonNullable<Json>;
          price_snapshot: NonNullable<Json>;
          slot_rule_id: string | null;
          starts_at: string;
          status: Database['public']['Enums']['booking_status'];
          total_paise: number;
          updated_at: string;
          walk_in: boolean;
          assert_payment_due: undefined | null;
        };
        ComputedFields: 'assert_payment_due';
        Insert: {
          advance_paise: number;
          balance_due_at?: string | null;
          balance_paid?: boolean;
          balance_paid_at?: string | null;
          balance_paise: number;
          block_range: unknown;
          cancel_reason?: string | null;
          cancelled_by?: string | null;
          code: string;
          contact_name: string;
          contact_phone: string;
          created_at?: string;
          customer_id: string;
          ends_at: string;
          event_type: string;
          expires_at?: string | null;
          guest_count: number;
          hall_id: string;
          id?: string;
          idempotency_key: string;
          issue_at?: string | null;
          issue_kind?: string | null;
          issue_note?: string | null;
          notes?: string | null;
          policy_snapshot: NonNullable<Json>;
          price_snapshot: NonNullable<Json>;
          slot_rule_id?: string | null;
          starts_at: string;
          status: Database['public']['Enums']['booking_status'];
          total_paise: number;
          updated_at?: string;
          walk_in?: boolean;
        };
        Update: {
          advance_paise?: number;
          balance_due_at?: string | null;
          balance_paid?: boolean;
          balance_paid_at?: string | null;
          balance_paise?: number;
          block_range?: unknown;
          cancel_reason?: string | null;
          cancelled_by?: string | null;
          code?: string;
          contact_name?: string;
          contact_phone?: string;
          created_at?: string;
          customer_id?: string;
          ends_at?: string;
          event_type?: string;
          expires_at?: string | null;
          guest_count?: number;
          hall_id?: string;
          id?: string;
          idempotency_key?: string;
          issue_at?: string | null;
          issue_kind?: string | null;
          issue_note?: string | null;
          notes?: string | null;
          policy_snapshot?: NonNullable<Json>;
          price_snapshot?: NonNullable<Json>;
          slot_rule_id?: string | null;
          starts_at?: string;
          status?: Database['public']['Enums']['booking_status'];
          total_paise?: number;
          updated_at?: string;
          walk_in?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'bookings_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'bookings_hall_id_fkey';
            columns: ['hall_id'];
            isOneToOne: false;
            referencedRelation: 'halls';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'bookings_slot_rule_id_fkey';
            columns: ['slot_rule_id'];
            isOneToOne: false;
            referencedRelation: 'slot_rules';
            referencedColumns: ['id'];
          },
        ];
      };
      date_overrides: {
        Row: {
          closed: boolean;
          date: string;
          hall_id: string;
          note: string | null;
          price_multiplier: number;
        };
        ComputedFields: never;
        Insert: {
          closed?: boolean;
          date: string;
          hall_id: string;
          note?: string | null;
          price_multiplier?: number;
        };
        Update: {
          closed?: boolean;
          date?: string;
          hall_id?: string;
          note?: string | null;
          price_multiplier?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'date_overrides_hall_id_fkey';
            columns: ['hall_id'];
            isOneToOne: false;
            referencedRelation: 'halls';
            referencedColumns: ['id'];
          },
        ];
      };
      hall_blocks: {
        Row: {
          created_at: string;
          created_by: string;
          hall_id: string;
          id: string;
          range: unknown;
          reason: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by: string;
          hall_id: string;
          id?: string;
          range: unknown;
          reason: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          hall_id?: string;
          id?: string;
          range?: unknown;
          reason?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'hall_blocks_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'hall_blocks_hall_id_fkey';
            columns: ['hall_id'];
            isOneToOne: false;
            referencedRelation: 'halls';
            referencedColumns: ['id'];
          },
        ];
      };
      hall_photos: {
        Row: {
          blurhash: string | null;
          created_at: string;
          hall_id: string;
          height: number | null;
          id: string;
          path: string;
          position: number;
          thumb_path: string;
          width: number | null;
        };
        ComputedFields: never;
        Insert: {
          blurhash?: string | null;
          created_at?: string;
          hall_id: string;
          height?: number | null;
          id?: string;
          path: string;
          position?: number;
          thumb_path: string;
          width?: number | null;
        };
        Update: {
          blurhash?: string | null;
          created_at?: string;
          hall_id?: string;
          height?: number | null;
          id?: string;
          path?: string;
          position?: number;
          thumb_path?: string;
          width?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'hall_photos_hall_id_fkey';
            columns: ['hall_id'];
            isOneToOne: false;
            referencedRelation: 'halls';
            referencedColumns: ['id'];
          },
        ];
      };
      halls: {
        Row: {
          address: string | null;
          admin_note: string | null;
          advance_type: string;
          advance_value: number;
          allowed_event_types: string[];
          approval_response_hours: number;
          balance_due_days_before: number;
          buffer_minutes: number;
          cancellation_tiers: NonNullable<Json>;
          city: string | null;
          contact_phone: string | null;
          created_at: string;
          deposit_collect: string;
          deposit_paise: number;
          description: string | null;
          extras: NonNullable<Json>;
          facilities: string[];
          food: NonNullable<Json>;
          hall_type: string | null;
          hold_minutes: number;
          id: string;
          lat: number | null;
          layouts: NonNullable<Json>;
          lng: number | null;
          locality: string | null;
          manager_cancel_count: number;
          manager_id: string;
          maps_url: string | null;
          max_advance_days: number;
          max_guests: number;
          min_guests: number | null;
          min_lead_hours: number;
          name: string;
          payment_review_hours: number;
          payment_window_hours: number;
          pincode: string | null;
          public_rating_avg: number | null;
          public_rating_count: number;
          requires_approval: boolean;
          rules: string | null;
          search: unknown;
          slug: string | null;
          status: Database['public']['Enums']['hall_status'];
          submitted_at: string | null;
          tax_percent: number;
          timezone: string;
          updated_at: string;
          upi_id: string | null;
          upi_payee_name: string | null;
          upi_qr_path: string | null;
          next_free_date: string | null;
        };
        ComputedFields: 'next_free_date';
        Insert: {
          address?: string | null;
          admin_note?: string | null;
          advance_type?: string;
          advance_value?: number;
          allowed_event_types?: string[];
          approval_response_hours?: number;
          balance_due_days_before?: number;
          buffer_minutes?: number;
          cancellation_tiers?: NonNullable<Json>;
          city?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          deposit_collect?: string;
          deposit_paise?: number;
          description?: string | null;
          extras?: NonNullable<Json>;
          facilities?: string[];
          food?: NonNullable<Json>;
          hall_type?: string | null;
          hold_minutes?: number;
          id?: string;
          lat?: number | null;
          layouts?: NonNullable<Json>;
          lng?: number | null;
          locality?: string | null;
          manager_cancel_count?: number;
          manager_id: string;
          maps_url?: string | null;
          max_advance_days?: number;
          max_guests: number;
          min_guests?: number | null;
          min_lead_hours?: number;
          name: string;
          payment_review_hours?: number;
          payment_window_hours?: number;
          pincode?: string | null;
          public_rating_avg?: number | null;
          public_rating_count?: number;
          requires_approval?: boolean;
          rules?: string | null;
          search?: never;
          slug?: string | null;
          status?: Database['public']['Enums']['hall_status'];
          submitted_at?: string | null;
          tax_percent?: number;
          timezone?: string;
          updated_at?: string;
          upi_id?: string | null;
          upi_payee_name?: string | null;
          upi_qr_path?: string | null;
        };
        Update: {
          address?: string | null;
          admin_note?: string | null;
          advance_type?: string;
          advance_value?: number;
          allowed_event_types?: string[];
          approval_response_hours?: number;
          balance_due_days_before?: number;
          buffer_minutes?: number;
          cancellation_tiers?: NonNullable<Json>;
          city?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          deposit_collect?: string;
          deposit_paise?: number;
          description?: string | null;
          extras?: NonNullable<Json>;
          facilities?: string[];
          food?: NonNullable<Json>;
          hall_type?: string | null;
          hold_minutes?: number;
          id?: string;
          lat?: number | null;
          layouts?: NonNullable<Json>;
          lng?: number | null;
          locality?: string | null;
          manager_cancel_count?: number;
          manager_id?: string;
          maps_url?: string | null;
          max_advance_days?: number;
          max_guests?: number;
          min_guests?: number | null;
          min_lead_hours?: number;
          name?: string;
          payment_review_hours?: number;
          payment_window_hours?: number;
          pincode?: string | null;
          public_rating_avg?: number | null;
          public_rating_count?: number;
          requires_approval?: boolean;
          rules?: string | null;
          search?: never;
          slug?: string | null;
          status?: Database['public']['Enums']['hall_status'];
          submitted_at?: string | null;
          tax_percent?: number;
          timezone?: string;
          updated_at?: string;
          upi_id?: string | null;
          upi_payee_name?: string | null;
          upi_qr_path?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'halls_manager_id_fkey';
            columns: ['manager_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      notifications: {
        Row: {
          body: string;
          created_at: string;
          data: NonNullable<Json>;
          id: string;
          read_at: string | null;
          title: string;
          type: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          data?: NonNullable<Json>;
          id?: string;
          read_at?: string | null;
          title: string;
          type: string;
          user_id: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          data?: NonNullable<Json>;
          id?: string;
          read_at?: string | null;
          title?: string;
          type?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'notifications_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      payment_disputes: {
        Row: {
          booking_id: string;
          created_at: string;
          id: string;
          kind: string;
          note: string;
          raised_by: string;
          resolution: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          booking_id: string;
          created_at?: string;
          id?: string;
          kind: string;
          note: string;
          raised_by: string;
          resolution?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
        };
        Update: {
          booking_id?: string;
          created_at?: string;
          id?: string;
          kind?: string;
          note?: string;
          raised_by?: string;
          resolution?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'payment_disputes_booking_id_fkey';
            columns: ['booking_id'];
            isOneToOne: false;
            referencedRelation: 'bookings';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payment_disputes_booking_id_fkey';
            columns: ['booking_id'];
            isOneToOne: false;
            referencedRelation: 'manager_bookings_v';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payment_disputes_raised_by_fkey';
            columns: ['raised_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payment_disputes_resolved_by_fkey';
            columns: ['resolved_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      payments: {
        Row: {
          amount_paise: number;
          booking_id: string;
          created_at: string;
          escalated_at: string | null;
          id: string;
          method: string;
          reject_reason: string | null;
          reminder_sent_at: string | null;
          review_due_at: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          screenshot_path: string | null;
          source: string;
          status: Database['public']['Enums']['payment_status'];
          submitted_by: string;
          updated_at: string;
          utr: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount_paise: number;
          booking_id: string;
          created_at?: string;
          escalated_at?: string | null;
          id?: string;
          method: string;
          reject_reason?: string | null;
          reminder_sent_at?: string | null;
          review_due_at?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          screenshot_path?: string | null;
          source: string;
          status: Database['public']['Enums']['payment_status'];
          submitted_by: string;
          updated_at?: string;
          utr?: string | null;
        };
        Update: {
          amount_paise?: number;
          booking_id?: string;
          created_at?: string;
          escalated_at?: string | null;
          id?: string;
          method?: string;
          reject_reason?: string | null;
          reminder_sent_at?: string | null;
          review_due_at?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          screenshot_path?: string | null;
          source?: string;
          status?: Database['public']['Enums']['payment_status'];
          submitted_by?: string;
          updated_at?: string;
          utr?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'payments_booking_id_fkey';
            columns: ['booking_id'];
            isOneToOne: false;
            referencedRelation: 'bookings';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payments_booking_id_fkey';
            columns: ['booking_id'];
            isOneToOne: false;
            referencedRelation: 'manager_bookings_v';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payments_reviewed_by_fkey';
            columns: ['reviewed_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payments_submitted_by_fkey';
            columns: ['submitted_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      profiles: {
        Row: {
          avatar_path: string | null;
          created_at: string;
          deleted_at: string | null;
          disabled_at: string | null;
          full_name: string;
          id: string;
          is_admin: boolean;
          is_manager: boolean;
          notification_prefs: NonNullable<Json>;
          phone: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          avatar_path?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          disabled_at?: string | null;
          full_name?: string;
          id: string;
          is_admin?: boolean;
          is_manager?: boolean;
          notification_prefs?: NonNullable<Json>;
          phone?: string | null;
          updated_at?: string;
        };
        Update: {
          avatar_path?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          disabled_at?: string | null;
          full_name?: string;
          id?: string;
          is_admin?: boolean;
          is_manager?: boolean;
          notification_prefs?: NonNullable<Json>;
          phone?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      push_tokens: {
        Row: {
          created_at: string;
          platform: string | null;
          token: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          platform?: string | null;
          token: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          platform?: string | null;
          token?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'push_tokens_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      rate_limits: {
        Row: {
          bucket: string;
          count: number;
          user_id: string;
          window_start: string;
        };
        ComputedFields: never;
        Insert: {
          bucket: string;
          count?: number;
          user_id: string;
          window_start: string;
        };
        Update: {
          bucket?: string;
          count?: number;
          user_id?: string;
          window_start?: string;
        };
        Relationships: [];
      };
      refunds: {
        Row: {
          amount_paise: number;
          booking_id: string;
          created_at: string;
          customer_upi_id: string | null;
          due_by: string;
          escalated_at: string | null;
          id: string;
          method: string | null;
          reason: string;
          received_at: string | null;
          refund_utr: string | null;
          sent_at: string | null;
          sent_by: string | null;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount_paise: number;
          booking_id: string;
          created_at?: string;
          customer_upi_id?: string | null;
          due_by?: string;
          escalated_at?: string | null;
          id?: string;
          method?: string | null;
          reason: string;
          received_at?: string | null;
          refund_utr?: string | null;
          sent_at?: string | null;
          sent_by?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          amount_paise?: number;
          booking_id?: string;
          created_at?: string;
          customer_upi_id?: string | null;
          due_by?: string;
          escalated_at?: string | null;
          id?: string;
          method?: string | null;
          reason?: string;
          received_at?: string | null;
          refund_utr?: string | null;
          sent_at?: string | null;
          sent_by?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'refunds_booking_id_fkey';
            columns: ['booking_id'];
            isOneToOne: true;
            referencedRelation: 'bookings';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'refunds_booking_id_fkey';
            columns: ['booking_id'];
            isOneToOne: true;
            referencedRelation: 'manager_bookings_v';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'refunds_sent_by_fkey';
            columns: ['sent_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      review_reports: {
        Row: {
          created_at: string;
          reason: string;
          reporter_id: string;
          review_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          reason: string;
          reporter_id: string;
          review_id: string;
        };
        Update: {
          created_at?: string;
          reason?: string;
          reporter_id?: string;
          review_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'review_reports_reporter_id_fkey';
            columns: ['reporter_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'review_reports_review_id_fkey';
            columns: ['review_id'];
            isOneToOne: false;
            referencedRelation: 'reviews';
            referencedColumns: ['id'];
          },
        ];
      };
      review_versions: {
        Row: {
          actor: string | null;
          comment: string | null;
          id: number;
          moderation_status: Database['public']['Enums']['moderation'];
          rating: number;
          review_id: string;
          versioned_at: string;
        };
        ComputedFields: never;
        Insert: {
          actor?: string | null;
          comment?: string | null;
          id?: never;
          moderation_status: Database['public']['Enums']['moderation'];
          rating: number;
          review_id: string;
          versioned_at?: string;
        };
        Update: {
          actor?: string | null;
          comment?: string | null;
          id?: never;
          moderation_status?: Database['public']['Enums']['moderation'];
          rating?: number;
          review_id?: string;
          versioned_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'review_versions_review_id_fkey';
            columns: ['review_id'];
            isOneToOne: false;
            referencedRelation: 'reviews';
            referencedColumns: ['id'];
          },
        ];
      };
      reviews: {
        Row: {
          booking_id: string;
          comment: string | null;
          created_at: string;
          customer_id: string;
          edited_at: string | null;
          hall_id: string;
          id: string;
          is_public_eligible: boolean | null;
          moderation_status: Database['public']['Enums']['moderation'];
          rating: number;
        };
        ComputedFields: never;
        Insert: {
          booking_id: string;
          comment?: string | null;
          created_at?: string;
          customer_id: string;
          edited_at?: string | null;
          hall_id: string;
          id?: string;
          is_public_eligible?: never;
          moderation_status?: Database['public']['Enums']['moderation'];
          rating: number;
        };
        Update: {
          booking_id?: string;
          comment?: string | null;
          created_at?: string;
          customer_id?: string;
          edited_at?: string | null;
          hall_id?: string;
          id?: string;
          is_public_eligible?: never;
          moderation_status?: Database['public']['Enums']['moderation'];
          rating?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'reviews_booking_id_fkey';
            columns: ['booking_id'];
            isOneToOne: true;
            referencedRelation: 'bookings';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reviews_booking_id_fkey';
            columns: ['booking_id'];
            isOneToOne: true;
            referencedRelation: 'manager_bookings_v';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reviews_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reviews_hall_id_fkey';
            columns: ['hall_id'];
            isOneToOne: false;
            referencedRelation: 'halls';
            referencedColumns: ['id'];
          },
        ];
      };
      slot_rules: {
        Row: {
          active: boolean;
          created_at: string;
          day_cap_paise: number | null;
          end_time: string;
          guest_cap: number | null;
          hall_id: string;
          id: string;
          kind: Database['public']['Enums']['slot_kind'];
          label: string | null;
          min_hours: number | null;
          price_paise: number | null;
          price_per_hour_paise: number | null;
          start_time: string;
          step_minutes: number;
          updated_at: string;
          weekdays: number[];
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          day_cap_paise?: number | null;
          end_time: string;
          guest_cap?: number | null;
          hall_id: string;
          id?: string;
          kind: Database['public']['Enums']['slot_kind'];
          label?: string | null;
          min_hours?: number | null;
          price_paise?: number | null;
          price_per_hour_paise?: number | null;
          start_time: string;
          step_minutes?: number;
          updated_at?: string;
          weekdays: number[];
        };
        Update: {
          active?: boolean;
          created_at?: string;
          day_cap_paise?: number | null;
          end_time?: string;
          guest_cap?: number | null;
          hall_id?: string;
          id?: string;
          kind?: Database['public']['Enums']['slot_kind'];
          label?: string | null;
          min_hours?: number | null;
          price_paise?: number | null;
          price_per_hour_paise?: number | null;
          start_time?: string;
          step_minutes?: number;
          updated_at?: string;
          weekdays?: number[];
        };
        Relationships: [
          {
            foreignKeyName: 'slot_rules_hall_id_fkey';
            columns: ['hall_id'];
            isOneToOne: false;
            referencedRelation: 'halls';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      manager_bookings_v: {
        Row: {
          advance_paise: number | null;
          balance_due_at: string | null;
          balance_paid: boolean | null;
          balance_paid_at: string | null;
          balance_paise: number | null;
          cancel_reason: string | null;
          cancelled_by: string | null;
          code: string | null;
          contact_name: string | null;
          contact_phone: string | null;
          created_at: string | null;
          customer_id: string | null;
          ends_at: string | null;
          event_type: string | null;
          expires_at: string | null;
          guest_count: number | null;
          hall_id: string | null;
          hall_name: string | null;
          id: string | null;
          issue_at: string | null;
          issue_kind: string | null;
          issue_note: string | null;
          notes: string | null;
          policy_snapshot: Json | null;
          price_snapshot: Json | null;
          slot_rule_id: string | null;
          starts_at: string | null;
          status: Database['public']['Enums']['booking_status'] | null;
          total_paise: number | null;
          updated_at: string | null;
          walk_in: boolean | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'bookings_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'bookings_hall_id_fkey';
            columns: ['hall_id'];
            isOneToOne: false;
            referencedRelation: 'halls';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'bookings_slot_rule_id_fkey';
            columns: ['slot_rule_id'];
            isOneToOne: false;
            referencedRelation: 'slot_rules';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Functions: {
      account_active: { Args: Record<PropertyKey, never>; Returns: boolean };
      admin_moderate_review: {
        Args: { p_review_id: string; p_status: Database['public']['Enums']['moderation'] };
        Returns: Json;
      };
      admin_payment_issues: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_resolve_dispute: {
        Args: { p_dispute_id: string; p_resolution: string };
        Returns: Json;
      };
      admin_set_hall_status: {
        Args: {
          p_hall_id: string;
          p_note: string;
          p_status: Database['public']['Enums']['hall_status'];
        };
        Returns: Json;
      };
      admin_set_user_disabled: { Args: { p_disabled: boolean; p_user_id: string }; Returns: Json };
      admin_upsert_config: { Args: { p_key: string; p_value: Json }; Returns: Json };
      approve_booking: { Args: { p_booking_id: string }; Returns: Json };
      assert_admin: { Args: Record<PropertyKey, never>; Returns: undefined };
      assert_payment_due: {
        Args: {
          p_b: Omit<
            Database['public']['Tables']['bookings']['Row'],
            Database['public']['Tables']['bookings']['ComputedFields']
          >;
        };
        Returns: undefined;
      };
      assert_slot_valid: {
        Args: {
          p_ends_at: string;
          p_guests: number;
          p_hall: Omit<
            Database['public']['Tables']['halls']['Row'],
            Database['public']['Tables']['halls']['ComputedFields']
          >;
          p_slot_rule_id: string;
          p_starts_at: string;
          p_walk_in?: boolean;
        };
        Returns: {
          active: boolean;
          created_at: string;
          day_cap_paise: number | null;
          end_time: string;
          guest_cap: number | null;
          hall_id: string;
          id: string;
          kind: Database['public']['Enums']['slot_kind'];
          label: string | null;
          min_hours: number | null;
          price_paise: number | null;
          price_per_hour_paise: number | null;
          start_time: string;
          step_minutes: number;
          updated_at: string;
          weekdays: number[];
        };
        SetofOptions: {
          from: '*';
          to: 'slot_rules';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      auto_moderation: {
        Args: { p_comment: string };
        Returns: Database['public']['Enums']['moderation'];
      };
      become_manager: {
        Args: Record<PropertyKey, never>;
        Returns: {
          avatar_path: string | null;
          created_at: string;
          deleted_at: string | null;
          disabled_at: string | null;
          full_name: string;
          id: string;
          is_admin: boolean;
          is_manager: boolean;
          notification_prefs: NonNullable<Json>;
          phone: string | null;
          updated_at: string;
        };
        SetofOptions: {
          from: '*';
          to: 'profiles';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      booking_contact_phone: { Args: { p_booking_id: string }; Returns: string };
      call_edge_function: {
        Args: { p_body: Json; p_function: string; p_secret_name: string };
        Returns: number;
      };
      can_read_payment_proof: { Args: { p_name: string }; Returns: boolean };
      can_read_payment_qr: { Args: { p_name: string }; Returns: boolean };
      can_write_hall_photo: { Args: { p_name: string }; Returns: boolean };
      can_write_payment_proof: { Args: { p_name: string }; Returns: boolean };
      cancel_booking: {
        Args: { p_booking_id: string; p_reason: string; p_refund_upi_id?: string };
        Returns: Json;
      };
      cancellation_terms: {
        Args: {
          p_actor: string;
          p_b: Omit<
            Database['public']['Tables']['bookings']['Row'],
            Database['public']['Tables']['bookings']['ComputedFields']
          >;
        };
        Returns: Json;
      };
      check_rate_limit: {
        Args: { p_bucket: string; p_max_per_minute: number; p_user: string };
        Returns: boolean;
      };
      check_request: { Args: Record<PropertyKey, never>; Returns: undefined };
      claim_utr: { Args: { p_utr: string }; Returns: undefined };
      complete_past_bookings: { Args: Record<PropertyKey, never>; Returns: number };
      compute_quote: {
        Args: {
          p_ends_at: string;
          p_hall: Omit<
            Database['public']['Tables']['halls']['Row'],
            Database['public']['Tables']['halls']['ComputedFields']
          >;
          p_rule: Omit<
            Database['public']['Tables']['slot_rules']['Row'],
            Database['public']['Tables']['slot_rules']['ComputedFields']
          >;
          p_starts_at: string;
        };
        Returns: Json;
      };
      config_value: { Args: { p_key: string }; Returns: Json };
      confirm_payment: { Args: { p_payment_id: string }; Returns: Json };
      confirm_refund_received: {
        Args: { p_note?: string; p_received: boolean; p_refund_id: string };
        Returns: Json;
      };
      create_block: {
        Args: { p_hall_id: string; p_range: unknown; p_reason: string };
        Returns: {
          created_at: string;
          created_by: string;
          hall_id: string;
          id: string;
          range: unknown;
          reason: string;
        };
        SetofOptions: {
          from: '*';
          to: 'hall_blocks';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      create_booking: {
        Args: {
          p_contact_name: string;
          p_contact_phone: string;
          p_ends_at: string;
          p_event_type: string;
          p_guests: number;
          p_hall_id: string;
          p_idempotency_key: string;
          p_notes: string;
          p_slot_rule_id: string;
          p_starts_at: string;
        };
        Returns: {
          advance_paise: number;
          balance_due_at: string | null;
          balance_paid: boolean;
          balance_paid_at: string | null;
          balance_paise: number;
          block_range: unknown;
          cancel_reason: string | null;
          cancelled_by: string | null;
          code: string;
          contact_name: string;
          contact_phone: string;
          created_at: string;
          customer_id: string;
          ends_at: string;
          event_type: string;
          expires_at: string | null;
          guest_count: number;
          hall_id: string;
          id: string;
          idempotency_key: string;
          issue_at: string | null;
          issue_kind: string | null;
          issue_note: string | null;
          notes: string | null;
          policy_snapshot: NonNullable<Json>;
          price_snapshot: NonNullable<Json>;
          slot_rule_id: string | null;
          starts_at: string;
          status: Database['public']['Enums']['booking_status'];
          total_paise: number;
          updated_at: string;
          walk_in: boolean;
        };
        SetofOptions: {
          from: '*';
          to: 'bookings';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      create_walk_in_booking: {
        Args: {
          p_contact_name: string;
          p_contact_phone: string;
          p_ends_at: string;
          p_event_type: string;
          p_guests: number;
          p_hall_id: string;
          p_idempotency_key: string;
          p_notes: string;
          p_payment_method: string;
          p_slot_rule_id: string;
          p_starts_at: string;
          p_utr: string;
        };
        Returns: {
          advance_paise: number;
          balance_due_at: string | null;
          balance_paid: boolean;
          balance_paid_at: string | null;
          balance_paise: number;
          block_range: unknown;
          cancel_reason: string | null;
          cancelled_by: string | null;
          code: string;
          contact_name: string;
          contact_phone: string;
          created_at: string;
          customer_id: string;
          ends_at: string;
          event_type: string;
          expires_at: string | null;
          guest_count: number;
          hall_id: string;
          id: string;
          idempotency_key: string;
          issue_at: string | null;
          issue_kind: string | null;
          issue_note: string | null;
          notes: string | null;
          policy_snapshot: NonNullable<Json>;
          price_snapshot: NonNullable<Json>;
          slot_rule_id: string | null;
          starts_at: string;
          status: Database['public']['Enums']['booking_status'];
          total_paise: number;
          updated_at: string;
          walk_in: boolean;
        };
        SetofOptions: {
          from: '*';
          to: 'bookings';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      edit_review: {
        Args: { p_comment: string; p_rating: number; p_review_id: string };
        Returns: {
          booking_id: string;
          comment: string | null;
          created_at: string;
          customer_id: string;
          edited_at: string | null;
          hall_id: string;
          id: string;
          is_public_eligible: boolean | null;
          moderation_status: Database['public']['Enums']['moderation'];
          rating: number;
        };
        SetofOptions: {
          from: '*';
          to: 'reviews';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      expire_stale_bookings: { Args: { p_hall_id?: string }; Returns: number };
      fmt_inr: { Args: { p_paise: number }; Returns: string };
      fmt_local_date: { Args: { p_ts: string; p_tz: string }; Returns: string };
      get_availability: {
        Args: { p_from: string; p_hall_id: string; p_to: string };
        Returns: Json;
      };
      get_hall_detail: { Args: { p_hall_id: string }; Returns: Json };
      get_hall_private: { Args: { p_hall_id: string }; Returns: Json };
      get_payment_details: { Args: { p_booking_id: string }; Returns: Json };
      get_public_reviews: {
        Args: { p_cursor?: string; p_hall_id: string; p_limit?: number };
        Returns: Json;
      };
      get_quote: {
        Args: {
          p_ends_at: string;
          p_guests: number;
          p_hall_id: string;
          p_slot_rule_id: string;
          p_starts_at: string;
        };
        Returns: Json;
      };
      hall_day: {
        Args: {
          p_date: string;
          p_hall: Omit<
            Database['public']['Tables']['halls']['Row'],
            Database['public']['Tables']['halls']['ComputedFields']
          >;
        };
        Returns: Json;
      };
      hall_lock: { Args: { p_hall_id: string }; Returns: undefined };
      haversine_m: {
        Args: { p_lat1: number; p_lat2: number; p_lng1: number; p_lng2: number };
        Returns: number;
      };
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_manager: { Args: Record<PropertyKey, never>; Returns: boolean };
      local_ts: { Args: { p_date: string; p_time: string; p_tz: string }; Returns: string };
      manages_hall: { Args: { h: string }; Returns: boolean };
      mark_balance_received: { Args: { p_booking_id: string }; Returns: Json };
      mark_booking_issue: {
        Args: { p_booking_id: string; p_kind: string; p_note: string };
        Returns: Json;
      };
      mark_notifications_read: { Args: { p_ids?: string[] }; Returns: number };
      mark_refund_sent: {
        Args: { p_method?: string; p_refund_id: string; p_refund_utr?: string };
        Returns: Json;
      };
      new_booking_code: { Args: Record<PropertyKey, never>; Returns: string };
      next_free_date: {
        Args: {
          p_hall: Omit<
            Database['public']['Tables']['halls']['Row'],
            Database['public']['Tables']['halls']['ComputedFields']
          >;
        };
        Returns: string;
      };
      normalize_utr: { Args: { p: string }; Returns: string };
      notify: {
        Args: { p_body: string; p_data?: Json; p_title: string; p_type: string; p_user: string };
        Returns: undefined;
      };
      notify_admins: {
        Args: { p_body: string; p_data?: Json; p_title: string; p_type: string };
        Returns: undefined;
      };
      payment_proof_booking: { Args: { p_name: string }; Returns: string };
      prepare_account_deletion: { Args: { p_user_id: string }; Returns: Json };
      public_name: { Args: { p_full_name: string }; Returns: string };
      purge_old_rows: { Args: Record<PropertyKey, never>; Returns: undefined };
      quote_cancellation: { Args: { p_booking_id: string }; Returns: Json };
      refresh_hall_rating: { Args: { p_hall_id: string }; Returns: undefined };
      register_push_token: { Args: { p_platform?: string; p_token: string }; Returns: undefined };
      reject_booking: { Args: { p_booking_id: string; p_reason: string }; Returns: Json };
      reject_payment: { Args: { p_payment_id: string; p_reason: string }; Returns: Json };
      report_payment_dispute: { Args: { p_booking_id: string; p_note: string }; Returns: Json };
      report_review: {
        Args: { p_hall_id: string; p_reason: string; p_ref: string };
        Returns: undefined;
      };
      search_halls: {
        Args: {
          p_budget_max?: number;
          p_city?: string;
          p_cursor?: string;
          p_date?: string;
          p_event_type?: string;
          p_facilities?: string[];
          p_food_mode?: string;
          p_guests?: number;
          p_lat?: number;
          p_limit?: number;
          p_lng?: number;
          p_q?: string;
          p_sort?: string;
        };
        Returns: Json;
      };
      send_daily_reminders: { Args: Record<PropertyKey, never>; Returns: number };
      send_payment_reminders: { Args: Record<PropertyKey, never>; Returns: number };
      set_refund_upi_id: { Args: { p_refund_id: string; p_upi_id: string }; Returns: Json };
      submit_hall_for_review: { Args: { p_hall_id: string }; Returns: Json };
      submit_payment_proof: {
        Args: { p_booking_id: string; p_screenshot_path: string; p_utr: string };
        Returns: Json;
      };
      submit_review: {
        Args: { p_booking_id: string; p_comment: string; p_rating: number };
        Returns: {
          booking_id: string;
          comment: string | null;
          created_at: string;
          customer_id: string;
          edited_at: string | null;
          hall_id: string;
          id: string;
          is_public_eligible: boolean | null;
          moderation_status: Database['public']['Enums']['moderation'];
          rating: number;
        };
        SetofOptions: {
          from: '*';
          to: 'reviews';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      valid_cancellation_tiers: { Args: { p: Json }; Returns: boolean };
      valid_extras: { Args: { p: Json }; Returns: boolean };
      valid_text_array: { Args: { p: string[]; p_len: number; p_n: number }; Returns: boolean };
      valid_upi_id: { Args: { p: string }; Returns: boolean };
    };
    Enums: {
      booking_status:
        | 'held'
        | 'pending_approval'
        | 'awaiting_payment'
        | 'payment_submitted'
        | 'confirmed'
        | 'completed'
        | 'cancelled'
        | 'expired'
        | 'rejected';
      hall_status: 'draft' | 'pending_review' | 'active' | 'suspended' | 'rejected';
      moderation: 'approved' | 'pending' | 'hidden';
      payment_status: 'submitted' | 'confirmed' | 'rejected';
      slot_kind: 'session' | 'hourly';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      booking_status: [
        'held',
        'pending_approval',
        'awaiting_payment',
        'payment_submitted',
        'confirmed',
        'completed',
        'cancelled',
        'expired',
        'rejected',
      ],
      hall_status: ['draft', 'pending_review', 'active', 'suspended', 'rejected'],
      moderation: ['approved', 'pending', 'hidden'],
      payment_status: ['submitted', 'confirmed', 'rejected'],
      slot_kind: ['session', 'hourly'],
    },
  },
} as const;
