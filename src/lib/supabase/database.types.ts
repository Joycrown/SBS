export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

/**
 * Generated from the live schema by scripts/gen-types.mjs. Do not edit by hand:
 * run `npm run db:types` after every migration.
 */
export type Database = {
  // supabase-js resolves the client default through this. Without it every row type
  // collapses to never — see the note on Client in typed.ts.
  __InternalSupabase: { PostgrestVersion: "14.15" };
  public: {
    Tables: {
      audit_log: {
        Row: {
          id: number;
          actor_profile_id: string | null;
          action: 'insert' | 'update' | 'delete';
          entity_table: string;
          entity_id: string;
          field_name: string | null;
          old_value: string | null;
          new_value: string | null;
          occurred_at: string;
        };
        Insert: {
          id?: number;
          actor_profile_id?: string | null;
          action: 'insert' | 'update' | 'delete';
          entity_table: string;
          entity_id: string;
          field_name?: string | null;
          old_value?: string | null;
          new_value?: string | null;
          occurred_at?: string;
        };
        Update: {
          id?: number;
          actor_profile_id?: string | null;
          action?: 'insert' | 'update' | 'delete';
          entity_table?: string;
          entity_id?: string;
          field_name?: string | null;
          old_value?: string | null;
          new_value?: string | null;
          occurred_at?: string;
        };
        Relationships: [];
      };
      categories: {
        Row: {
          id: string;
          code: 'adults' | 'youths' | 'teenagers' | 'children';
          name: string;
          display_order: number;
        };
        Insert: {
          id?: string;
          code: 'adults' | 'youths' | 'teenagers' | 'children';
          name: string;
          display_order: number;
        };
        Update: {
          id?: string;
          code?: 'adults' | 'youths' | 'teenagers' | 'children';
          name?: string;
          display_order?: number;
        };
        Relationships: [];
      };
      class_assignments: {
        Row: {
          id: string;
          class_id: string;
          profile_id: string;
          school_year_id: string;
          position: 'teacher' | 'secretary';
          created_at: string;
        };
        Insert: {
          id?: string;
          class_id: string;
          profile_id: string;
          school_year_id: string;
          position: 'teacher' | 'secretary';
          created_at?: string;
        };
        Update: {
          id?: string;
          class_id?: string;
          profile_id?: string;
          school_year_id?: string;
          position?: 'teacher' | 'secretary';
          created_at?: string;
        };
        Relationships: [];
      };
      class_sessions: {
        Row: {
          id: string;
          class_id: string;
          quarter_id: string;
          session_date: string;
          week_ordinal: number;
          offering_amount: number | null;
          locked_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          class_id: string;
          quarter_id: string;
          session_date: string;
          week_ordinal: number;
          offering_amount?: number | null;
          locked_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          class_id?: string;
          quarter_id?: string;
          session_date?: string;
          week_ordinal?: number;
          offering_amount?: number | null;
          locked_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      classes: {
        Row: {
          id: string;
          school_year_id: string;
          category_id: string;
          name: string;
          capacity: number;
          is_archived: boolean;
          created_at: string;
          carried_from_class_id: string | null;
        };
        Insert: {
          id?: string;
          school_year_id: string;
          category_id: string;
          name: string;
          capacity?: number;
          is_archived?: boolean;
          created_at?: string;
          carried_from_class_id?: string | null;
        };
        Update: {
          id?: string;
          school_year_id?: string;
          category_id?: string;
          name?: string;
          capacity?: number;
          is_archived?: boolean;
          created_at?: string;
          carried_from_class_id?: string | null;
        };
        Relationships: [];
      };
      enrollments: {
        Row: {
          id: string;
          student_id: string;
          class_id: string;
          school_year_id: string;
          started_on: string;
          ended_on: string | null;
          end_reason: 'year_ended' | 'moved_category' | 'moved_class' | 'left_school' | 'removed' | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          student_id: string;
          class_id: string;
          school_year_id: string;
          started_on?: string;
          ended_on?: string | null;
          end_reason?: 'year_ended' | 'moved_category' | 'moved_class' | 'left_school' | 'removed' | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          student_id?: string;
          class_id?: string;
          school_year_id?: string;
          started_on?: string;
          ended_on?: string | null;
          end_reason?: 'year_ended' | 'moved_category' | 'moved_class' | 'left_school' | 'removed' | null;
          created_at?: string;
        };
        Relationships: [];
      };
      invitations: {
        Row: {
          id: string;
          profile_id: string;
          token_hash: string;
          status: 'pending' | 'claimed' | 'expired' | 'revoked';
          expires_at: string;
          claimed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          profile_id: string;
          token_hash: string;
          status?: 'pending' | 'claimed' | 'expired' | 'revoked';
          expires_at: string;
          claimed_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          profile_id?: string;
          token_hash?: string;
          status?: 'pending' | 'claimed' | 'expired' | 'revoked';
          expires_at?: string;
          claimed_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      live_attendance_pulse: {
        Row: {
          session_date: string;
          changed_at: string;
        };
        Insert: {
          session_date: string;
          changed_at?: string;
        };
        Update: {
          session_date?: string;
          changed_at?: string;
        };
        Relationships: [];
      };
      marking_policy: {
        Row: {
          id: boolean;
          is_open: boolean;
          reason: string;
          set_at: string;
        };
        Insert: {
          id?: boolean;
          is_open?: boolean;
          reason: string;
          set_at?: string;
        };
        Update: {
          id?: boolean;
          is_open?: boolean;
          reason?: string;
          set_at?: string;
        };
        Relationships: [];
      };
      pass_requests: {
        Row: {
          id: string;
          prep_session_id: string;
          profile_id: string;
          status: 'requested' | 'granted' | 'consumed' | 'expired';
          consumed_allowance: boolean;
          granted_by: string | null;
          requested_at: string;
        };
        Insert: {
          id?: string;
          prep_session_id: string;
          profile_id: string;
          status?: 'requested' | 'granted' | 'consumed' | 'expired';
          consumed_allowance?: boolean;
          granted_by?: string | null;
          requested_at?: string;
        };
        Update: {
          id?: string;
          prep_session_id?: string;
          profile_id?: string;
          status?: 'requested' | 'granted' | 'consumed' | 'expired';
          consumed_allowance?: boolean;
          granted_by?: string | null;
          requested_at?: string;
        };
        Relationships: [];
      };
      pastoral_letters: {
        Row: {
          id: string;
          student_id: string;
          session_date: string;
          stage: number;
          sent_at: string;
        };
        Insert: {
          id?: string;
          student_id: string;
          session_date: string;
          stage: number;
          sent_at?: string;
        };
        Update: {
          id?: string;
          student_id?: string;
          session_date?: string;
          stage?: number;
          sent_at?: string;
        };
        Relationships: [];
      };
      prep_access_tokens: {
        Row: {
          id: string;
          prep_session_id: string;
          profile_id: string;
          token_hash: string;
          expires_at: string;
          consumed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          prep_session_id: string;
          profile_id: string;
          token_hash: string;
          expires_at: string;
          consumed_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          prep_session_id?: string;
          profile_id?: string;
          token_hash?: string;
          expires_at?: string;
          consumed_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      prep_attendance: {
        Row: {
          id: string;
          prep_session_id: string;
          profile_id: string;
          status: 'present' | 'late' | 'absent';
          minutes_present: number;
          free_thursday_used: boolean;
          source: 'manual' | 'self_checkin' | 'webhook' | 'auto_absent';
          marked_by: string | null;
          recorded_at: string;
        };
        Insert: {
          id?: string;
          prep_session_id: string;
          profile_id: string;
          status: 'present' | 'late' | 'absent';
          minutes_present?: number;
          free_thursday_used?: boolean;
          source: 'manual' | 'self_checkin' | 'webhook' | 'auto_absent';
          marked_by?: string | null;
          recorded_at?: string;
        };
        Update: {
          id?: string;
          prep_session_id?: string;
          profile_id?: string;
          status?: 'present' | 'late' | 'absent';
          minutes_present?: number;
          free_thursday_used?: boolean;
          source?: 'manual' | 'self_checkin' | 'webhook' | 'auto_absent';
          marked_by?: string | null;
          recorded_at?: string;
        };
        Relationships: [];
      };
      prep_presence_events: {
        Row: {
          id: number;
          prep_session_id: string;
          profile_id: string;
          kind: 'joined' | 'left';
          occurred_at: string;
          created_at: string;
        };
        Insert: {
          id?: number;
          prep_session_id: string;
          profile_id: string;
          kind: 'joined' | 'left';
          occurred_at: string;
          created_at?: string;
        };
        Update: {
          id?: number;
          prep_session_id?: string;
          profile_id?: string;
          kind?: 'joined' | 'left';
          occurred_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      prep_sessions: {
        Row: {
          id: string;
          school_year_id: string;
          quarter_id: string | null;
          session_date: string;
          mode: 'physical' | 'online' | 'combined';
          duration_minutes: number | null;
          livekit_room: string | null;
          created_at: string;
          started_at: string | null;
          started_by: string | null;
          ended_at: string | null;
        };
        Insert: {
          id?: string;
          school_year_id: string;
          quarter_id?: string | null;
          session_date: string;
          mode?: 'physical' | 'online' | 'combined';
          duration_minutes?: number | null;
          livekit_room?: string | null;
          created_at?: string;
          started_at?: string | null;
          started_by?: string | null;
          ended_at?: string | null;
        };
        Update: {
          id?: string;
          school_year_id?: string;
          quarter_id?: string | null;
          session_date?: string;
          mode?: 'physical' | 'online' | 'combined';
          duration_minutes?: number | null;
          livekit_room?: string | null;
          created_at?: string;
          started_at?: string | null;
          started_by?: string | null;
          ended_at?: string | null;
        };
        Relationships: [];
      };
      profile_roles: {
        Row: {
          profile_id: string;
          role: 'super_admin' | 'workforce' | 'admin';
          granted_at: string;
        };
        Insert: {
          profile_id: string;
          role: 'super_admin' | 'workforce' | 'admin';
          granted_at?: string;
        };
        Update: {
          profile_id?: string;
          role?: 'super_admin' | 'workforce' | 'admin';
          granted_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          auth_user_id: string | null;
          full_name: string;
          phone: string;
          email: string;
          gender: 'male' | 'female' | null;
          is_always_remote: boolean;
          is_active: boolean;
          created_at: string;
          surname: string | null;
        };
        Insert: {
          id?: string;
          auth_user_id?: string | null;
          full_name: string;
          phone: string;
          email: string;
          gender?: 'male' | 'female' | null;
          is_always_remote?: boolean;
          is_active?: boolean;
          created_at?: string;
          surname?: string | null;
        };
        Update: {
          id?: string;
          auth_user_id?: string | null;
          full_name?: string;
          phone?: string;
          email?: string;
          gender?: 'male' | 'female' | null;
          is_always_remote?: boolean;
          is_active?: boolean;
          created_at?: string;
          surname?: string | null;
        };
        Relationships: [];
      };
      quarters: {
        Row: {
          id: string;
          school_year_id: string;
          ordinal: number;
          label: string;
          starts_on: string;
          ends_on: string;
          lesson_count: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          school_year_id: string;
          ordinal: number;
          label: string;
          starts_on: string;
          ends_on: string;
          lesson_count: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          school_year_id?: string;
          ordinal?: number;
          label?: string;
          starts_on?: string;
          ends_on?: string;
          lesson_count?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      register_entries: {
        Row: {
          id: string;
          class_session_id: string;
          student_id: string;
          attendance: 'present' | 'late' | 'absent';
          participation_score: number;
          classwork_score: number;
          recorded_by: string | null;
          recorded_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          class_session_id: string;
          student_id: string;
          attendance: 'present' | 'late' | 'absent';
          participation_score?: number;
          classwork_score?: number;
          recorded_by?: string | null;
          recorded_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          class_session_id?: string;
          student_id?: string;
          attendance?: 'present' | 'late' | 'absent';
          participation_score?: number;
          classwork_score?: number;
          recorded_by?: string | null;
          recorded_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      school_years: {
        Row: {
          id: string;
          label: string;
          starts_on: string;
          ends_on: string;
          status: 'draft' | 'active' | 'closed';
          free_thursday_allowance: number;
          weekly_grant_allowance: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          label: string;
          starts_on: string;
          ends_on: string;
          status?: 'draft' | 'active' | 'closed';
          free_thursday_allowance?: number;
          weekly_grant_allowance?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          label?: string;
          starts_on?: string;
          ends_on?: string;
          status?: 'draft' | 'active' | 'closed';
          free_thursday_allowance?: number;
          weekly_grant_allowance?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      students: {
        Row: {
          id: string;
          student_code: string;
          full_name: string;
          gender: 'male' | 'female';
          dob_day: number | null;
          dob_month: number | null;
          dob_year: number | null;
          phone: string | null;
          email: string | null;
          address: string | null;
          occupation: string | null;
          guardian_name: string | null;
          guardian_phone: string | null;
          is_active: boolean;
          converted_from_visitor_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          student_code: string;
          full_name: string;
          gender: 'male' | 'female';
          dob_day?: number | null;
          dob_month?: number | null;
          dob_year?: number | null;
          phone?: string | null;
          email?: string | null;
          address?: string | null;
          occupation?: string | null;
          guardian_name?: string | null;
          guardian_phone?: string | null;
          is_active?: boolean;
          converted_from_visitor_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          student_code?: string;
          full_name?: string;
          gender?: 'male' | 'female';
          dob_day?: number | null;
          dob_month?: number | null;
          dob_year?: number | null;
          phone?: string | null;
          email?: string | null;
          address?: string | null;
          occupation?: string | null;
          guardian_name?: string | null;
          guardian_phone?: string | null;
          is_active?: boolean;
          converted_from_visitor_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      sunday_attendance: {
        Row: {
          id: string;
          school_year_id: string;
          quarter_id: string | null;
          profile_id: string;
          session_date: string;
          status: 'present' | 'late' | 'absent';
          marked_by: string | null;
          recorded_at: string;
        };
        Insert: {
          id?: string;
          school_year_id: string;
          quarter_id?: string | null;
          profile_id: string;
          session_date: string;
          status: 'present' | 'late' | 'absent';
          marked_by?: string | null;
          recorded_at?: string;
        };
        Update: {
          id?: string;
          school_year_id?: string;
          quarter_id?: string | null;
          profile_id?: string;
          session_date?: string;
          status?: 'present' | 'late' | 'absent';
          marked_by?: string | null;
          recorded_at?: string;
        };
        Relationships: [];
      };
      visitor_letters: {
        Row: {
          id: string;
          visitor_id: string;
          kind: 'welcome' | 'follow_up' | 'class_welcome';
          sent_at: string;
        };
        Insert: {
          id?: string;
          visitor_id: string;
          kind: 'welcome' | 'follow_up' | 'class_welcome';
          sent_at?: string;
        };
        Update: {
          id?: string;
          visitor_id?: string;
          kind?: 'welcome' | 'follow_up' | 'class_welcome';
          sent_at?: string;
        };
        Relationships: [];
      };
      workforce_letters: {
        Row: {
          id: string;
          profile_id: string;
          kind: 'thursday_absence' | 'sunday_absence' | 'last_free_thursday';
          session_date: string;
          moment: 'first' | 'repeated' | null;
          sent_at: string;
        };
        Insert: {
          id?: string;
          profile_id: string;
          kind: 'thursday_absence' | 'sunday_absence' | 'last_free_thursday';
          session_date: string;
          moment?: 'first' | 'repeated' | null;
          sent_at?: string;
        };
        Update: {
          id?: string;
          profile_id?: string;
          kind?: 'thursday_absence' | 'sunday_absence' | 'last_free_thursday';
          session_date?: string;
          moment?: 'first' | 'repeated' | null;
          sent_at?: string;
        };
        Relationships: [];
      };
      visitor_attendance: {
        Row: {
          id: string;
          visitor_id: string;
          class_session_id: string;
          attendance: 'present' | 'late' | 'absent';
          participation_score: number;
          classwork_score: number;
          recorded_by: string | null;
          recorded_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          visitor_id: string;
          class_session_id: string;
          attendance: 'present' | 'late' | 'absent';
          participation_score?: number;
          classwork_score?: number;
          recorded_by?: string | null;
          recorded_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          visitor_id?: string;
          class_session_id?: string;
          attendance?: 'present' | 'late' | 'absent';
          participation_score?: number;
          classwork_score?: number;
          recorded_by?: string | null;
          recorded_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      visitors: {
        Row: {
          id: string;
          full_name: string;
          phone: string | null;
          email: string | null;
          address: string | null;
          gender: 'male' | 'female' | null;
          heard_from: string | null;
          invited_by: string | null;
          converted_student_id: string | null;
          recorded_by: string | null;
          created_at: string;
          class_id: string;
          school_year_id: string;
          first_seen_on: string;
        };
        Insert: {
          id?: string;
          full_name: string;
          phone?: string | null;
          email?: string | null;
          address?: string | null;
          gender?: 'male' | 'female' | null;
          heard_from?: string | null;
          invited_by?: string | null;
          converted_student_id?: string | null;
          recorded_by?: string | null;
          created_at?: string;
          class_id: string;
          school_year_id: string;
          first_seen_on: string;
        };
        Update: {
          id?: string;
          full_name?: string;
          phone?: string | null;
          email?: string | null;
          address?: string | null;
          gender?: 'male' | 'female' | null;
          heard_from?: string | null;
          invited_by?: string | null;
          converted_student_id?: string | null;
          recorded_by?: string | null;
          created_at?: string;
          class_id?: string;
          school_year_id?: string;
          first_seen_on?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<never, never>;
    Functions: {
      church_now: { Args: never; Returns: string };
      current_profile_id: { Args: never; Returns: string };
      find_contact_matches: {
        Args: {
          p_phone: string | null;
          p_email: string | null;
          p_exclude_student: string | null;
          p_exclude_visitor: string | null;
        };
        Returns: Array<{
          kind: string;
          id: string;
          full_name: string;
          field: string;
          class_name: string | null;
        }>;
      };
      has_open_enrollment: { Args: { p_student_id: string }; Returns: boolean };
      enrolled_name_match: {
        Args: { p_full_name: string; p_exclude_student: string | null };
        Returns: Array<{ student_id: string; full_name: string; class_name: string }>;
      };
      is_super_admin: { Args: never; Returns: boolean };
      live_sunday_attendance: {
        Args: { p_session_date: string };
        Returns: Array<{
          class_id: string;
          class_name: string;
          category_name: string;
          category_order: number;
          enrolled: number;
          marked: number;
          attended: number;
          visitors: number;
        }>;
      };
      log_field_change: {
        Args: {
          p_table: string;
          p_entity_id: string;
          p_field: string;
          p_old: string;
          p_new: string;
        };
        Returns: undefined;
      };
      my_class_ids: { Args: never; Returns: string[] };
      /**
       * Profile, roles, assignment, active year and current quarter in one round trip. `Json`
       * rather than a row shape: it composes a jsonb object, and core.ts narrows it where read.
       */
      session_bootstrap: { Args: { on_date: string }; Returns: Json };
      session_is_open: { Args: { session_date: string }; Returns: boolean };
    };
    Enums: {
      app_role: 'super_admin' | 'workforce' | 'admin';
      attendance_status: 'present' | 'late' | 'absent';
      audit_action: 'insert' | 'update' | 'delete';
      category_code: 'adults' | 'youths' | 'teenagers' | 'children';
      class_position: 'teacher' | 'secretary';
      enrollment_end_reason: 'year_ended' | 'moved_category' | 'moved_class' | 'left_school' | 'removed';
      gender: 'male' | 'female';
      invitation_status: 'pending' | 'claimed' | 'expired' | 'revoked';
      pass_request_status: 'requested' | 'granted' | 'consumed' | 'expired';
      prep_attendance_source: 'manual' | 'self_checkin' | 'webhook' | 'auto_absent';
      prep_session_mode: 'physical' | 'online' | 'combined';
      presence_event_kind: 'joined' | 'left';
      school_year_status: 'draft' | 'active' | 'closed';
    };
    CompositeTypes: Record<never, never>;
  };
};
