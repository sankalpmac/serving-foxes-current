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
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      achievement_confirmations: {
        Row: {
          channel: string
          confirmed_at: string
          created_at: string
          lead_id: string
          message_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          confirmed_at: string
          created_at?: string
          lead_id: string
          message_id: string
          user_id: string
        }
        Update: {
          channel?: string
          confirmed_at?: string
          created_at?: string
          lead_id?: string
          message_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "achievement_confirmations_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: true
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "achievement_confirmations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_role_audit: {
        Row: {
          acted_by: string
          action: string
          created_at: string
          id: string
          target_user: string
        }
        ComputedFields: never
        Insert: {
          acted_by: string
          action: string
          created_at?: string
          id?: string
          target_user: string
        }
        Update: {
          acted_by?: string
          action?: string
          created_at?: string
          id?: string
          target_user?: string
        }
        Relationships: []
      }
      ai_usage_logs: {
        Row: {
          cost_usd: number
          created_at: string
          feature: string
          id: string
          input_tokens: number
          model: string
          output_tokens: number
          website: string | null
        }
        ComputedFields: never
        Insert: {
          cost_usd?: number
          created_at?: string
          feature: string
          id?: string
          input_tokens?: number
          model: string
          output_tokens?: number
          website?: string | null
        }
        Update: {
          cost_usd?: number
          created_at?: string
          feature?: string
          id?: string
          input_tokens?: number
          model?: string
          output_tokens?: number
          website?: string | null
        }
        Relationships: []
      }
      app_notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          link: string | null
          read_at: string | null
          ref_id: string | null
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          link?: string | null
          read_at?: string | null
          ref_id?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          link?: string | null
          read_at?: string | null
          ref_id?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      attendance_violations: {
        Row: {
          created_at: string
          email_attempts: number
          email_error: string | null
          id: string
          member_emailed_at: string | null
          minutes: number
          notify_member: boolean
          notify_staff: boolean
          period_id: string | null
          rule: string
          seen_at: string | null
          seen_by: string | null
          session_id: string
          staff_emailed_at: string | null
          strike_month: string | null
          strike_number: number | null
          user_email: string | null
          user_id: string
          user_name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_attempts?: number
          email_error?: string | null
          id?: string
          member_emailed_at?: string | null
          minutes?: number
          notify_member?: boolean
          notify_staff?: boolean
          period_id?: string | null
          rule: string
          seen_at?: string | null
          seen_by?: string | null
          session_id: string
          staff_emailed_at?: string | null
          strike_month?: string | null
          strike_number?: number | null
          user_email?: string | null
          user_id: string
          user_name?: string | null
        }
        Update: {
          created_at?: string
          email_attempts?: number
          email_error?: string | null
          id?: string
          member_emailed_at?: string | null
          minutes?: number
          notify_member?: boolean
          notify_staff?: boolean
          period_id?: string | null
          rule?: string
          seen_at?: string | null
          seen_by?: string | null
          session_id?: string
          staff_emailed_at?: string | null
          strike_month?: string | null
          strike_number?: number | null
          user_email?: string | null
          user_id?: string
          user_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "attendance_violations_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "work_status_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_violations_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "work_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      call_logs: {
        Row: {
          caller_id: string
          created_at: string
          duration_seconds: number | null
          follow_up_task_id: string | null
          id: string
          lead_id: string
          notes: string | null
          outcome: string
          recording_url: string | null
          voiso_call_id: string | null
        }
        ComputedFields: never
        Insert: {
          caller_id: string
          created_at?: string
          duration_seconds?: number | null
          follow_up_task_id?: string | null
          id?: string
          lead_id: string
          notes?: string | null
          outcome: string
          recording_url?: string | null
          voiso_call_id?: string | null
        }
        Update: {
          caller_id?: string
          created_at?: string
          duration_seconds?: number | null
          follow_up_task_id?: string | null
          id?: string
          lead_id?: string
          notes?: string | null
          outcome?: string
          recording_url?: string | null
          voiso_call_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "call_logs_follow_up_task_id_fkey"
            columns: ["follow_up_task_id"]
            isOneToOne: false
            referencedRelation: "follow_up_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_logs_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      candidates: {
        Row: {
          ai_reasoning: string | null
          ai_score: number | null
          created_at: string
          created_by: string | null
          current_title: string | null
          cv_file_name: string | null
          cv_path: string
          education: string | null
          email: string | null
          full_name: string | null
          id: string
          invite_count: number
          invite_sent_at: string | null
          location: string | null
          parse_error: string | null
          parse_status: string
          phone: string | null
          position_applied: string | null
          skills: string[]
          status: string
          summary: string | null
          updated_at: string
          years_experience: number | null
        }
        ComputedFields: never
        Insert: {
          ai_reasoning?: string | null
          ai_score?: number | null
          created_at?: string
          created_by?: string | null
          current_title?: string | null
          cv_file_name?: string | null
          cv_path: string
          education?: string | null
          email?: string | null
          full_name?: string | null
          id?: string
          invite_count?: number
          invite_sent_at?: string | null
          location?: string | null
          parse_error?: string | null
          parse_status?: string
          phone?: string | null
          position_applied?: string | null
          skills?: string[]
          status?: string
          summary?: string | null
          updated_at?: string
          years_experience?: number | null
        }
        Update: {
          ai_reasoning?: string | null
          ai_score?: number | null
          created_at?: string
          created_by?: string | null
          current_title?: string | null
          cv_file_name?: string | null
          cv_path?: string
          education?: string | null
          email?: string | null
          full_name?: string | null
          id?: string
          invite_count?: number
          invite_sent_at?: string | null
          location?: string | null
          parse_error?: string | null
          parse_status?: string
          phone?: string | null
          position_applied?: string | null
          skills?: string[]
          status?: string
          summary?: string | null
          updated_at?: string
          years_experience?: number | null
        }
        Relationships: []
      }
      ch_claude_checks: {
        Row: {
          checked_at: string
          company_number: string
          detail: string | null
          result: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          company_number: string
          detail?: string | null
          result: string
        }
        Update: {
          checked_at?: string
          company_number?: string
          detail?: string | null
          result?: string
        }
        Relationships: []
      }
      ch_feed_settings: {
        Row: {
          daily_enrichment_cap: number
          enabled: boolean
          id: number
          postcode_prefixes: string[]
          recheck_after_days: number
          sic_code_prefixes: string[]
        }
        ComputedFields: never
        Insert: {
          daily_enrichment_cap?: number
          enabled?: boolean
          id: number
          postcode_prefixes?: string[]
          recheck_after_days?: number
          sic_code_prefixes?: string[]
        }
        Update: {
          daily_enrichment_cap?: number
          enabled?: boolean
          id?: number
          postcode_prefixes?: string[]
          recheck_after_days?: number
          sic_code_prefixes?: string[]
        }
        Relationships: []
      }
      ch_stream_state: {
        Row: {
          id: number
          timepoint: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id: number
          timepoint?: number | null
          updated_at?: string
        }
        Update: {
          id?: number
          timepoint?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      company_holidays: {
        Row: {
          created_at: string
          created_by: string | null
          holiday_date: string
          id: string
          name: string
          note: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          holiday_date: string
          id?: string
          name: string
          note?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          holiday_date?: string
          id?: string
          name?: string
          note?: string | null
        }
        Relationships: []
      }
      company_outreach_settings: {
        Row: {
          id: number
          whatsapp_language: string
          whatsapp_name: string
          whatsapp_parameters: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          id: number
          whatsapp_language?: string
          whatsapp_name?: string
          whatsapp_parameters?: NonNullable<Json>
        }
        Update: {
          id?: number
          whatsapp_language?: string
          whatsapp_name?: string
          whatsapp_parameters?: NonNullable<Json>
        }
        Relationships: []
      }
      company_reactions: {
        Row: {
          day: string
          emoji: string
          set_by: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          day: string
          emoji: string
          set_by: string
          updated_at?: string
          user_id: string
        }
        Update: {
          day?: string
          emoji?: string
          set_by?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_reactions_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_reactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      csv_source_leads: {
        Row: {
          created_at: string
          lead_id: string
          source_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          lead_id: string
          source_id: string
        }
        Update: {
          created_at?: string
          lead_id?: string
          source_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "csv_source_leads_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "csv_source_leads_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "csv_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      csv_sources: {
        Row: {
          created_at: string
          created_by: string | null
          created_rows: number
          deleting_at: string | null
          duplicate_rows: number
          file_name: string | null
          id: string
          label: string
          matched_rows: number
          total_rows: number
          unmatched_rows: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          created_rows?: number
          deleting_at?: string | null
          duplicate_rows?: number
          file_name?: string | null
          id?: string
          label: string
          matched_rows?: number
          total_rows?: number
          unmatched_rows?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          created_rows?: number
          deleting_at?: string | null
          duplicate_rows?: number
          file_name?: string | null
          id?: string
          label?: string
          matched_rows?: number
          total_rows?: number
          unmatched_rows?: number
          updated_at?: string
        }
        Relationships: []
      }
      daily_achievements: {
        Row: {
          confirmed: number
          confirmed_target: number
          day: string
          interested: number
          interested_target: number
          onboarding: number
          onboarding_target: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          confirmed?: number
          confirmed_target?: number
          day: string
          interested?: number
          interested_target?: number
          onboarding?: number
          onboarding_target?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          confirmed?: number
          confirmed_target?: number
          day?: string
          interested?: number
          interested_target?: number
          onboarding?: number
          onboarding_target?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_achievements_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_member_points: {
        Row: {
          day: string
          note: string
          popcorn_notes: string[]
          popcorn_points: number
          unicorn_notes: string[]
          unicorn_points: number
          updated_at: string
          updated_by: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          day: string
          note?: string
          popcorn_notes?: string[]
          popcorn_points?: number
          unicorn_notes?: string[]
          unicorn_points?: number
          updated_at?: string
          updated_by?: string
          user_id: string
        }
        Update: {
          day?: string
          note?: string
          popcorn_notes?: string[]
          popcorn_points?: number
          unicorn_notes?: string[]
          unicorn_points?: number
          updated_at?: string
          updated_by?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_member_points_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_member_points_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      director_confirm_settings: {
        Row: {
          concern_body: string
          concern_button_bank: string
          concern_button_energy: string
          concern_button_funding: string
          concern_enabled: boolean
          concern_no_reply_days: number
          concern_wait_seconds: number
          enabled: boolean
          error_limit: number
          error_streak: number
          id: number
          language: string
          max_cap: number
          no_reply_days: number
          paused_at: string | null
          paused_reason: string | null
          ramp_started_on: string | null
          ramp_step: number
          sender_name: string
          start_cap: number
          template_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          concern_body?: string
          concern_button_bank?: string
          concern_button_energy?: string
          concern_button_funding?: string
          concern_enabled?: boolean
          concern_no_reply_days?: number
          concern_wait_seconds?: number
          enabled?: boolean
          error_limit?: number
          error_streak?: number
          id?: number
          language?: string
          max_cap?: number
          no_reply_days?: number
          paused_at?: string | null
          paused_reason?: string | null
          ramp_started_on?: string | null
          ramp_step?: number
          sender_name?: string
          start_cap?: number
          template_name?: string
          updated_at?: string
        }
        Update: {
          concern_body?: string
          concern_button_bank?: string
          concern_button_energy?: string
          concern_button_funding?: string
          concern_enabled?: boolean
          concern_no_reply_days?: number
          concern_wait_seconds?: number
          enabled?: boolean
          error_limit?: number
          error_streak?: number
          id?: number
          language?: string
          max_cap?: number
          no_reply_days?: number
          paused_at?: string | null
          paused_reason?: string | null
          ramp_started_on?: string | null
          ramp_step?: number
          sender_name?: string
          start_cap?: number
          template_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      director_confirmations: {
        Row: {
          bill_reject_state: string | null
          company_name: string | null
          company_number: string
          concern_answered_at: string | null
          concern_button_id: string | null
          concern_choice: string | null
          concern_note: string | null
          concern_provider_id: string | null
          concern_sent_at: string | null
          concern_state: string | null
          concern_text: string | null
          converted_at: string | null
          delivered_at: string | null
          director_first_name: string | null
          id: string
          lead_id: string
          note: string | null
          phone: string
          provider_id: string | null
          queued_at: string
          read_at: string | null
          replied_at: string | null
          reply_note: string | null
          reply_provider_id: string | null
          reply_sent_at: string | null
          reply_state: string | null
          reply_text: string | null
          sent_at: string | null
          state: string
        }
        ComputedFields: never
        Insert: {
          bill_reject_state?: string | null
          company_name?: string | null
          company_number: string
          concern_answered_at?: string | null
          concern_button_id?: string | null
          concern_choice?: string | null
          concern_note?: string | null
          concern_provider_id?: string | null
          concern_sent_at?: string | null
          concern_state?: string | null
          concern_text?: string | null
          converted_at?: string | null
          delivered_at?: string | null
          director_first_name?: string | null
          id?: string
          lead_id: string
          note?: string | null
          phone: string
          provider_id?: string | null
          queued_at?: string
          read_at?: string | null
          replied_at?: string | null
          reply_note?: string | null
          reply_provider_id?: string | null
          reply_sent_at?: string | null
          reply_state?: string | null
          reply_text?: string | null
          sent_at?: string | null
          state?: string
        }
        Update: {
          bill_reject_state?: string | null
          company_name?: string | null
          company_number?: string
          concern_answered_at?: string | null
          concern_button_id?: string | null
          concern_choice?: string | null
          concern_note?: string | null
          concern_provider_id?: string | null
          concern_sent_at?: string | null
          concern_state?: string | null
          concern_text?: string | null
          converted_at?: string | null
          delivered_at?: string | null
          director_first_name?: string | null
          id?: string
          lead_id?: string
          note?: string | null
          phone?: string
          provider_id?: string | null
          queued_at?: string
          read_at?: string | null
          replied_at?: string | null
          reply_note?: string | null
          reply_provider_id?: string | null
          reply_sent_at?: string | null
          reply_state?: string | null
          reply_text?: string | null
          sent_at?: string | null
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "director_confirmations_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      director_reply_messages: {
        Row: {
          message_id: string
          phone: string
          received_at: string
        }
        ComputedFields: never
        Insert: {
          message_id: string
          phone: string
          received_at?: string
        }
        Update: {
          message_id?: string
          phone?: string
          received_at?: string
        }
        Relationships: []
      }
      email_edit_access: {
        Row: {
          enabled: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          user_id: string
        }
        Update: {
          enabled?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_edit_access_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      email_finder_jobs: {
        Row: {
          auto_apply: boolean
          columns: string[]
          created_at: string
          created_by: string | null
          id: string
          name: string
          replace_existing: boolean
          source: string
          website_column: string | null
        }
        ComputedFields: never
        Insert: {
          auto_apply?: boolean
          columns?: string[]
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          replace_existing?: boolean
          source?: string
          website_column?: string | null
        }
        Update: {
          auto_apply?: boolean
          columns?: string[]
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          replace_existing?: boolean
          source?: string
          website_column?: string | null
        }
        Relationships: []
      }
      email_finder_rows: {
        Row: {
          applied_email: string | null
          claimed_at: string | null
          created_at: string
          data: NonNullable<Json>
          emails: string[]
          error: string | null
          id: string
          job_id: string
          lead_id: string | null
          pages_checked: number
          processed_at: string | null
          status: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          applied_email?: string | null
          claimed_at?: string | null
          created_at?: string
          data?: NonNullable<Json>
          emails?: string[]
          error?: string | null
          id?: string
          job_id: string
          lead_id?: string | null
          pages_checked?: number
          processed_at?: string | null
          status?: string
          website?: string | null
        }
        Update: {
          applied_email?: string | null
          claimed_at?: string | null
          created_at?: string
          data?: NonNullable<Json>
          emails?: string[]
          error?: string | null
          id?: string
          job_id?: string
          lead_id?: string | null
          pages_checked?: number
          processed_at?: string | null
          status?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "email_finder_rows_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "email_finder_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      email_inboxes: {
        Row: {
          kind: string
          sender_email: string
          sender_name: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          kind: string
          sender_email?: string
          sender_name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          kind?: string
          sender_email?: string
          sender_name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      email_list_members: {
        Row: {
          created_at: string
          id: string
          lead_id: string
          list_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          lead_id: string
          list_id: string
        }
        Update: {
          created_at?: string
          id?: string
          lead_id?: string
          list_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_list_members_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_list_members_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "email_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      email_lists: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      email_send_approvals: {
        Row: {
          attach_brochure: boolean
          body: string
          created_at: string
          error: string | null
          id: string
          kind: string
          lead_id: string
          mode: string
          requested_by: string
          requested_by_name: string | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          reviewed_by_name: string | null
          sender_email: string | null
          sent_at: string | null
          status: string
          subject: string
          template_id: string | null
          template_name: string | null
          template_values: Json | null
        }
        ComputedFields: never
        Insert: {
          attach_brochure?: boolean
          body: string
          created_at?: string
          error?: string | null
          id?: string
          kind: string
          lead_id: string
          mode: string
          requested_by: string
          requested_by_name?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewed_by_name?: string | null
          sender_email?: string | null
          sent_at?: string | null
          status?: string
          subject: string
          template_id?: string | null
          template_name?: string | null
          template_values?: Json | null
        }
        Update: {
          attach_brochure?: boolean
          body?: string
          created_at?: string
          error?: string | null
          id?: string
          kind?: string
          lead_id?: string
          mode?: string
          requested_by?: string
          requested_by_name?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewed_by_name?: string | null
          sender_email?: string | null
          sent_at?: string | null
          status?: string
          subject?: string
          template_id?: string | null
          template_name?: string | null
          template_values?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "email_send_approvals_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      email_templates: {
        Row: {
          attachments: NonNullable<Json>
          body: string
          created_at: string
          id: string
          kind: string
          name: string
          outreach_scope: string
          owner_id: string | null
          sender_email: string
          sender_name: string
          sort_order: number
          subject: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          attachments?: NonNullable<Json>
          body?: string
          created_at?: string
          id?: string
          kind: string
          name?: string
          outreach_scope?: string
          owner_id?: string | null
          sender_email?: string
          sender_name?: string
          sort_order?: number
          subject?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          attachments?: NonNullable<Json>
          body?: string
          created_at?: string
          id?: string
          kind?: string
          name?: string
          outreach_scope?: string
          owner_id?: string | null
          sender_email?: string
          sender_name?: string
          sort_order?: number
          subject?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "email_templates_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      follow_up_enrolments: {
        Row: {
          agent_id: string | null
          catchup: boolean
          catchup_task_cap: number
          created_at: string
          current_step: number
          direction: Database["public"]["Enums"]["follow_up_direction"]
          enrolled_by: string | null
          entry_step: number
          first_due_at: string | null
          id: string
          lead_id: string
          next_due_at: string
          process: Database["public"]["Enums"]["follow_up_process"] | null
          product: Database["public"]["Enums"]["follow_up_product"]
          sequence_id: string
          sms_run_id: string | null
          started_at: string
          state: string
          stop_reason: string | null
          template_values: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          catchup?: boolean
          catchup_task_cap?: number
          created_at?: string
          current_step?: number
          direction?: Database["public"]["Enums"]["follow_up_direction"]
          enrolled_by?: string | null
          entry_step?: number
          first_due_at?: string | null
          id?: string
          lead_id: string
          next_due_at?: string
          process?: Database["public"]["Enums"]["follow_up_process"] | null
          product: Database["public"]["Enums"]["follow_up_product"]
          sequence_id: string
          sms_run_id?: string | null
          started_at?: string
          state?: string
          stop_reason?: string | null
          template_values?: NonNullable<Json>
        }
        Update: {
          agent_id?: string | null
          catchup?: boolean
          catchup_task_cap?: number
          created_at?: string
          current_step?: number
          direction?: Database["public"]["Enums"]["follow_up_direction"]
          enrolled_by?: string | null
          entry_step?: number
          first_due_at?: string | null
          id?: string
          lead_id?: string
          next_due_at?: string
          process?: Database["public"]["Enums"]["follow_up_process"] | null
          product?: Database["public"]["Enums"]["follow_up_product"]
          sequence_id?: string
          sms_run_id?: string | null
          started_at?: string
          state?: string
          stop_reason?: string | null
          template_values?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "follow_up_enrolments_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follow_up_enrolments_sequence_id_fkey"
            columns: ["sequence_id"]
            isOneToOne: false
            referencedRelation: "follow_up_sequences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follow_up_enrolments_sms_run_id_fkey"
            columns: ["sms_run_id"]
            isOneToOne: false
            referencedRelation: "sms_sequence_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      follow_up_process_settings: {
        Row: {
          email_inbox: string
          email_kind: string
          enabled: boolean
          process: Database["public"]["Enums"]["follow_up_process"]
        }
        ComputedFields: never
        Insert: {
          email_inbox?: string
          email_kind?: string
          enabled?: boolean
          process: Database["public"]["Enums"]["follow_up_process"]
        }
        Update: {
          email_inbox?: string
          email_kind?: string
          enabled?: boolean
          process?: Database["public"]["Enums"]["follow_up_process"]
        }
        Relationships: []
      }
      follow_up_sequences: {
        Row: {
          active: boolean
          created_at: string
          direction: Database["public"]["Enums"]["follow_up_direction"]
          id: string
          name: string
          product: Database["public"]["Enums"]["follow_up_product"]
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          direction?: Database["public"]["Enums"]["follow_up_direction"]
          id?: string
          name: string
          product: Database["public"]["Enums"]["follow_up_product"]
        }
        Update: {
          active?: boolean
          created_at?: string
          direction?: Database["public"]["Enums"]["follow_up_direction"]
          id?: string
          name?: string
          product?: Database["public"]["Enums"]["follow_up_product"]
        }
        Relationships: []
      }
      follow_up_settings: {
        Row: {
          auto_send_enabled: boolean
          bank_holidays: NonNullable<Json>
          bank_inbox: string
          booking_link: string
          catchup_daily_tasks: number
          company_legal_details: string
          email_daily_cap: number
          energy_role: string
          id: number
          my_number: string
          send_window_end: string
          send_window_start: string
          skip_weekends: boolean
          sms_daily_cap: number
          timezone: string
          whatsapp_daily_cap: number
        }
        ComputedFields: never
        Insert: {
          auto_send_enabled?: boolean
          bank_holidays?: NonNullable<Json>
          bank_inbox?: string
          booking_link?: string
          catchup_daily_tasks?: number
          company_legal_details?: string
          email_daily_cap?: number
          energy_role?: string
          id?: number
          my_number?: string
          send_window_end?: string
          send_window_start?: string
          skip_weekends?: boolean
          sms_daily_cap?: number
          timezone?: string
          whatsapp_daily_cap?: number
        }
        Update: {
          auto_send_enabled?: boolean
          bank_holidays?: NonNullable<Json>
          bank_inbox?: string
          booking_link?: string
          catchup_daily_tasks?: number
          company_legal_details?: string
          email_daily_cap?: number
          energy_role?: string
          id?: number
          my_number?: string
          send_window_end?: string
          send_window_start?: string
          skip_weekends?: boolean
          sms_daily_cap?: number
          timezone?: string
          whatsapp_daily_cap?: number
        }
        Relationships: []
      }
      follow_up_steps: {
        Row: {
          create_call_task: boolean
          day_offset: number
          hour_offset: number
          id: string
          send_email: boolean
          send_sms: boolean
          send_whatsapp: boolean
          sequence_id: string
          stage: string
          step: number
        }
        ComputedFields: never
        Insert: {
          create_call_task?: boolean
          day_offset: number
          hour_offset?: number
          id?: string
          send_email?: boolean
          send_sms?: boolean
          send_whatsapp?: boolean
          sequence_id: string
          stage: string
          step: number
        }
        Update: {
          create_call_task?: boolean
          day_offset?: number
          hour_offset?: number
          id?: string
          send_email?: boolean
          send_sms?: boolean
          send_whatsapp?: boolean
          sequence_id?: string
          stage?: string
          step?: number
        }
        Relationships: [
          {
            foreignKeyName: "follow_up_steps_sequence_id_fkey"
            columns: ["sequence_id"]
            isOneToOne: false
            referencedRelation: "follow_up_sequences"
            referencedColumns: ["id"]
          },
        ]
      }
      follow_up_tasks: {
        Row: {
          attempted_at: string | null
          body_snapshot: string | null
          channel: string
          delivery_state: string | null
          done_at: string | null
          done_by: string | null
          due_at: string
          enrolment_id: string
          id: string
          lead_id: string
          legacy_template_id: string | null
          provider_id: string | null
          reserved_at: string | null
          result_note: string | null
          sender_inbox: string | null
          status: string
          step: number
          subject_snapshot: string | null
          template_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string | null
          body_snapshot?: string | null
          channel: string
          delivery_state?: string | null
          done_at?: string | null
          done_by?: string | null
          due_at: string
          enrolment_id: string
          id?: string
          lead_id: string
          legacy_template_id?: string | null
          provider_id?: string | null
          reserved_at?: string | null
          result_note?: string | null
          sender_inbox?: string | null
          status?: string
          step: number
          subject_snapshot?: string | null
          template_id?: string | null
        }
        Update: {
          attempted_at?: string | null
          body_snapshot?: string | null
          channel?: string
          delivery_state?: string | null
          done_at?: string | null
          done_by?: string | null
          due_at?: string
          enrolment_id?: string
          id?: string
          lead_id?: string
          legacy_template_id?: string | null
          provider_id?: string | null
          reserved_at?: string | null
          result_note?: string | null
          sender_inbox?: string | null
          status?: string
          step?: number
          subject_snapshot?: string | null
          template_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "follow_up_tasks_enrolment_id_fkey"
            columns: ["enrolment_id"]
            isOneToOne: false
            referencedRelation: "follow_up_enrolments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follow_up_tasks_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follow_up_tasks_legacy_template_id_fkey"
            columns: ["legacy_template_id"]
            isOneToOne: false
            referencedRelation: "email_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follow_up_tasks_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "follow_up_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      follow_up_templates: {
        Row: {
          active: boolean
          body: string
          channel: string
          created_at: string
          id: string
          language: string
          legacy_template_id: string | null
          name: string
          product: Database["public"]["Enums"]["follow_up_product"]
          review_status: string
          step: number | null
          step_stage: string
          subject: string
          whatsapp_name: string
          whatsapp_parameters: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          body?: string
          channel: string
          created_at?: string
          id?: string
          language?: string
          legacy_template_id?: string | null
          name?: string
          product: Database["public"]["Enums"]["follow_up_product"]
          review_status?: string
          step?: number | null
          step_stage: string
          subject?: string
          whatsapp_name?: string
          whatsapp_parameters?: NonNullable<Json>
        }
        Update: {
          active?: boolean
          body?: string
          channel?: string
          created_at?: string
          id?: string
          language?: string
          legacy_template_id?: string | null
          name?: string
          product?: Database["public"]["Enums"]["follow_up_product"]
          review_status?: string
          step?: number | null
          step_stage?: string
          subject?: string
          whatsapp_name?: string
          whatsapp_parameters?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "follow_up_templates_legacy_template_id_fkey"
            columns: ["legacy_template_id"]
            isOneToOne: false
            referencedRelation: "email_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      follow_up_whatsapp_stages: {
        Row: {
          language: string
          parameters: NonNullable<Json>
          product: Database["public"]["Enums"]["follow_up_product"]
          stage: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          language?: string
          parameters?: NonNullable<Json>
          product: Database["public"]["Enums"]["follow_up_product"]
          stage: string
          template_name?: string
        }
        Update: {
          language?: string
          parameters?: NonNullable<Json>
          product?: Database["public"]["Enums"]["follow_up_product"]
          stage?: string
          template_name?: string
        }
        Relationships: []
      }
      funding_sequence_runs: {
        Row: {
          agent_id: string | null
          agent_name: string
          claimed_at: string | null
          due_at: string
          first_email_id: string
          id: string
          last_error: string | null
          lead_id: string
          next_step: number
          recipient_email: string
          started_at: string
          state: string
          template_values: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          agent_name: string
          claimed_at?: string | null
          due_at: string
          first_email_id: string
          id?: string
          last_error?: string | null
          lead_id: string
          next_step?: number
          recipient_email: string
          started_at: string
          state?: string
          template_values?: Json | null
          updated_at?: string
        }
        Update: {
          agent_id?: string | null
          agent_name?: string
          claimed_at?: string | null
          due_at?: string
          first_email_id?: string
          id?: string
          last_error?: string | null
          lead_id?: string
          next_step?: number
          recipient_email?: string
          started_at?: string
          state?: string
          template_values?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "funding_sequence_runs_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "funding_sequence_runs_first_email_id_fkey"
            columns: ["first_email_id"]
            isOneToOne: false
            referencedRelation: "lead_emails"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "funding_sequence_runs_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: true
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      funding_sequence_settings: {
        Row: {
          enabled: boolean
          first_template_id: string | null
          id: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          first_template_id?: string | null
          id?: number
          updated_at?: string
        }
        Update: {
          enabled?: boolean
          first_template_id?: string | null
          id?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "funding_sequence_settings_first_template_id_fkey"
            columns: ["first_template_id"]
            isOneToOne: false
            referencedRelation: "email_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      funding_sequence_steps: {
        Row: {
          gap_days: number
          step: number
          template_id: string
          updated_at: string
          whatsapp_body: string
          whatsapp_name: string
          whatsapp_status: string
        }
        ComputedFields: never
        Insert: {
          gap_days: number
          step: number
          template_id: string
          updated_at?: string
          whatsapp_body: string
          whatsapp_name: string
          whatsapp_status?: string
        }
        Update: {
          gap_days?: number
          step?: number
          template_id?: string
          updated_at?: string
          whatsapp_body?: string
          whatsapp_name?: string
          whatsapp_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "funding_sequence_steps_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: true
            referencedRelation: "email_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      funding_whatsapp_confirmations: {
        Row: {
          acknowledgement_id: string
          agent_id: string
          created_at: string
          error: string | null
          id: string
          inbound_id: string
          lead_id: string
          phone: string
          state: string
        }
        ComputedFields: never
        Insert: {
          acknowledgement_id: string
          agent_id: string
          created_at?: string
          error?: string | null
          id?: string
          inbound_id: string
          lead_id: string
          phone: string
          state?: string
        }
        Update: {
          acknowledgement_id?: string
          agent_id?: string
          created_at?: string
          error?: string | null
          id?: string
          inbound_id?: string
          lead_id?: string
          phone?: string
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "funding_whatsapp_confirmations_acknowledgement_id_fkey"
            columns: ["acknowledgement_id"]
            isOneToOne: true
            referencedRelation: "whatsapp_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "funding_whatsapp_confirmations_inbound_id_fkey"
            columns: ["inbound_id"]
            isOneToOne: true
            referencedRelation: "whatsapp_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "funding_whatsapp_confirmations_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      gmail_inbox_state: {
        Row: {
          last_checked_at: string | null
          last_error: string | null
          last_history_id: string | null
          sender_email: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          last_checked_at?: string | null
          last_error?: string | null
          last_history_id?: string | null
          sender_email: string
          updated_at?: string
        }
        Update: {
          last_checked_at?: string | null
          last_error?: string | null
          last_history_id?: string | null
          sender_email?: string
          updated_at?: string
        }
        Relationships: []
      }
      growth_scheme_acknowledgements: {
        Row: {
          acknowledged_at: string | null
          id: string
          login_session: string
          notice_version: string
          started_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          id?: string
          login_session: string
          notice_version?: string
          started_at?: string
          user_id: string
        }
        Update: {
          acknowledged_at?: string | null
          id?: string
          login_session?: string
          notice_version?: string
          started_at?: string
          user_id?: string
        }
        Relationships: []
      }
      hiring_config: {
        Row: {
          body: string
          created_at: string
          id: string
          meeting_link: string | null
          sender_email: string | null
          sender_name: string
          singleton: boolean
          status_options: string[]
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          id?: string
          meeting_link?: string | null
          sender_email?: string | null
          sender_name?: string
          singleton?: boolean
          status_options?: string[]
          subject?: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          meeting_link?: string | null
          sender_email?: string | null
          sender_name?: string
          singleton?: boolean
          status_options?: string[]
          subject?: string
          updated_at?: string
        }
        Relationships: []
      }
      inbound_alerts: {
        Row: {
          created_at: string
          detail: string
          id: string
          kind: string
          resolved_at: string | null
          waiting: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detail: string
          id?: string
          kind: string
          resolved_at?: string | null
          waiting?: number
        }
        Update: {
          created_at?: string
          detail?: string
          id?: string
          kind?: string
          resolved_at?: string | null
          waiting?: number
        }
        Relationships: []
      }
      inbound_first_messages: {
        Row: {
          id: string
          language: string
          parameters: NonNullable<Json>
          process: Database["public"]["Enums"]["follow_up_process"]
          source: string
          template_name: string
          variant: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          language?: string
          parameters?: NonNullable<Json>
          process: Database["public"]["Enums"]["follow_up_process"]
          source: string
          template_name?: string
          variant?: string
        }
        Update: {
          id?: string
          language?: string
          parameters?: NonNullable<Json>
          process?: Database["public"]["Enums"]["follow_up_process"]
          source?: string
          template_name?: string
          variant?: string
        }
        Relationships: []
      }
      inbound_intents: {
        Row: {
          id: string
          key: string
          keywords: string[]
          label: string
          process: Database["public"]["Enums"]["follow_up_process"]
          sort: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          key: string
          keywords?: string[]
          label: string
          process: Database["public"]["Enums"]["follow_up_process"]
          sort?: number
        }
        Update: {
          id?: string
          key?: string
          keywords?: string[]
          label?: string
          process?: Database["public"]["Enums"]["follow_up_process"]
          sort?: number
        }
        Relationships: []
      }
      inbound_items: {
        Row: {
          assigned_at: string | null
          company_number: string | null
          concern_label: string | null
          confirmed_at: string | null
          customer_message: string | null
          director_name: string | null
          dismissed_at: string | null
          external_id: string
          first_call_at: string | null
          hold_until: string | null
          hops: number
          id: string
          imported: boolean
          intent: string | null
          label: string
          lead_id: string
          process: Database["public"]["Enums"]["follow_up_process"] | null
          received_at: string
          reply_id: string | null
          routing_state: string
          seen_at: string | null
          source: string
          suppress_auto_whatsapp: boolean
          whatsapp_note: string | null
          whatsapp_parameters: NonNullable<Json>
          whatsapp_provider_id: string | null
          whatsapp_replied_at: string | null
          whatsapp_reserved_at: string | null
          whatsapp_started_at: string | null
          whatsapp_status: string
          whatsapp_template: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string | null
          company_number?: string | null
          concern_label?: string | null
          confirmed_at?: string | null
          customer_message?: string | null
          director_name?: string | null
          dismissed_at?: string | null
          external_id: string
          first_call_at?: string | null
          hold_until?: string | null
          hops?: number
          id?: string
          imported?: boolean
          intent?: string | null
          label: string
          lead_id: string
          process?: Database["public"]["Enums"]["follow_up_process"] | null
          received_at?: string
          reply_id?: string | null
          routing_state?: string
          seen_at?: string | null
          source: string
          suppress_auto_whatsapp?: boolean
          whatsapp_note?: string | null
          whatsapp_parameters?: NonNullable<Json>
          whatsapp_provider_id?: string | null
          whatsapp_replied_at?: string | null
          whatsapp_reserved_at?: string | null
          whatsapp_started_at?: string | null
          whatsapp_status?: string
          whatsapp_template?: string | null
        }
        Update: {
          assigned_at?: string | null
          company_number?: string | null
          concern_label?: string | null
          confirmed_at?: string | null
          customer_message?: string | null
          director_name?: string | null
          dismissed_at?: string | null
          external_id?: string
          first_call_at?: string | null
          hold_until?: string | null
          hops?: number
          id?: string
          imported?: boolean
          intent?: string | null
          label?: string
          lead_id?: string
          process?: Database["public"]["Enums"]["follow_up_process"] | null
          received_at?: string
          reply_id?: string | null
          routing_state?: string
          seen_at?: string | null
          source?: string
          suppress_auto_whatsapp?: boolean
          whatsapp_note?: string | null
          whatsapp_parameters?: NonNullable<Json>
          whatsapp_provider_id?: string | null
          whatsapp_replied_at?: string | null
          whatsapp_reserved_at?: string | null
          whatsapp_started_at?: string | null
          whatsapp_status?: string
          whatsapp_template?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inbound_items_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inbound_items_reply_id_fkey"
            columns: ["reply_id"]
            isOneToOne: false
            referencedRelation: "lemlist_replies"
            referencedColumns: ["id"]
          },
        ]
      }
      inbound_lead_events: {
        Row: {
          external_id: string | null
          id: string
          lead_id: string
          process: Database["public"]["Enums"]["follow_up_process"] | null
          received_at: string
          source: string
        }
        ComputedFields: never
        Insert: {
          external_id?: string | null
          id?: string
          lead_id: string
          process?: Database["public"]["Enums"]["follow_up_process"] | null
          received_at?: string
          source: string
        }
        Update: {
          external_id?: string | null
          id?: string
          lead_id?: string
          process?: Database["public"]["Enums"]["follow_up_process"] | null
          received_at?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "inbound_lead_events_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      inbound_routing: {
        Row: {
          fixed_owner: string | null
          members: string[]
          mode: string
          pool: string
          priority: number
          process: Database["public"]["Enums"]["follow_up_process"]
          source: string
        }
        ComputedFields: never
        Insert: {
          fixed_owner?: string | null
          members?: string[]
          mode?: string
          pool?: string
          priority?: number
          process: Database["public"]["Enums"]["follow_up_process"]
          source: string
        }
        Update: {
          fixed_owner?: string | null
          members?: string[]
          mode?: string
          pool?: string
          priority?: number
          process?: Database["public"]["Enums"]["follow_up_process"]
          source?: string
        }
        Relationships: []
      }
      inbound_settings: {
        Row: {
          allow_default_number_fallback: boolean
          auto_first_whatsapp: boolean
          auto_start: boolean
          caller_cap: number
          handoff_seconds: number
          id: number
          import_whatsapp_max_hours: number
          last_owner: string | null
          pipeline_auto: boolean
          sla_minutes: number
          waiting_alert_threshold: number
          window_end: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          allow_default_number_fallback?: boolean
          auto_first_whatsapp?: boolean
          auto_start?: boolean
          caller_cap?: number
          handoff_seconds?: number
          id?: number
          import_whatsapp_max_hours?: number
          last_owner?: string | null
          pipeline_auto?: boolean
          sla_minutes?: number
          waiting_alert_threshold?: number
          window_end?: string
          window_start?: string
        }
        Update: {
          allow_default_number_fallback?: boolean
          auto_first_whatsapp?: boolean
          auto_start?: boolean
          caller_cap?: number
          handoff_seconds?: number
          id?: number
          import_whatsapp_max_hours?: number
          last_owner?: string | null
          pipeline_auto?: boolean
          sla_minutes?: number
          waiting_alert_threshold?: number
          window_end?: string
          window_start?: string
        }
        Relationships: []
      }
      inbound_source_mappings: {
        Row: {
          confirmed_at: string | null
          confirmed_by: string | null
          disclaimer_covers_whatsapp: boolean
          disclaimer_wording: string | null
          discovered_at: string | null
          external_id: string
          form_created_time: string | null
          form_status: string | null
          id: string
          leads_count: number | null
          name: string
          page_id: string | null
          process: Database["public"]["Enums"]["follow_up_process"] | null
          replies_allow_whatsapp: boolean
          sms_consent_field: string | null
          sms_consent_wording: string | null
          source: string
          suggested_process:
            | Database["public"]["Enums"]["follow_up_process"]
            | null
          whatsapp_consent_field: string | null
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string | null
          confirmed_by?: string | null
          disclaimer_covers_whatsapp?: boolean
          disclaimer_wording?: string | null
          discovered_at?: string | null
          external_id: string
          form_created_time?: string | null
          form_status?: string | null
          id?: string
          leads_count?: number | null
          name?: string
          page_id?: string | null
          process?: Database["public"]["Enums"]["follow_up_process"] | null
          replies_allow_whatsapp?: boolean
          sms_consent_field?: string | null
          sms_consent_wording?: string | null
          source: string
          suggested_process?:
            | Database["public"]["Enums"]["follow_up_process"]
            | null
          whatsapp_consent_field?: string | null
        }
        Update: {
          confirmed_at?: string | null
          confirmed_by?: string | null
          disclaimer_covers_whatsapp?: boolean
          disclaimer_wording?: string | null
          discovered_at?: string | null
          external_id?: string
          form_created_time?: string | null
          form_status?: string | null
          id?: string
          leads_count?: number | null
          name?: string
          page_id?: string | null
          process?: Database["public"]["Enums"]["follow_up_process"] | null
          replies_allow_whatsapp?: boolean
          sms_consent_field?: string | null
          sms_consent_wording?: string | null
          source?: string
          suggested_process?:
            | Database["public"]["Enums"]["follow_up_process"]
            | null
          whatsapp_consent_field?: string | null
        }
        Relationships: []
      }
      interested_leads_access: {
        Row: {
          created_at: string
          granted_by: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          granted_by: string
          user_id: string
        }
        Update: {
          created_at?: string
          granted_by?: string
          user_id?: string
        }
        Relationships: []
      }
      lead_email_replies: {
        Row: {
          body: string | null
          classification: string | null
          created_at: string
          from_email: string | null
          gmail_message_id: string
          gmail_thread_id: string | null
          id: string
          kind: string
          lead_email_id: string | null
          lead_id: string
          received_at: string
          seen_at: string | null
          snippet: string | null
          subject: string | null
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          classification?: string | null
          created_at?: string
          from_email?: string | null
          gmail_message_id: string
          gmail_thread_id?: string | null
          id?: string
          kind: string
          lead_email_id?: string | null
          lead_id: string
          received_at?: string
          seen_at?: string | null
          snippet?: string | null
          subject?: string | null
        }
        Update: {
          body?: string | null
          classification?: string | null
          created_at?: string
          from_email?: string | null
          gmail_message_id?: string
          gmail_thread_id?: string | null
          id?: string
          kind?: string
          lead_email_id?: string | null
          lead_id?: string
          received_at?: string
          seen_at?: string | null
          snippet?: string | null
          subject?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lead_email_replies_lead_email_id_fkey"
            columns: ["lead_email_id"]
            isOneToOne: false
            referencedRelation: "lead_emails"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_email_replies_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_emails: {
        Row: {
          body: string
          follow_up_task_id: string | null
          gmail_message_id: string | null
          gmail_thread_id: string | null
          id: string
          kind: string
          lead_id: string
          sender_email: string
          sent_at: string
          sent_by: string | null
          sent_by_name: string | null
          subject: string
          support_contact_id: string | null
          template_id: string | null
          template_name: string | null
          template_values: Json | null
          to_email: string
        }
        ComputedFields: never
        Insert: {
          body: string
          follow_up_task_id?: string | null
          gmail_message_id?: string | null
          gmail_thread_id?: string | null
          id?: string
          kind: string
          lead_id: string
          sender_email: string
          sent_at?: string
          sent_by?: string | null
          sent_by_name?: string | null
          subject: string
          support_contact_id?: string | null
          template_id?: string | null
          template_name?: string | null
          template_values?: Json | null
          to_email: string
        }
        Update: {
          body?: string
          follow_up_task_id?: string | null
          gmail_message_id?: string | null
          gmail_thread_id?: string | null
          id?: string
          kind?: string
          lead_id?: string
          sender_email?: string
          sent_at?: string
          sent_by?: string | null
          sent_by_name?: string | null
          subject?: string
          support_contact_id?: string | null
          template_id?: string | null
          template_name?: string | null
          template_values?: Json | null
          to_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_emails_follow_up_task_id_fkey"
            columns: ["follow_up_task_id"]
            isOneToOne: false
            referencedRelation: "follow_up_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_emails_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_emails_support_contact_id_fkey"
            columns: ["support_contact_id"]
            isOneToOne: false
            referencedRelation: "support_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_emails_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "email_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_events: {
        Row: {
          actor_id: string | null
          actor_name: string | null
          created_at: string
          detail: string | null
          id: string
          lead_id: string
          type: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          actor_name?: string | null
          created_at?: string
          detail?: string | null
          id?: string
          lead_id: string
          type: string
        }
        Update: {
          actor_id?: string | null
          actor_name?: string | null
          created_at?: string
          detail?: string | null
          id?: string
          lead_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_events_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_hidden_notes: {
        Row: {
          caller_note: string | null
          follow_up_note: string | null
          hidden_at: string
          lead_id: string
          notes: string | null
        }
        ComputedFields: never
        Insert: {
          caller_note?: string | null
          follow_up_note?: string | null
          hidden_at?: string
          lead_id: string
          notes?: string | null
        }
        Update: {
          caller_note?: string | null
          follow_up_note?: string | null
          hidden_at?: string
          lead_id?: string
          notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lead_hidden_notes_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: true
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_parser_job: {
        Row: {
          id: number
          pause_reason: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          pause_reason?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          id?: number
          pause_reason?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      lead_parser_results: {
        Row: {
          ch_number: string | null
          ch_status: string | null
          created_at: string
          lead_id: string
          phone_e164: string | null
          phone_type: string | null
          previous_assigned_to: string | null
          reason: string | null
          route: string | null
          score: number | null
          unassigned: boolean
        }
        ComputedFields: never
        Insert: {
          ch_number?: string | null
          ch_status?: string | null
          created_at?: string
          lead_id: string
          phone_e164?: string | null
          phone_type?: string | null
          previous_assigned_to?: string | null
          reason?: string | null
          route?: string | null
          score?: number | null
          unassigned?: boolean
        }
        Update: {
          ch_number?: string | null
          ch_status?: string | null
          created_at?: string
          lead_id?: string
          phone_e164?: string | null
          phone_type?: string | null
          previous_assigned_to?: string | null
          reason?: string | null
          route?: string | null
          score?: number | null
          unassigned?: boolean
        }
        Relationships: []
      }
      lead_parser_work: {
        Row: {
          attempts: number
          last_error: string | null
          lead_id: string
          lease_id: string | null
          lease_until: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          last_error?: string | null
          lead_id: string
          lease_id?: string | null
          lease_until?: string | null
          status?: string
        }
        Update: {
          attempts?: number
          last_error?: string | null
          lead_id?: string
          lease_id?: string | null
          lease_until?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_parser_work_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: true
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          additional_contacts: NonNullable<Json>
          assigned_at: string | null
          assigned_to: string | null
          call_approved_limit: number | null
          call_reservation_id: string | null
          call_started_count: number | null
          call_status: string
          caller_note: string | null
          ch_number: string | null
          ch_status: string | null
          company: string | null
          contact_review_at: string | null
          contact_stop_channel: string | null
          contact_stop_reason: string | null
          contact_stopped_at: string | null
          created_at: string
          created_by: string | null
          email: string | null
          email_finder_status: string | null
          email_follow_up_stop_reason: string | null
          email_follow_up_stopped_at: string | null
          email_found_at: string | null
          email_source: string | null
          energy_bill_received_at: string | null
          energy_email_count: number
          energy_email_sent_at: string | null
          energy_email_sent_by: string | null
          extra_emails: string[]
          follow_up_at: string | null
          follow_up_attempts: number
          follow_up_cycle_started_at: string | null
          follow_up_direction: Database["public"]["Enums"]["follow_up_direction"]
          follow_up_note: string | null
          full_name: string
          funding_email_count: number
          funding_email_sent_at: string | null
          funding_email_sent_by: string | null
          history_hidden_before: string | null
          id: string
          job_title: string | null
          last_call_outcome: string | null
          last_called_at: string | null
          lead_source: string | null
          lemlist_review: string | null
          notes: string | null
          parser_archived_at: string | null
          parser_route: string | null
          parser_score: number | null
          phone: string | null
          phone_type: string | null
          process: Database["public"]["Enums"]["follow_up_process"] | null
          product: Database["public"]["Enums"]["follow_up_product"] | null
          source: string | null
          status: string
          unread_reply_at: string | null
          updated_at: string
          website: string | null
          whatsapp_continue_on_inbound: boolean
        }
        ComputedFields: never
        Insert: {
          additional_contacts?: NonNullable<Json>
          assigned_at?: string | null
          assigned_to?: string | null
          call_approved_limit?: number | null
          call_reservation_id?: string | null
          call_started_count?: number | null
          call_status?: string
          caller_note?: string | null
          ch_number?: string | null
          ch_status?: string | null
          company?: string | null
          contact_review_at?: string | null
          contact_stop_channel?: string | null
          contact_stop_reason?: string | null
          contact_stopped_at?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          email_finder_status?: string | null
          email_follow_up_stop_reason?: string | null
          email_follow_up_stopped_at?: string | null
          email_found_at?: string | null
          email_source?: string | null
          energy_bill_received_at?: string | null
          energy_email_count?: number
          energy_email_sent_at?: string | null
          energy_email_sent_by?: string | null
          extra_emails?: string[]
          follow_up_at?: string | null
          follow_up_attempts?: number
          follow_up_cycle_started_at?: string | null
          follow_up_direction?: Database["public"]["Enums"]["follow_up_direction"]
          follow_up_note?: string | null
          full_name: string
          funding_email_count?: number
          funding_email_sent_at?: string | null
          funding_email_sent_by?: string | null
          history_hidden_before?: string | null
          id?: string
          job_title?: string | null
          last_call_outcome?: string | null
          last_called_at?: string | null
          lead_source?: string | null
          lemlist_review?: string | null
          notes?: string | null
          parser_archived_at?: string | null
          parser_route?: string | null
          parser_score?: number | null
          phone?: string | null
          phone_type?: string | null
          process?: Database["public"]["Enums"]["follow_up_process"] | null
          product?: Database["public"]["Enums"]["follow_up_product"] | null
          source?: string | null
          status?: string
          unread_reply_at?: string | null
          updated_at?: string
          website?: string | null
          whatsapp_continue_on_inbound?: boolean
        }
        Update: {
          additional_contacts?: NonNullable<Json>
          assigned_at?: string | null
          assigned_to?: string | null
          call_approved_limit?: number | null
          call_reservation_id?: string | null
          call_started_count?: number | null
          call_status?: string
          caller_note?: string | null
          ch_number?: string | null
          ch_status?: string | null
          company?: string | null
          contact_review_at?: string | null
          contact_stop_channel?: string | null
          contact_stop_reason?: string | null
          contact_stopped_at?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          email_finder_status?: string | null
          email_follow_up_stop_reason?: string | null
          email_follow_up_stopped_at?: string | null
          email_found_at?: string | null
          email_source?: string | null
          energy_bill_received_at?: string | null
          energy_email_count?: number
          energy_email_sent_at?: string | null
          energy_email_sent_by?: string | null
          extra_emails?: string[]
          follow_up_at?: string | null
          follow_up_attempts?: number
          follow_up_cycle_started_at?: string | null
          follow_up_direction?: Database["public"]["Enums"]["follow_up_direction"]
          follow_up_note?: string | null
          full_name?: string
          funding_email_count?: number
          funding_email_sent_at?: string | null
          funding_email_sent_by?: string | null
          history_hidden_before?: string | null
          id?: string
          job_title?: string | null
          last_call_outcome?: string | null
          last_called_at?: string | null
          lead_source?: string | null
          lemlist_review?: string | null
          notes?: string | null
          parser_archived_at?: string | null
          parser_route?: string | null
          parser_score?: number | null
          phone?: string | null
          phone_type?: string | null
          process?: Database["public"]["Enums"]["follow_up_process"] | null
          product?: Database["public"]["Enums"]["follow_up_product"] | null
          source?: string | null
          status?: string
          unread_reply_at?: string | null
          updated_at?: string
          website?: string | null
          whatsapp_continue_on_inbound?: boolean
        }
        Relationships: []
      }
      lemlist_replies: {
        Row: {
          activity_id: string
          body: string | null
          campaign_id: string | null
          campaign_name: string | null
          classification: string
          classified_at: string | null
          confidence: number
          contact_id: string | null
          created_at: string
          created_new_lead: boolean
          dismissed_at: string | null
          from_email: string | null
          id: string
          lead_id: string
          lemlist_lead_id: string | null
          method: string
          original_email: Json | null
          received_at: string
          seen_at: string | null
          send_user_email: string | null
          send_user_id: string | null
          send_user_mailbox_id: string | null
          snippet: string | null
          subject: string | null
          to_email: string | null
        }
        ComputedFields: never
        Insert: {
          activity_id: string
          body?: string | null
          campaign_id?: string | null
          campaign_name?: string | null
          classification?: string
          classified_at?: string | null
          confidence?: number
          contact_id?: string | null
          created_at?: string
          created_new_lead?: boolean
          dismissed_at?: string | null
          from_email?: string | null
          id?: string
          lead_id: string
          lemlist_lead_id?: string | null
          method?: string
          original_email?: Json | null
          received_at: string
          seen_at?: string | null
          send_user_email?: string | null
          send_user_id?: string | null
          send_user_mailbox_id?: string | null
          snippet?: string | null
          subject?: string | null
          to_email?: string | null
        }
        Update: {
          activity_id?: string
          body?: string | null
          campaign_id?: string | null
          campaign_name?: string | null
          classification?: string
          classified_at?: string | null
          confidence?: number
          contact_id?: string | null
          created_at?: string
          created_new_lead?: boolean
          dismissed_at?: string | null
          from_email?: string | null
          id?: string
          lead_id?: string
          lemlist_lead_id?: string | null
          method?: string
          original_email?: Json | null
          received_at?: string
          seen_at?: string | null
          send_user_email?: string | null
          send_user_id?: string | null
          send_user_mailbox_id?: string | null
          snippet?: string | null
          subject?: string | null
          to_email?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lemlist_replies_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lemlist_reply_screenings: {
        Row: {
          activity_id: string
          body: string | null
          campaign_id: string | null
          classification: string
          classified_at: string
          confidence: number
          from_email: string | null
          method: string
          received_at: string
        }
        ComputedFields: never
        Insert: {
          activity_id: string
          body?: string | null
          campaign_id?: string | null
          classification: string
          classified_at?: string
          confidence: number
          from_email?: string | null
          method: string
          received_at: string
        }
        Update: {
          activity_id?: string
          body?: string | null
          campaign_id?: string | null
          classification?: string
          classified_at?: string
          confidence?: number
          from_email?: string | null
          method?: string
          received_at?: string
        }
        Relationships: []
      }
      lemlist_sent: {
        Row: {
          body: string
          from_email: string | null
          id: string
          lead_id: string
          reply_id: string | null
          sent_at: string
          sent_by: string | null
          sent_by_name: string | null
          subject: string | null
          to_email: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          from_email?: string | null
          id?: string
          lead_id: string
          reply_id?: string | null
          sent_at?: string
          sent_by?: string | null
          sent_by_name?: string | null
          subject?: string | null
          to_email?: string | null
        }
        Update: {
          body?: string
          from_email?: string | null
          id?: string
          lead_id?: string
          reply_id?: string | null
          sent_at?: string
          sent_by?: string | null
          sent_by_name?: string | null
          subject?: string | null
          to_email?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lemlist_sent_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lemlist_sent_reply_id_fkey"
            columns: ["reply_id"]
            isOneToOne: false
            referencedRelation: "lemlist_replies"
            referencedColumns: ["id"]
          },
        ]
      }
      lemlist_sync_state: {
        Row: {
          id: string
          last_activity_at: string | null
          last_checked_at: string | null
          last_error: string | null
          replies_imported: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          last_activity_at?: string | null
          last_checked_at?: string | null
          last_error?: string | null
          replies_imported?: number
          updated_at?: string
        }
        Update: {
          id?: string
          last_activity_at?: string | null
          last_checked_at?: string | null
          last_error?: string | null
          replies_imported?: number
          updated_at?: string
        }
        Relationships: []
      }
      member_leaves: {
        Row: {
          created_at: string
          created_by: string | null
          end_date: string
          id: string
          leave_type: string
          note: string | null
          start_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          end_date: string
          id?: string
          leave_type?: string
          note?: string | null
          start_date: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          end_date?: string
          id?: string
          leave_type?: string
          note?: string | null
          start_date?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_leaves_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_processes: {
        Row: {
          active: boolean
          channel_focus: string
          member_id: string
          outbound_active: boolean
          process: Database["public"]["Enums"]["follow_up_process"]
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          channel_focus?: string
          member_id: string
          outbound_active?: boolean
          process: Database["public"]["Enums"]["follow_up_process"]
        }
        Update: {
          active?: boolean
          channel_focus?: string
          member_id?: string
          outbound_active?: boolean
          process?: Database["public"]["Enums"]["follow_up_process"]
        }
        Relationships: [
          {
            foreignKeyName: "member_processes_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_import_runs: {
        Row: {
          created: number
          created_at: string
          date_from: string
          date_to: string
          distribute: boolean
          dry_run: boolean
          error: string | null
          existing: number
          form_id: string
          id: string
          no_contact: number
          run_by: string | null
          send_whatsapp: boolean
          total: number
        }
        ComputedFields: never
        Insert: {
          created?: number
          created_at?: string
          date_from: string
          date_to: string
          distribute?: boolean
          dry_run: boolean
          error?: string | null
          existing?: number
          form_id: string
          id?: string
          no_contact?: number
          run_by?: string | null
          send_whatsapp?: boolean
          total?: number
        }
        Update: {
          created?: number
          created_at?: string
          date_from?: string
          date_to?: string
          distribute?: boolean
          dry_run?: boolean
          error?: string | null
          existing?: number
          form_id?: string
          id?: string
          no_contact?: number
          run_by?: string | null
          send_whatsapp?: boolean
          total?: number
        }
        Relationships: []
      }
      meta_lead_events: {
        Row: {
          attempts: number
          claimed_at: string | null
          error: string | null
          id: string
          is_test: boolean
          leadgen_id: string
          processed_at: string | null
          raw_payload: NonNullable<Json>
          received_at: string
          retry_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          claimed_at?: string | null
          error?: string | null
          id?: string
          is_test?: boolean
          leadgen_id: string
          processed_at?: string | null
          raw_payload: NonNullable<Json>
          received_at?: string
          retry_at?: string
        }
        Update: {
          attempts?: number
          claimed_at?: string | null
          error?: string | null
          id?: string
          is_test?: boolean
          leadgen_id?: string
          processed_at?: string | null
          raw_payload?: NonNullable<Json>
          received_at?: string
          retry_at?: string
        }
        Relationships: []
      }
      meta_leads: {
        Row: {
          ad_id: string | null
          ad_name: string | null
          adset_id: string | null
          adset_name: string | null
          answers: NonNullable<Json>
          campaign_id: string | null
          campaign_name: string | null
          company: string | null
          consent: Json | null
          created_time: string | null
          email: string | null
          form_id: string | null
          form_name: string | null
          full_name: string | null
          id: string
          job_title: string | null
          lead_id: string
          leadgen_id: string
          page_id: string | null
          phone: string | null
          platform: string | null
          raw_json: NonNullable<Json>
          received_at: string
        }
        ComputedFields: never
        Insert: {
          ad_id?: string | null
          ad_name?: string | null
          adset_id?: string | null
          adset_name?: string | null
          answers?: NonNullable<Json>
          campaign_id?: string | null
          campaign_name?: string | null
          company?: string | null
          consent?: Json | null
          created_time?: string | null
          email?: string | null
          form_id?: string | null
          form_name?: string | null
          full_name?: string | null
          id?: string
          job_title?: string | null
          lead_id: string
          leadgen_id: string
          page_id?: string | null
          phone?: string | null
          platform?: string | null
          raw_json: NonNullable<Json>
          received_at?: string
        }
        Update: {
          ad_id?: string | null
          ad_name?: string | null
          adset_id?: string | null
          adset_name?: string | null
          answers?: NonNullable<Json>
          campaign_id?: string | null
          campaign_name?: string | null
          company?: string | null
          consent?: Json | null
          created_time?: string | null
          email?: string | null
          form_id?: string | null
          form_name?: string | null
          full_name?: string | null
          id?: string
          job_title?: string | null
          lead_id?: string
          leadgen_id?: string
          page_id?: string | null
          phone?: string | null
          platform?: string | null
          raw_json?: NonNullable<Json>
          received_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "meta_leads_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_mapping_overrides: {
        Row: {
          confirmed_at: string | null
          confirmed_by: string | null
          external_id: string
          form_id: string
          id: string
          level: string
          name: string
          process: Database["public"]["Enums"]["follow_up_process"]
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string | null
          confirmed_by?: string | null
          external_id: string
          form_id: string
          id?: string
          level: string
          name?: string
          process: Database["public"]["Enums"]["follow_up_process"]
        }
        Update: {
          confirmed_at?: string | null
          confirmed_by?: string | null
          external_id?: string
          form_id?: string
          id?: string
          level?: string
          name?: string
          process?: Database["public"]["Enums"]["follow_up_process"]
        }
        Relationships: []
      }
      monthly_results: {
        Row: {
          approved_funding: number
          closed_deals: number
          deal_target: number
          funding_target: number
          month: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          approved_funding?: number
          closed_deals?: number
          deal_target?: number
          funding_target?: number
          month: string
          user_id: string
        }
        Update: {
          approved_funding?: number
          closed_deals?: number
          deal_target?: number
          funding_target?: number
          month?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "monthly_results_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      new_companies: {
        Row: {
          address_line_1: string | null
          company_name: string | null
          company_number: string
          company_status: string | null
          company_type: string | null
          contact_company_name: string | null
          contact_company_number: string | null
          contact_director_name: string | null
          contact_source: string | null
          converted_inbound_at: string | null
          country: string | null
          date_of_creation: string | null
          director_names: string[] | null
          director_officers: Json | null
          directors_attempts: number
          directors_checked_at: string | null
          directors_status: string
          email: string | null
          enrichment_attempts: number
          enrichment_checked_at: string | null
          enrichment_status: string
          first_seen_at: string
          jurisdiction: string | null
          lead_id: string | null
          locality: string | null
          other_companies: Json | null
          other_company_count: number | null
          phone: string | null
          postal_code: string | null
          pushed_to_leads_at: string | null
          qualified: boolean
          raw: Json | null
          registered_office: Json | null
          sic_codes: string[] | null
          website: string | null
          website_verified_by: string | null
          website_verified_url: string | null
        }
        ComputedFields: never
        Insert: {
          address_line_1?: string | null
          company_name?: string | null
          company_number: string
          company_status?: string | null
          company_type?: string | null
          contact_company_name?: string | null
          contact_company_number?: string | null
          contact_director_name?: string | null
          contact_source?: string | null
          converted_inbound_at?: string | null
          country?: string | null
          date_of_creation?: string | null
          director_names?: string[] | null
          director_officers?: Json | null
          directors_attempts?: number
          directors_checked_at?: string | null
          directors_status?: string
          email?: string | null
          enrichment_attempts?: number
          enrichment_checked_at?: string | null
          enrichment_status?: string
          first_seen_at?: string
          jurisdiction?: string | null
          lead_id?: string | null
          locality?: string | null
          other_companies?: Json | null
          other_company_count?: number | null
          phone?: string | null
          postal_code?: string | null
          pushed_to_leads_at?: string | null
          qualified?: boolean
          raw?: Json | null
          registered_office?: Json | null
          sic_codes?: string[] | null
          website?: string | null
          website_verified_by?: string | null
          website_verified_url?: string | null
        }
        Update: {
          address_line_1?: string | null
          company_name?: string | null
          company_number?: string
          company_status?: string | null
          company_type?: string | null
          contact_company_name?: string | null
          contact_company_number?: string | null
          contact_director_name?: string | null
          contact_source?: string | null
          converted_inbound_at?: string | null
          country?: string | null
          date_of_creation?: string | null
          director_names?: string[] | null
          director_officers?: Json | null
          directors_attempts?: number
          directors_checked_at?: string | null
          directors_status?: string
          email?: string | null
          enrichment_attempts?: number
          enrichment_checked_at?: string | null
          enrichment_status?: string
          first_seen_at?: string
          jurisdiction?: string | null
          lead_id?: string | null
          locality?: string | null
          other_companies?: Json | null
          other_company_count?: number | null
          phone?: string | null
          postal_code?: string | null
          pushed_to_leads_at?: string | null
          qualified?: boolean
          raw?: Json | null
          registered_office?: Json | null
          sic_codes?: string[] | null
          website?: string | null
          website_verified_by?: string | null
          website_verified_url?: string | null
        }
        Relationships: []
      }
      performance_targets: {
        Row: {
          daily_interested: number
          id: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          daily_interested?: number
          id?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          daily_interested?: number
          id?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          email: string
          full_name: string | null
          id: string
          notification_email: string | null
          status: string
          updated_at: string
          voiso_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          email: string
          full_name?: string | null
          id: string
          notification_email?: string | null
          status?: string
          updated_at?: string
          voiso_user_id?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          notification_email?: string | null
          status?: string
          updated_at?: string
          voiso_user_id?: string | null
        }
        Relationships: []
      }
      prospect_channel_results: {
        Row: {
          channel: string
          decided_at: string
          decided_by: string | null
          id: string
          lead_id: string
          reason: string | null
          result: string
          source: string
          source_message_id: string | null
        }
        ComputedFields: never
        Insert: {
          channel: string
          decided_at?: string
          decided_by?: string | null
          id?: string
          lead_id: string
          reason?: string | null
          result: string
          source?: string
          source_message_id?: string | null
        }
        Update: {
          channel?: string
          decided_at?: string
          decided_by?: string | null
          id?: string
          lead_id?: string
          reason?: string | null
          result?: string
          source?: string
          source_message_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prospect_channel_results_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      sms_messages: {
        Row: {
          body: string
          direction: string
          error: string | null
          follow_up_task_id: string | null
          id: string
          lead_id: string | null
          occurred_at: string
          phone: string
          provider_id: string | null
          run_id: string | null
          sent_by: string | null
          state: string
          step: number | null
        }
        ComputedFields: never
        Insert: {
          body: string
          direction: string
          error?: string | null
          follow_up_task_id?: string | null
          id?: string
          lead_id?: string | null
          occurred_at?: string
          phone: string
          provider_id?: string | null
          run_id?: string | null
          sent_by?: string | null
          state?: string
          step?: number | null
        }
        Update: {
          body?: string
          direction?: string
          error?: string | null
          follow_up_task_id?: string | null
          id?: string
          lead_id?: string | null
          occurred_at?: string
          phone?: string
          provider_id?: string | null
          run_id?: string | null
          sent_by?: string | null
          state?: string
          step?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "sms_messages_follow_up_task_id_fkey"
            columns: ["follow_up_task_id"]
            isOneToOne: false
            referencedRelation: "follow_up_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sms_messages_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sms_messages_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "sms_sequence_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sms_messages_sent_by_fkey"
            columns: ["sent_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sms_sequence_runs: {
        Row: {
          agent_id: string
          claimed_at: string | null
          consent_agreed_at: string | null
          consent_at: string
          consent_note: string
          created_at: string
          due_at: string
          follow_up_enrolment_id: string | null
          id: string
          last_error: string | null
          lead_id: string
          messages: NonNullable<Json>
          next_step: number
          phone: string
          started_at: string
          state: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          claimed_at?: string | null
          consent_agreed_at?: string | null
          consent_at?: string
          consent_note: string
          created_at?: string
          due_at: string
          follow_up_enrolment_id?: string | null
          id?: string
          last_error?: string | null
          lead_id: string
          messages: NonNullable<Json>
          next_step?: number
          phone: string
          started_at: string
          state?: string
          updated_at?: string
        }
        Update: {
          agent_id?: string
          claimed_at?: string | null
          consent_agreed_at?: string | null
          consent_at?: string
          consent_note?: string
          created_at?: string
          due_at?: string
          follow_up_enrolment_id?: string | null
          id?: string
          last_error?: string | null
          lead_id?: string
          messages?: NonNullable<Json>
          next_step?: number
          phone?: string
          started_at?: string
          state?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sms_sequence_runs_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sms_sequence_runs_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      support_audit: {
        Row: {
          action: string
          actor_id: string | null
          contact_id: string | null
          created_at: string
          detail: NonNullable<Json>
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          contact_id?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          contact_id?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
        }
        Relationships: []
      }
      support_contact_services: {
        Row: {
          contact_id: string
          enabled: boolean
          service_id: string
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          enabled?: boolean
          service_id: string
        }
        Update: {
          contact_id?: string
          enabled?: boolean
          service_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_contact_services_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "support_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_contact_services_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "support_services"
            referencedColumns: ["id"]
          },
        ]
      }
      support_contacts: {
        Row: {
          created_at: string
          created_by: string | null
          email: string | null
          email_assigned_to: string | null
          id: string
          last_message_at: string | null
          last_message_preview: string | null
          name: string | null
          phone: string | null
          receive_everything: boolean
          source: string
          source_ref: string | null
          status: string
          unread: boolean
          whatsapp_number_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          email?: string | null
          email_assigned_to?: string | null
          id?: string
          last_message_at?: string | null
          last_message_preview?: string | null
          name?: string | null
          phone?: string | null
          receive_everything?: boolean
          source: string
          source_ref?: string | null
          status?: string
          unread?: boolean
          whatsapp_number_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          email?: string | null
          email_assigned_to?: string | null
          id?: string
          last_message_at?: string | null
          last_message_preview?: string | null
          name?: string | null
          phone?: string | null
          receive_everything?: boolean
          source?: string
          source_ref?: string | null
          status?: string
          unread?: boolean
          whatsapp_number_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "support_contacts_email_assigned_to_fkey"
            columns: ["email_assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_contacts_whatsapp_number_id_fkey"
            columns: ["whatsapp_number_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_numbers"
            referencedColumns: ["id"]
          },
        ]
      }
      support_notes: {
        Row: {
          author_id: string | null
          author_name: string | null
          body: string
          contact_id: string
          created_at: string
          id: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          author_name?: string | null
          body: string
          contact_id: string
          created_at?: string
          id?: string
        }
        Update: {
          author_id?: string | null
          author_name?: string | null
          body?: string
          contact_id?: string
          created_at?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_notes_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "support_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      support_outreach_messages: {
        Row: {
          actor_name: string
          body: string
          channel: string
          consent_at: string | null
          consent_note: string | null
          contact_id: string
          error: string | null
          id: string
          occurred_at: string
          phone: string
          provider_id: string | null
          reservation_id: string
          sent_by: string | null
          state: string
        }
        ComputedFields: never
        Insert: {
          actor_name?: string
          body?: string
          channel: string
          consent_at?: string | null
          consent_note?: string | null
          contact_id: string
          error?: string | null
          id?: string
          occurred_at?: string
          phone: string
          provider_id?: string | null
          reservation_id: string
          sent_by?: string | null
          state?: string
        }
        Update: {
          actor_name?: string
          body?: string
          channel?: string
          consent_at?: string | null
          consent_note?: string | null
          contact_id?: string
          error?: string | null
          id?: string
          occurred_at?: string
          phone?: string
          provider_id?: string | null
          reservation_id?: string
          sent_by?: string | null
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_outreach_messages_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "support_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_outreach_messages_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "support_send_log"
            referencedColumns: ["id"]
          },
        ]
      }
      support_quick_replies: {
        Row: {
          body: string
          channel: string
          created_at: string
          id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          body: string
          channel: string
          created_at?: string
          id?: string
          title: string
        }
        Update: {
          body?: string
          channel?: string
          created_at?: string
          id?: string
          title?: string
        }
        Relationships: []
      }
      support_send_log: {
        Row: {
          actor_id: string
          channel: string
          contact_id: string
          created_at: string
          error: string | null
          id: string
          message_id: string | null
          state: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          channel: string
          contact_id: string
          created_at?: string
          error?: string | null
          id?: string
          message_id?: string | null
          state?: string
        }
        Update: {
          actor_id?: string
          channel?: string
          contact_id?: string
          created_at?: string
          error?: string | null
          id?: string
          message_id?: string | null
          state?: string
        }
        Relationships: []
      }
      support_services: {
        Row: {
          active: boolean
          id: string
          name: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          id?: string
          name: string
          sort?: number
        }
        Update: {
          active?: boolean
          id?: string
          name?: string
          sort?: number
        }
        Relationships: []
      }
      support_status_history: {
        Row: {
          changed_at: string
          changed_by: string | null
          changed_by_name: string | null
          contact_id: string
          id: string
          new_status: string
          old_status: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          contact_id: string
          id?: string
          new_status: string
          old_status: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          contact_id?: string
          id?: string
          new_status?: string
          old_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_status_history_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "support_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      voiso_calls: {
        Row: {
          credited_by: string | null
          disposition: string | null
          end_reason: string | null
          ended_at: string | null
          from_number: string | null
          id: string
          is_real: boolean
          ivr_seconds: number
          lead_id: string | null
          member_id: string | null
          overall_seconds: number
          phone_key: string | null
          started_at: string
          subtype: string | null
          synced_at: string
          talk_seconds: number
          to_number: string | null
          voiso_user_email: string | null
          voiso_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          credited_by?: string | null
          disposition?: string | null
          end_reason?: string | null
          ended_at?: string | null
          from_number?: string | null
          id: string
          is_real?: boolean
          ivr_seconds?: number
          lead_id?: string | null
          member_id?: string | null
          overall_seconds?: number
          phone_key?: string | null
          started_at: string
          subtype?: string | null
          synced_at?: string
          talk_seconds?: number
          to_number?: string | null
          voiso_user_email?: string | null
          voiso_user_id?: string | null
        }
        Update: {
          credited_by?: string | null
          disposition?: string | null
          end_reason?: string | null
          ended_at?: string | null
          from_number?: string | null
          id?: string
          is_real?: boolean
          ivr_seconds?: number
          lead_id?: string | null
          member_id?: string | null
          overall_seconds?: number
          phone_key?: string | null
          started_at?: string
          subtype?: string | null
          synced_at?: string
          talk_seconds?: number
          to_number?: string | null
          voiso_user_email?: string | null
          voiso_user_id?: string | null
        }
        Relationships: []
      }
      voiso_sync_state: {
        Row: {
          calls_synced: number
          id: string
          last_checked_at: string | null
          last_error: string | null
          last_started_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          calls_synced?: number
          id?: string
          last_checked_at?: string | null
          last_error?: string | null
          last_started_at?: string | null
          updated_at?: string
        }
        Update: {
          calls_synced?: number
          id?: string
          last_checked_at?: string | null
          last_error?: string | null
          last_started_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      warm_flow_access: {
        Row: {
          created_at: string
          granted_by: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          granted_by?: string
          user_id: string
        }
        Update: {
          created_at?: string
          granted_by?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warm_flow_access_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      warm_flow_bills: {
        Row: {
          file_size: number
          id: string
          lead_id: string
          mime_type: string
          received_at: string
          storage_path: string
          whatsapp_message_id: string
        }
        ComputedFields: never
        Insert: {
          file_size: number
          id?: string
          lead_id: string
          mime_type: string
          received_at?: string
          storage_path: string
          whatsapp_message_id: string
        }
        Update: {
          file_size?: number
          id?: string
          lead_id?: string
          mime_type?: string
          received_at?: string
          storage_path?: string
          whatsapp_message_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warm_flow_bills_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      warm_flow_concern_answers: {
        Row: {
          choice_button_id: string | null
          choice_label: string
          company_number: string | null
          id: string
          lead_id: string
          received_at: string
          resulting_process: Database["public"]["Enums"]["follow_up_process"]
          source: string
          whatsapp_message_id: string
        }
        ComputedFields: never
        Insert: {
          choice_button_id?: string | null
          choice_label: string
          company_number?: string | null
          id?: string
          lead_id: string
          received_at?: string
          resulting_process: Database["public"]["Enums"]["follow_up_process"]
          source: string
          whatsapp_message_id: string
        }
        Update: {
          choice_button_id?: string | null
          choice_label?: string
          company_number?: string | null
          id?: string
          lead_id?: string
          received_at?: string
          resulting_process?: Database["public"]["Enums"]["follow_up_process"]
          source?: string
          whatsapp_message_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warm_flow_concern_answers_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      warm_flow_messages: {
        Row: {
          active: boolean
          body: string
          buttons: NonNullable<Json>
          key: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          body: string
          buttons: NonNullable<Json>
          key: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          body?: string
          buttons?: NonNullable<Json>
          key?: string
          updated_at?: string
        }
        Relationships: []
      }
      whatsapp_account_state: {
        Row: {
          id: number
          paused: boolean
          reason: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id: number
          paused?: boolean
          reason?: string | null
          updated_at?: string
        }
        Update: {
          id?: number
          paused?: boolean
          reason?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      whatsapp_messages: {
        Row: {
          body: string
          delivered_at: string | null
          direction: string
          error: Json | null
          failed_at: string | null
          follow_up_task_id: string | null
          id: string
          lead_id: string | null
          media: Json | null
          occurred_at: string
          phone: string
          provider_id: string | null
          read_at: string | null
          sent_at: string | null
          sent_by: string | null
          sequence_run_id: string | null
          sequence_step: number | null
          state: string
          support_contact_id: string | null
          template_name: string | null
          whatsapp_number_id: string | null
        }
        ComputedFields: never
        Insert: {
          body?: string
          delivered_at?: string | null
          direction: string
          error?: Json | null
          failed_at?: string | null
          follow_up_task_id?: string | null
          id?: string
          lead_id?: string | null
          media?: Json | null
          occurred_at?: string
          phone: string
          provider_id?: string | null
          read_at?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sequence_run_id?: string | null
          sequence_step?: number | null
          state?: string
          support_contact_id?: string | null
          template_name?: string | null
          whatsapp_number_id?: string | null
        }
        Update: {
          body?: string
          delivered_at?: string | null
          direction?: string
          error?: Json | null
          failed_at?: string | null
          follow_up_task_id?: string | null
          id?: string
          lead_id?: string | null
          media?: Json | null
          occurred_at?: string
          phone?: string
          provider_id?: string | null
          read_at?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sequence_run_id?: string | null
          sequence_step?: number | null
          state?: string
          support_contact_id?: string | null
          template_name?: string | null
          whatsapp_number_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_messages_follow_up_task_id_fkey"
            columns: ["follow_up_task_id"]
            isOneToOne: false
            referencedRelation: "follow_up_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_messages_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_messages_sequence_run_id_fkey"
            columns: ["sequence_run_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_sequence_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_messages_support_contact_id_fkey"
            columns: ["support_contact_id"]
            isOneToOne: false
            referencedRelation: "support_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_messages_whatsapp_number_id_fkey"
            columns: ["whatsapp_number_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_numbers"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_numbers: {
        Row: {
          account_pause_reason: string | null
          account_paused: boolean
          active: boolean
          display_name: string
          display_number: string
          health: Json | null
          health_checked_at: string | null
          id: string
          is_default: boolean
          phone_number_id: string | null
          process_scope: Database["public"]["Enums"]["follow_up_process"][]
          purpose: string
          state: string
          token_secret_name: string | null
          waba_id: string | null
        }
        ComputedFields: never
        Insert: {
          account_pause_reason?: string | null
          account_paused?: boolean
          active?: boolean
          display_name: string
          display_number: string
          health?: Json | null
          health_checked_at?: string | null
          id?: string
          is_default?: boolean
          phone_number_id?: string | null
          process_scope?: Database["public"]["Enums"]["follow_up_process"][]
          purpose: string
          state?: string
          token_secret_name?: string | null
          waba_id?: string | null
        }
        Update: {
          account_pause_reason?: string | null
          account_paused?: boolean
          active?: boolean
          display_name?: string
          display_number?: string
          health?: Json | null
          health_checked_at?: string | null
          id?: string
          is_default?: boolean
          phone_number_id?: string | null
          process_scope?: Database["public"]["Enums"]["follow_up_process"][]
          purpose?: string
          state?: string
          token_secret_name?: string | null
          waba_id?: string | null
        }
        Relationships: []
      }
      whatsapp_sequence_runs: {
        Row: {
          agent_id: string
          agent_name: string
          amount: string
          claimed_at: string | null
          client_name: string
          consent_at: string
          due_at: string
          id: string
          last_error: string | null
          lead_id: string
          next_step: number
          phone: string
          started_at: string
          state: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          agent_name: string
          amount: string
          claimed_at?: string | null
          client_name: string
          consent_at?: string
          due_at?: string
          id?: string
          last_error?: string | null
          lead_id: string
          next_step?: number
          phone: string
          started_at?: string
          state?: string
          updated_at?: string
        }
        Update: {
          agent_id?: string
          agent_name?: string
          amount?: string
          claimed_at?: string | null
          client_name?: string
          consent_at?: string
          due_at?: string
          id?: string
          last_error?: string | null
          lead_id?: string
          next_step?: number
          phone?: string
          started_at?: string
          state?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_sequence_runs_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_sequence_runs_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_settings: {
        Row: {
          id: number
          language: string
          parameters: NonNullable<Json>
          template_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id: number
          language?: string
          parameters?: NonNullable<Json>
          template_name?: string
          updated_at?: string
        }
        Update: {
          id?: number
          language?: string
          parameters?: NonNullable<Json>
          template_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      whatsapp_status_events: {
        Row: {
          delivery_id: string
          errors: Json | null
          item_index: number
          provider_at: string
          provider_id: string
          reconciled_at: string | null
          retry_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          delivery_id: string
          errors?: Json | null
          item_index: number
          provider_at: string
          provider_id: string
          reconciled_at?: string | null
          retry_at?: string
          status: string
        }
        Update: {
          delivery_id?: string
          errors?: Json | null
          item_index?: number
          provider_at?: string
          provider_id?: string
          reconciled_at?: string | null
          retry_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_status_events_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_webhook_events"
            referencedColumns: ["delivery_id"]
          },
        ]
      }
      whatsapp_webhook_events: {
        Row: {
          delivery_id: string
          event: string
          payload: NonNullable<Json>
          processed_at: string | null
          processing_error: string | null
          received_at: string
          retry_at: string
          tagged_at: string | null
        }
        ComputedFields: never
        Insert: {
          delivery_id: string
          event: string
          payload: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
          retry_at?: string
          tagged_at?: string | null
        }
        Update: {
          delivery_id?: string
          event?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
          retry_at?: string
          tagged_at?: string | null
        }
        Relationships: []
      }
      work_sessions: {
        Row: {
          auto_ended: boolean
          available_checked: boolean
          created_at: string
          current_status: string | null
          edited_by_admin: boolean
          ended_at: string | null
          id: string
          note: string | null
          started_at: string
          status_since: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auto_ended?: boolean
          available_checked?: boolean
          created_at?: string
          current_status?: string | null
          edited_by_admin?: boolean
          ended_at?: string | null
          id?: string
          note?: string | null
          started_at?: string
          status_since?: string | null
          user_id: string
        }
        Update: {
          auto_ended?: boolean
          available_checked?: boolean
          created_at?: string
          current_status?: string | null
          edited_by_admin?: boolean
          ended_at?: string | null
          id?: string
          note?: string | null
          started_at?: string
          status_since?: string | null
          user_id?: string
        }
        Relationships: []
      }
      work_status_periods: {
        Row: {
          created_at: string
          ended_at: string | null
          id: string
          session_id: string
          started_at: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ended_at?: string | null
          id?: string
          session_id: string
          started_at?: string
          status: string
          user_id: string
        }
        Update: {
          created_at?: string
          ended_at?: string | null
          id?: string
          session_id?: string
          started_at?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_status_periods_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "work_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      achievement_confirmation_text: {
        Args: { p_body: string }
        Returns: boolean
      }
      add_warm_flow_lead: {
        Args: {
          p_company_name: string
          p_company_number?: string
          p_email?: string
          p_full_name: string
          p_notes?: string
          p_phone: string
          p_website?: string
        }
        Returns: string
      }
      advance_follow_ups: { Args: Record<PropertyKey, never>; Returns: number }
      agent_prospect_schedule: {
        Args: { p_member: string; p_page?: number; p_scenario: string }
        Returns: Json
      }
      agent_prospect_tracks: {
        Args: {
          p_direction?: Database["public"]["Enums"]["follow_up_direction"]
          p_member: string
          p_page?: number
          p_scenario: string
        }
        Returns: Json
      }
      analytics_caller_leads: {
        Args: {
          p_caller: string
          p_end?: string
          p_limit?: number
          p_stage: string
          p_start?: string
        }
        Returns: Json
      }
      analytics_caller_leads_range: {
        Args: {
          p_caller: string
          p_end: string
          p_limit?: number
          p_stage: string
          p_start: string
        }
        Returns: Json
      }
      approve_one_prospect_call: {
        Args: { p_lead: string; p_note: string }
        Returns: undefined
      }
      assign_leads: {
        Args: { p_ids: string[]; p_member: string; p_override?: boolean }
        Returns: Json
      }
      attendance_auto_logout: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      can_correct_shifts: { Args: { _user_id: string }; Returns: boolean }
      can_edit_emails: { Args: { _user_id: string }; Returns: boolean }
      can_email_lead: { Args: { _lead_id: string }; Returns: boolean }
      can_manage_hiring: { Args: { _user_id: string }; Returns: boolean }
      can_view_analytics: { Args: { _user_id: string }; Returns: boolean }
      can_view_interested_leads: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      can_view_team: { Args: { _user_id: string }; Returns: boolean }
      can_view_warm_flow: { Args: Record<PropertyKey, never>; Returns: boolean }
      ch_claim_directors: {
        Args: Record<PropertyKey, never>
        Returns: {
          address_line_1: string | null
          company_name: string | null
          company_number: string
          company_status: string | null
          company_type: string | null
          contact_company_name: string | null
          contact_company_number: string | null
          contact_director_name: string | null
          contact_source: string | null
          converted_inbound_at: string | null
          country: string | null
          date_of_creation: string | null
          director_names: string[] | null
          director_officers: Json | null
          directors_attempts: number
          directors_checked_at: string | null
          directors_status: string
          email: string | null
          enrichment_attempts: number
          enrichment_checked_at: string | null
          enrichment_status: string
          first_seen_at: string
          jurisdiction: string | null
          lead_id: string | null
          locality: string | null
          other_companies: Json | null
          other_company_count: number | null
          phone: string | null
          postal_code: string | null
          pushed_to_leads_at: string | null
          qualified: boolean
          raw: Json | null
          registered_office: Json | null
          sic_codes: string[] | null
          website: string | null
          website_verified_by: string | null
          website_verified_url: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "new_companies"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      ch_claim_enrichment: {
        Args: Record<PropertyKey, never>
        Returns: {
          address_line_1: string | null
          company_name: string | null
          company_number: string
          company_status: string | null
          company_type: string | null
          contact_company_name: string | null
          contact_company_number: string | null
          contact_director_name: string | null
          contact_source: string | null
          converted_inbound_at: string | null
          country: string | null
          date_of_creation: string | null
          director_names: string[] | null
          director_officers: Json | null
          directors_attempts: number
          directors_checked_at: string | null
          directors_status: string
          email: string | null
          enrichment_attempts: number
          enrichment_checked_at: string | null
          enrichment_status: string
          first_seen_at: string
          jurisdiction: string | null
          lead_id: string | null
          locality: string | null
          other_companies: Json | null
          other_company_count: number | null
          phone: string | null
          postal_code: string | null
          pushed_to_leads_at: string | null
          qualified: boolean
          raw: Json | null
          registered_office: Json | null
          sic_codes: string[] | null
          website: string | null
          website_verified_by: string | null
          website_verified_url: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "new_companies"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      ch_error_retryable: {
        Args: {
          at_time: string
          attempts: number
          checked_at: string
          status: string
        }
        Returns: boolean
      }
      ch_feed_summary: { Args: Record<PropertyKey, never>; Returns: Json }
      ch_push_lead: { Args: { p_number: string }; Returns: string }
      ch_push_lead_manual: {
        Args: {
          p_director: string
          p_email: string
          p_number: string
          p_phone: string
          p_source_company: string
          p_website: string
        }
        Returns: string
      }
      ch_website_key: { Args: { p: string }; Returns: string }
      claim_company_lead: { Args: { p_lead: string }; Returns: string }
      claim_funding_sequence: {
        Args: Record<PropertyKey, never>
        Returns: {
          agent_id: string | null
          agent_name: string
          claimed_at: string | null
          due_at: string
          first_email_id: string
          id: string
          last_error: string | null
          lead_id: string
          next_step: number
          recipient_email: string
          started_at: string
          state: string
          template_values: Json | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "funding_sequence_runs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_sms_sequence: {
        Args: Record<PropertyKey, never>
        Returns: {
          agent_id: string
          claimed_at: string | null
          consent_agreed_at: string | null
          consent_at: string
          consent_note: string
          created_at: string
          due_at: string
          follow_up_enrolment_id: string | null
          id: string
          last_error: string | null
          lead_id: string
          messages: NonNullable<Json>
          next_step: number
          phone: string
          started_at: string
          state: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "sms_sequence_runs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_whatsapp_sequence: {
        Args: Record<PropertyKey, never>
        Returns: {
          agent_id: string
          agent_name: string
          amount: string
          claimed_at: string | null
          client_name: string
          consent_at: string
          due_at: string
          id: string
          last_error: string | null
          lead_id: string
          next_step: number
          phone: string
          started_at: string
          state: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "whatsapp_sequence_runs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      contact_review_action: {
        Args: { p_evidence: string; p_lead: string; p_renewed: boolean }
        Returns: undefined
      }
      csv_delete_begin: { Args: { p_source: string }; Returns: undefined }
      csv_delete_preview: { Args: { p_source: string }; Returns: Json }
      csv_delete_step: {
        Args: { p_batch?: number; p_source: string }
        Returns: Json
      }
      csv_source_analytics: { Args: Record<PropertyKey, never>; Returns: Json }
      duplicate_group_leads: {
        Args: { p_phone_key: string }
        Returns: {
          assigned_to: string
          call_status: string
          company: string
          created_at: string
          csv_labels: string
          email: string
          follow_up_at: string
          full_name: string
          id: string
          last_call_outcome: string
          last_called_at: string
          phone: string
          source: string
          status: string
          website: string
        }[]
      }
      duplicate_phone_groups: {
        Args: { p_limit?: number; p_offset?: number; p_source?: string }
        Returns: {
          copies: number
          phone_key: string
          sample_name: string
          total_extra: number
          total_groups: number
        }[]
      }
      email_finder_job_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          done: number
          failed: number
          job_id: string
          pending: number
          total: number
          with_emails: number
        }[]
      }
      email_list_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          list_id: string
          total: number
        }[]
      }
      enroll_inbound_lead: {
        Args: {
          p_contact: Json
          p_process: Database["public"]["Enums"]["follow_up_process"]
          p_source: string
        }
        Returns: Json
      }
      enroll_leads: {
        Args: {
          lead_ids: string[]
          product: Database["public"]["Enums"]["follow_up_product"]
        }
        Returns: Json
      }
      existing_phones: { Args: { p_phones: string[] }; Returns: string[] }
      explicit_contact_opt_out: { Args: { p_text: string }; Returns: boolean }
      finder_write_back: {
        Args: { p_email: string; p_replace?: boolean; p_row: string }
        Returns: string
      }
      finish_prospect_call: {
        Args: { p_lead: string; p_reservation: string; p_started: boolean }
        Returns: undefined
      }
      finish_prospect_conversation: {
        Args: { p_lead: string; p_note?: string; p_won: boolean }
        Returns: undefined
      }
      follow_up_access: { Args: { p_lead: string }; Returns: boolean }
      follow_up_action: {
        Args: { p_action: string; p_id: string; p_note?: string }
        Returns: undefined
      }
      follow_up_add_variant: {
        Args: {
          p_body: string
          p_channel: string
          p_product: Database["public"]["Enums"]["follow_up_product"]
          p_stage: string
          p_subject: string
        }
        Returns: string
      }
      follow_up_analytics: { Args: Record<PropertyKey, never>; Returns: Json }
      follow_up_called_candidates: { Args: { p_ids: string[] }; Returns: Json }
      follow_up_catchup: {
        Args: {
          p_caller?: string
          p_cap?: number
          p_confirm?: boolean
          p_product?: Database["public"]["Enums"]["follow_up_product"]
        }
        Returns: Json
      }
      follow_up_claim: {
        Args: {
          p_automatic: boolean
          p_body: string
          p_id: string
          p_inbox: string
          p_subject: string
          p_template: string
        }
        Returns: boolean
      }
      follow_up_coverage: { Args: Record<PropertyKey, never>; Returns: Json }
      follow_up_declined: { Args: { p_text: string }; Returns: boolean }
      follow_up_due: {
        Args: { p_channel: string; p_offset: number; p_start: string }
        Returns: string
      }
      follow_up_eligible: { Args: { p_lead: string }; Returns: boolean }
      follow_up_email_allowed: {
        Args: { p_agent: string; p_lead: string }
        Returns: boolean
      }
      follow_up_engine_due: {
        Args: { p_channel: string; p_enrolment: string; p_offset: number }
        Returns: string
      }
      follow_up_first_due: {
        Args: { p_call: string; p_follow: string; p_now: string }
        Returns: string
      }
      follow_up_hub: {
        Args: {
          p_bucket?: string
          p_caller?: string
          p_lead?: string
          p_page?: number
        }
        Returns: Json
      }
      follow_up_import_phones: {
        Args: { p_phones: string[] }
        Returns: string[]
      }
      follow_up_last_call: { Args: { p_lead: string }; Returns: string }
      follow_up_lead_sms_consent: {
        Args: { p_lead: string; p_note: string }
        Returns: undefined
      }
      follow_up_lead_sms_consent_timed: {
        Args: { p_agreed_at: string; p_lead: string; p_note: string }
        Returns: Json
      }
      follow_up_overdue_summary: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      follow_up_process_analytics: {
        Args: {
          p_direction?: Database["public"]["Enums"]["follow_up_direction"]
          p_process?: Database["public"]["Enums"]["follow_up_process"]
        }
        Returns: Json
      }
      follow_up_progress: { Args: { p_enrolment: string }; Returns: undefined }
      follow_up_record_consent: {
        Args: { p_channel: string; p_enrolment: string; p_note: string }
        Returns: undefined
      }
      follow_up_reschedule: {
        Args: { p_days: number; p_ids: string[] }
        Returns: number
      }
      follow_up_save_configuration: {
        Args: {
          p_confirm?: boolean
          p_id?: string
          p_section: string
          p_values?: Json
        }
        Returns: undefined
      }
      follow_up_save_process: {
        Args: {
          p_inbox: string
          p_kind: string
          p_process: Database["public"]["Enums"]["follow_up_process"]
        }
        Returns: undefined
      }
      follow_up_save_stage: {
        Args: {
          p_language?: string
          p_name: string
          p_parameters: Json
          p_product: Database["public"]["Enums"]["follow_up_product"]
          p_stage: string
        }
        Returns: undefined
      }
      follow_up_schedule: { Args: { p_lead: string }; Returns: Json }
      follow_up_set_process: {
        Args: {
          p_lead: string
          p_process: Database["public"]["Enums"]["follow_up_process"]
        }
        Returns: undefined
      }
      follow_up_step_labels: { Args: { p_ids: string[] }; Returns: Json }
      follow_up_test_phone_allowed: {
        Args: { p_phone: string }
        Returns: boolean
      }
      follow_up_track_hub: {
        Args: {
          p_bucket?: string
          p_direction?: Database["public"]["Enums"]["follow_up_direction"]
          p_lead?: string
          p_page?: number
          p_process?: Database["public"]["Enums"]["follow_up_process"]
        }
        Returns: Json
      }
      follow_up_unblock: { Args: { p_task: string }; Returns: undefined }
      follow_up_window: { Args: { p_time: string }; Returns: string }
      followups_done_by: {
        Args: { p_user: string }
        Returns: {
          done_at: string
          lead_id: string
          scheduled_for: string
        }[]
      }
      growth_scheme_acknowledge: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      growth_scheme_begin: { Args: Record<PropertyKey, never>; Returns: Json }
      growth_scheme_report: { Args: { p_page?: number }; Returns: Json }
      growth_scheme_session_key: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      growth_scheme_shift_key: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      growth_scheme_shift_window: {
        Args: { p_now: string; p_started_at: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      inbound_analytics: { Args: Record<PropertyKey, never>; Returns: Json }
      inbound_human_action: {
        Args: { p_action: string; p_item: string }
        Returns: undefined
      }
      inbound_live_caller: {
        Args: {
          p_member: string
          p_process: Database["public"]["Enums"]["follow_up_process"]
        }
        Returns: boolean
      }
      inbound_route: {
        Args: { p_item: string; p_reason?: string }
        Returns: string
      }
      inbound_set_process: {
        Args: {
          p_item: string
          p_process: Database["public"]["Enums"]["follow_up_process"]
        }
        Returns: undefined
      }
      interested_leads_list: {
        Args: Record<PropertyKey, never>
        Returns: {
          assigned_name: string
          company: string
          email: string
          follow_up_at: string
          follow_up_note: string
          full_name: string
          id: string
          last_call_outcome: string
          last_called_at: string
          phone: string
        }[]
      }
      is_approved: { Args: { _user_id: string }; Returns: boolean }
      is_email_approver: { Args: { _user_id: string }; Returns: boolean }
      is_manager: { Args: { _user_id: string }; Returns: boolean }
      is_real_email: { Args: { e: string }; Returns: boolean }
      lead_call_allowed: { Args: { p_lead: string }; Returns: boolean }
      lead_call_remaining: { Args: { p_lead: string }; Returns: boolean }
      lead_caller_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          assigned_to: string
          called: number
          to_call: number
          total: number
        }[]
      }
      lead_contact_open: { Args: { p_lead: string }; Returns: boolean }
      lead_email_follow_up_open: { Args: { p_lead: string }; Returns: boolean }
      lead_email_health: { Args: Record<PropertyKey, never>; Returns: Json }
      lead_filter_options: { Args: Record<PropertyKey, never>; Returns: Json }
      lead_follow_up_engaged: { Args: { p_lead: string }; Returns: boolean }
      lead_history_visible: {
        Args: { _at: string; _lead: string }
        Returns: boolean
      }
      lemlist_match_lead: { Args: { _email: string }; Returns: string }
      link_csv_rows: { Args: { p_rows: Json; p_source: string }; Returns: Json }
      mark_attendance_alerts_seen: {
        Args: { p_ids: string[] }
        Returns: undefined
      }
      mark_lead_replies_seen: { Args: { _lead_id: string }; Returns: undefined }
      marketing_analytics: { Args: Record<PropertyKey, never>; Returns: Json }
      marketing_analytics_all_time: {
        Args: { p_timezone?: string }
        Returns: Json
      }
      marketing_analytics_period: {
        Args: { p_end: string; p_start: string; p_timezone?: string }
        Returns: Json
      }
      member_follow_up_reminders: {
        Args: {
          p_bucket?: string
          p_channel?: string
          p_lead?: string
          p_member?: string
          p_page?: number
        }
        Returns: Json
      }
      member_followup_leads: {
        Args: {
          p_kind: string
          p_limit?: number
          p_tz?: string
          p_user: string
        }
        Returns: Json
      }
      member_performance: {
        Args: { p_tz?: string; p_user: string }
        Returns: Json
      }
      member_performance_inventory: {
        Args: { p_tz?: string; p_user: string }
        Returns: Json
      }
      member_process_selected: {
        Args: {
          p_direction: Database["public"]["Enums"]["follow_up_direction"]
          p_member: string
          p_process: Database["public"]["Enums"]["follow_up_process"]
        }
        Returns: boolean
      }
      member_prospect_replies: {
        Args: { _everyone?: boolean; _member: string }
        Returns: {
          at: string
          body: string
          channel: string
          classification: string
          company: string
          from_addr: string
          id: string
          lead_id: string
          lead_name: string
          subject: string
        }[]
      }
      norm_phone: { Args: { p: string }; Returns: string }
      parser_check_summary: { Args: Record<PropertyKey, never>; Returns: Json }
      parser_claim_batch: { Args: { p_lease: string }; Returns: Json }
      parser_complete_batch: {
        Args: { p_lease: string; p_results: Json }
        Returns: number
      }
      parser_fail_batch: {
        Args: { p_error: string; p_lease: string; p_pause?: boolean }
        Returns: undefined
      }
      parser_failed_leads: {
        Args: { p_page?: number; p_search?: string }
        Returns: Json
      }
      parser_lead_protected: {
        Args: { p_follow_up_at: string; p_outcome: string }
        Returns: boolean
      }
      performance_caller_page: {
        Args: { p_kind: string; p_page?: number; p_user: string }
        Returns: Json
      }
      performance_followup_page: {
        Args: { p_kind: string; p_page?: number; p_tz?: string; p_user: string }
        Returns: Json
      }
      performance_followup_summary: {
        Args: { p_tz?: string; p_user: string }
        Returns: Json
      }
      performance_interested_page: {
        Args: {
          p_days?: string[]
          p_end?: string
          p_page?: number
          p_start?: string
          p_tz?: string
          p_user: string
        }
        Returns: Json
      }
      pick_unassigned_leads: {
        Args: { p_count: number; p_source?: string }
        Returns: string[]
      }
      prospect_call_approval_queue: { Args: { p_page?: number }; Returns: Json }
      prospect_call_count: { Args: { p_lead: string }; Returns: number }
      prospect_conversation_closed: {
        Args: { p_outcome: string }
        Returns: boolean
      }
      prospect_followup_eligible: {
        Args: { p_attempts: number; p_contact_open: boolean; p_outcome: string }
        Returns: boolean
      }
      record_contact_opt_out: {
        Args: { p_channel: string; p_lead: string; p_reason: string }
        Returns: undefined
      }
      record_screened_email_reply: { Args: { p_reply: Json }; Returns: boolean }
      record_warm_flow_concern: {
        Args: {
          p_button_id: string
          p_label: string
          p_lead: string
          p_message_id: string
          p_note: string
          p_process: Database["public"]["Enums"]["follow_up_process"]
          p_source: string
          p_text: string
        }
        Returns: boolean
      }
      recycle_no_answer_leads: {
        Args: { p_include_recycled?: boolean }
        Returns: number
      }
      reserve_prospect_call: {
        Args: { p_actor: string; p_lead: string }
        Returns: string
      }
      restore_backup_batch: {
        Args: { p_rows: Json; p_table: string }
        Returns: Json
      }
      review_lemlist_leads: {
        Args: { p_ids: string[]; p_review: string }
        Returns: number
      }
      save_lead_contacts: {
        Args: {
          p_contacts: Json
          p_email: string
          p_lead: string
          p_name: string
          p_phone: string
        }
        Returns: undefined
      }
      saved_whatsapp_recipient: {
        Args: { p_lead: string; p_phone: string }
        Returns: string
      }
      search_leads: {
        Args: { p_filters?: Json; p_limit?: number; p_offset?: number }
        Returns: {
          assigned_to: string
          call_status: string
          company: string
          created_at: string
          email: string
          energy_email_count: number
          energy_email_sent_at: string
          energy_email_sent_by: string
          extra_emails: string[]
          follow_up_at: string
          follow_up_note: string
          full_name: string
          funding_email_count: number
          funding_email_sent_at: string
          funding_email_sent_by: string
          id: string
          job_title: string
          last_call_outcome: string
          last_called_at: string
          notes: string
          phone: string
          source: string
          status: string
          total_count: number
          unread_reply_at: string
          website: string
        }[]
      }
      set_admin_role: {
        Args: { p_make_admin: boolean; p_user: string }
        Returns: undefined
      }
      set_company_reaction: {
        Args: { p_day: string; p_emoji: string; p_user: string }
        Returns: undefined
      }
      set_member_process_track: {
        Args: {
          p_active: boolean
          p_direction: Database["public"]["Enums"]["follow_up_direction"]
          p_member: string
          p_process: Database["public"]["Enums"]["follow_up_process"]
        }
        Returns: undefined
      }
      set_member_role: {
        Args: {
          p_role: Database["public"]["Enums"]["app_role"]
          p_user: string
        }
        Returns: undefined
      }
      stop_enrolment: {
        Args: { lead_id: string; reason: string }
        Returns: undefined
      }
      support_action_history: { Args: { p_contact: string }; Returns: Json }
      support_actor_name: { Args: Record<PropertyKey, never>; Returns: string }
      support_add_contact: {
        Args: {
          p_email: string
          p_name: string
          p_number: string
          p_phone: string
          p_receive_everything?: boolean
          p_source: string
          p_source_ref: string
        }
        Returns: string
      }
      support_add_note: {
        Args: { p_body: string; p_contact: string }
        Returns: string
      }
      support_allowed: { Args: { p_super?: boolean }; Returns: boolean }
      support_assign_email: {
        Args: { p_contact: string; p_user?: string }
        Returns: undefined
      }
      support_contact_open: { Args: { p_contact: string }; Returns: boolean }
      support_delete_quick_reply: { Args: { p_id: string }; Returns: undefined }
      support_email_candidates: { Args: { p_search?: string }; Returns: Json }
      support_email_key: { Args: { p_email: string }; Returns: string }
      support_fail_send: {
        Args: {
          p_error: string
          p_message_id?: string
          p_reservation: string
          p_unknown?: boolean
        }
        Returns: undefined
      }
      support_finish_action: {
        Args: {
          p_error?: string
          p_provider_id?: string
          p_reservation: string
          p_state?: string
        }
        Returns: undefined
      }
      support_finish_send: {
        Args: {
          p_body: string
          p_kind?: string
          p_lead?: string
          p_message_id: string
          p_reservation: string
          p_sender_email?: string
          p_sender_name?: string
          p_subject?: string
          p_template?: string
          p_thread?: string
        }
        Returns: undefined
      }
      support_list_contacts: {
        Args: {
          p_search?: string
          p_service?: string
          p_source?: string
          p_status?: string
        }
        Returns: Json
      }
      support_phone_key: { Args: { p_phone: string }; Returns: string }
      support_remove_contact: {
        Args: { p_contact: string }
        Returns: undefined
      }
      support_require: { Args: { p_super?: boolean }; Returns: undefined }
      support_reserve_action: {
        Args: {
          p_actor: string
          p_body?: string
          p_channel: string
          p_consent_note?: string
          p_contact: string
          p_phone: string
        }
        Returns: string
      }
      support_reserve_send: {
        Args: { p_actor: string; p_channel: string; p_contact: string }
        Returns: string
      }
      support_send_context: { Args: { p_contact: string }; Returns: Json }
      support_set_service: {
        Args: { p_contact: string; p_enabled: boolean; p_service: string }
        Returns: undefined
      }
      support_set_status: {
        Args: { p_contact: string; p_status: string }
        Returns: undefined
      }
      support_set_whatsapp_number: {
        Args: { p_contact: string; p_number: string }
        Returns: undefined
      }
      support_status_counts: { Args: Record<PropertyKey, never>; Returns: Json }
      support_thread: { Args: { p_contact: string }; Returns: Json }
      support_upsert_quick_reply: {
        Args: {
          p_body: string
          p_channel: string
          p_id: string
          p_title: string
        }
        Returns: string
      }
      support_upsert_service: {
        Args: { p_active: boolean; p_id: string; p_name: string }
        Returns: string
      }
      support_whatsapp_chats: {
        Args: { p_number?: string; p_search?: string }
        Returns: Json
      }
      voiso_attribute_calls: { Args: { p_since: string }; Returns: number }
      weekly_achievements: {
        Args: { p_from: string; p_to: string; p_user: string }
        Returns: Json
      }
      whatsapp_process_delivery: {
        Args: { _delivery_id: string }
        Returns: undefined
      }
      whatsapp_reconcile: { Args: { _provider_id?: string }; Returns: number }
      work_close_session: {
        Args: { p_at: string; p_auto: boolean; p_session: string }
        Returns: undefined
      }
      work_set_status: { Args: { p_status: string }; Returns: string }
    }
    Enums: {
      app_role:
        | "admin"
        | "member"
        | "senior_consultant"
        | "hr_consultant"
        | "super_admin"
      follow_up_direction: "inbound" | "outbound"
      follow_up_process:
        | "account_opening"
        | "card_terminals"
        | "energy"
        | "funding"
      follow_up_product:
        | "funding"
        | "energy"
        | "bank_account"
        | "account_opening"
        | "card_terminals"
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
      app_role: [
        "admin",
        "member",
        "senior_consultant",
        "hr_consultant",
        "super_admin",
      ],
      follow_up_direction: ["inbound", "outbound"],
      follow_up_process: [
        "account_opening",
        "card_terminals",
        "energy",
        "funding",
      ],
      follow_up_product: [
        "funding",
        "energy",
        "bank_account",
        "account_opening",
        "card_terminals",
      ],
    },
  },
} as const
