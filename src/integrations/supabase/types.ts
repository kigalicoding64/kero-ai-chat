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
      ai_models: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          is_default: boolean
          label: string
          model_id: string
          provider: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          label: string
          model_id: string
          provider?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          label?: string
          model_id?: string
          provider?: string
          updated_at?: string
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          created_at: string
          details: NonNullable<Json>
          id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      company_member_credentials: {
        Row: {
          member_id: string
          pin_hash: string
        }
        ComputedFields: never
        Insert: {
          member_id: string
          pin_hash: string
        }
        Update: {
          member_id?: string
          pin_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_member_credentials_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "company_members"
            referencedColumns: ["id"]
          },
        ]
      }
      company_member_roles: {
        Row: {
          member_id: string
          role: string
        }
        ComputedFields: never
        Insert: {
          member_id: string
          role: string
        }
        Update: {
          member_id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_member_roles_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "company_members"
            referencedColumns: ["id"]
          },
        ]
      }
      company_members: {
        Row: {
          company_id: string
          created_at: string
          display_name: string
          id: string
          is_active: boolean
          phone: string
          username: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          display_name: string
          id?: string
          is_active?: boolean
          phone: string
          username: string
        }
        Update: {
          company_id?: string
          created_at?: string
          display_name?: string
          id?: string
          is_active?: boolean
          phone?: string
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_members_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "company_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      company_whatsapp_replies: {
        Row: {
          company_id: string | null
          created_at: string
          delivery_status: string
          delivery_times: NonNullable<Json>
          error: string | null
          inbound_id: string
          phone: string
          provider_id: string | null
          reply: string
          state: string
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string
          delivery_status?: string
          delivery_times?: NonNullable<Json>
          error?: string | null
          inbound_id: string
          phone: string
          provider_id?: string | null
          reply: string
          state?: string
        }
        Update: {
          company_id?: string | null
          created_at?: string
          delivery_status?: string
          delivery_times?: NonNullable<Json>
          error?: string | null
          inbound_id?: string
          phone?: string
          provider_id?: string | null
          reply?: string
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_whatsapp_replies_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "company_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      company_whatsapp_sessions: {
        Row: {
          company_id: string | null
          expires_at: string
          failed_attempts: number
          locked_until: string | null
          member_id: string | null
          phone: string
          stage: string
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          expires_at?: string
          failed_attempts?: number
          locked_until?: string | null
          member_id?: string | null
          phone: string
          stage?: string
        }
        Update: {
          company_id?: string | null
          expires_at?: string
          failed_attempts?: number
          locked_until?: string | null
          member_id?: string | null
          phone?: string
          stage?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_whatsapp_sessions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "company_workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_whatsapp_sessions_company_id_member_id_fkey"
            columns: ["company_id", "member_id"]
            isOneToOne: false
            referencedRelation: "company_members"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      company_workspaces: {
        Row: {
          code: string
          created_at: string
          currency: string
          id: string
          is_active: boolean
          name: string
          timezone: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          currency?: string
          id?: string
          is_active?: boolean
          name: string
          timezone?: string
        }
        Update: {
          code?: string
          created_at?: string
          currency?: string
          id?: string
          is_active?: boolean
          name?: string
          timezone?: string
        }
        Relationships: []
      }
      conversations: {
        Row: {
          archived: boolean
          created_at: string
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          archived?: boolean
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          archived?: boolean
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      kero_developer_keys: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          key_hash: string
          key_prefix: string
          last_used_at: string | null
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          key_hash: string
          key_prefix: string
          last_used_at?: string | null
          name: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          key_hash?: string
          key_prefix?: string
          last_used_at?: string | null
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      kero_executive_actions: {
        Row: {
          actor_phone: string
          confirmation_id: string | null
          content: string
          created_at: string
          delivery_status: string
          delivery_times: NonNullable<Json>
          due_at: string | null
          error: string | null
          id: string
          inbound_id: string | null
          kind: string
          provider_id: string | null
          state: string
          target_phone: string | null
        }
        ComputedFields: never
        Insert: {
          actor_phone: string
          confirmation_id?: string | null
          content: string
          created_at?: string
          delivery_status?: string
          delivery_times?: NonNullable<Json>
          due_at?: string | null
          error?: string | null
          id?: string
          inbound_id?: string | null
          kind: string
          provider_id?: string | null
          state?: string
          target_phone?: string | null
        }
        Update: {
          actor_phone?: string
          confirmation_id?: string | null
          content?: string
          created_at?: string
          delivery_status?: string
          delivery_times?: NonNullable<Json>
          due_at?: string | null
          error?: string | null
          id?: string
          inbound_id?: string | null
          kind?: string
          provider_id?: string | null
          state?: string
          target_phone?: string | null
        }
        Relationships: []
      }
      kero_executives: {
        Row: {
          display_name: string
          enabled: boolean
          phone: string
        }
        ComputedFields: never
        Insert: {
          display_name: string
          enabled?: boolean
          phone: string
        }
        Update: {
          display_name?: string
          enabled?: boolean
          phone?: string
        }
        Relationships: []
      }
      kero_provider_settings: {
        Row: {
          active_provider: string
          gemini_key_encrypted: string | null
          gemini_model: string | null
          id: string
          nvidia_key_encrypted: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          active_provider?: string
          gemini_key_encrypted?: string | null
          gemini_model?: string | null
          id: string
          nvidia_key_encrypted?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active_provider?: string
          gemini_key_encrypted?: string | null
          gemini_model?: string | null
          id?: string
          nvidia_key_encrypted?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      kero_verifications: {
        Row: {
          app_name: string
          created_at: string
          developer_key_id: string
          expires_at: string
          id: string
          metadata: NonNullable<Json>
          phone: string | null
          status: string
          token: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          app_name: string
          created_at?: string
          developer_key_id: string
          expires_at: string
          id?: string
          metadata?: NonNullable<Json>
          phone?: string | null
          status?: string
          token: string
          verified_at?: string | null
        }
        Update: {
          app_name?: string
          created_at?: string
          developer_key_id?: string
          expires_at?: string
          id?: string
          metadata?: NonNullable<Json>
          phone?: string | null
          status?: string
          token?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "kero_verifications_developer_key_id_fkey"
            columns: ["developer_key_id"]
            isOneToOne: false
            referencedRelation: "kero_developer_keys"
            referencedColumns: ["id"]
          },
        ]
      }
      kero_voice_settings: {
        Row: {
          enabled: boolean
          id: number
          updated_at: string
          voice_id: string | null
          voice_name: string | null
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          id?: number
          updated_at?: string
          voice_id?: string | null
          voice_name?: string | null
        }
        Update: {
          enabled?: boolean
          id?: number
          updated_at?: string
          voice_id?: string | null
          voice_name?: string | null
        }
        Relationships: []
      }
      messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          is_error: boolean
          model: string | null
          role: string
          token_count: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content?: string
          conversation_id: string
          created_at?: string
          id?: string
          is_error?: boolean
          model?: string | null
          role: string
          token_count?: number | null
          user_id: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          is_error?: boolean
          model?: string | null
          role?: string
          token_count?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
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
      whatsapp_conversations: {
        Row: {
          contact_name: string | null
          contact_phone: string
          created_at: string
          id: string
          last_message_at: string
          number_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          contact_name?: string | null
          contact_phone: string
          created_at?: string
          id?: string
          last_message_at?: string
          number_id: string
          user_id: string
        }
        Update: {
          contact_name?: string | null
          contact_phone?: string
          created_at?: string
          id?: string
          last_message_at?: string
          number_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_conversations_number_id_fkey"
            columns: ["number_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_numbers"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          direction: string
          error: string | null
          id: string
          provider_timestamp: string | null
          status: string
          user_id: string
          wa_message_id: string | null
        }
        ComputedFields: never
        Insert: {
          content?: string
          conversation_id: string
          created_at?: string
          direction: string
          error?: string | null
          id?: string
          provider_timestamp?: string | null
          status?: string
          user_id: string
          wa_message_id?: string | null
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          direction?: string
          error?: string | null
          id?: string
          provider_timestamp?: string | null
          status?: string
          user_id?: string
          wa_message_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_numbers: {
        Row: {
          auto_reply: boolean
          code_expires_at: string | null
          created_at: string
          id: string
          label: string | null
          phone_e164: string
          updated_at: string
          user_id: string
          verification_code: string | null
          verified: boolean
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          auto_reply?: boolean
          code_expires_at?: string | null
          created_at?: string
          id?: string
          label?: string | null
          phone_e164: string
          updated_at?: string
          user_id: string
          verification_code?: string | null
          verified?: boolean
          verified_at?: string | null
        }
        Update: {
          auto_reply?: boolean
          code_expires_at?: string | null
          created_at?: string
          id?: string
          label?: string | null
          phone_e164?: string
          updated_at?: string
          user_id?: string
          verification_code?: string | null
          verified?: boolean
          verified_at?: string | null
        }
        Relationships: []
      }
      whatsapp_webhook_events: {
        Row: {
          delivery_id: string
          event: string
          id: string
          next_attempt_at: string
          payload: NonNullable<Json>
          processed_at: string | null
          processing_error: string | null
          received_at: string
        }
        ComputedFields: never
        Insert: {
          delivery_id: string
          event: string
          id?: string
          next_attempt_at?: string
          payload: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
        }
        Update: {
          delivery_id?: string
          event?: string
          id?: string
          next_attempt_at?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      change_company_member_access: {
        Args: { _is_active: boolean; _member_id: string; _pin?: string }
        Returns: undefined
      }
      company_whatsapp_step: {
        Args: { _inbound_id: string; _phone: string; _text: string }
        Returns: Json
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      provision_company_member: {
        Args: {
          _company_id: string
          _display_name: string
          _phone: string
          _pin: string
          _role: string
          _username: string
        }
        Returns: string
      }
      record_company_delivery: {
        Args: {
          _error?: string
          _provider_id: string
          _status: string
          _timestamp?: string
        }
        Returns: undefined
      }
      record_executive_delivery: {
        Args: {
          _error?: string
          _provider_id: string
          _status: string
          _timestamp?: string
        }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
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
      app_role: ["admin", "moderator", "user"],
    },
  },
} as const
