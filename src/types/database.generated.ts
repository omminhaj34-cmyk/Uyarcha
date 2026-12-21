export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      admin_activity_logs: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string;
          entity: string;
          entity_id: string;
          id: string;
          label: string | null;
          metadata: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string;
          entity: string;
          entity_id: string;
          id?: string;
          label?: string | null;
          metadata?: NonNullable<Json>;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          entity?: string;
          entity_id?: string;
          id?: string;
          label?: string | null;
          metadata?: NonNullable<Json>;
        };
        Relationships: [];
      };
      authors: {
        Row: {
          avatar_url: string | null;
          bio: string;
          created_at: string;
          id: string;
          name: string;
          role: string;
          slug: string;
          updated_at: string;
          website_url: string | null;
        };
        ComputedFields: never;
        Insert: {
          avatar_url?: string | null;
          bio?: string;
          created_at?: string;
          id?: string;
          name: string;
          role?: string;
          slug: string;
          updated_at?: string;
          website_url?: string | null;
        };
        Update: {
          avatar_url?: string | null;
          bio?: string;
          created_at?: string;
          id?: string;
          name?: string;
          role?: string;
          slug?: string;
          updated_at?: string;
          website_url?: string | null;
        };
        Relationships: [];
      };
      branches: {
        Row: {
          course_id: string;
          created_at: string;
          id: string;
          name: string;
          slug: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          course_id: string;
          created_at?: string;
          id?: string;
          name: string;
          slug: string;
          updated_at?: string;
        };
        Update: {
          course_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
          slug?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "branches_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "cms_notes_with_context";
            referencedColumns: ["course_id"];
          },
          {
            foreignKeyName: "branches_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "branches_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "study_catalog";
            referencedColumns: ["course_id"];
          },
        ];
      };
      certificates: {
        Row: {
          created_at: string | null;
          currency: string;
          description: string | null;
          id: string;
          image: string | null;
          is_public: boolean | null;
          issue_date: string | null;
          issuer: string | null;
          price: number | null;
          pricing_type: string;
          title: string;
          verify_url: string | null;
          views: number | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string | null;
          currency?: string;
          description?: string | null;
          id?: string;
          image?: string | null;
          is_public?: boolean | null;
          issue_date?: string | null;
          issuer?: string | null;
          price?: number | null;
          pricing_type?: string;
          title: string;
          verify_url?: string | null;
          views?: number | null;
        };
        Update: {
          created_at?: string | null;
          currency?: string;
          description?: string | null;
          id?: string;
          image?: string | null;
          is_public?: boolean | null;
          issue_date?: string | null;
          issuer?: string | null;
          price?: number | null;
          pricing_type?: string;
          title?: string;
          verify_url?: string | null;
          views?: number | null;
        };
        Relationships: [];
      };
      contact_messages: {
        Row: {
          created_at: string;
          delivery: string;
          email: string;
          id: string;
          message: string;
          name: string;
          status: string;
          subject: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          delivery?: string;
          email: string;
          id?: string;
          message: string;
          name: string;
          status?: string;
          subject: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          delivery?: string;
          email?: string;
          id?: string;
          message?: string;
          name?: string;
          status?: string;
          subject?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      courses: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          scheme_id: string;
          slug: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          scheme_id: string;
          slug: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          scheme_id?: string;
          slug?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "courses_scheme_id_fkey";
            columns: ["scheme_id"];
            isOneToOne: false;
            referencedRelation: "cms_notes_with_context";
            referencedColumns: ["scheme_id"];
          },
          {
            foreignKeyName: "courses_scheme_id_fkey";
            columns: ["scheme_id"];
            isOneToOne: false;
            referencedRelation: "schemes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "courses_scheme_id_fkey";
            columns: ["scheme_id"];
            isOneToOne: false;
            referencedRelation: "study_catalog";
            referencedColumns: ["scheme_id"];
          },
        ];
      };
      curriculum_subjects: {
        Row: {
          created_at: string;
          id: string;
          semester_id: string;
          subject_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          semester_id: string;
          subject_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          semester_id?: string;
          subject_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "curriculum_subjects_semester_id_fkey";
            columns: ["semester_id"];
            isOneToOne: false;
            referencedRelation: "cms_notes_with_context";
            referencedColumns: ["semester_id"];
          },
          {
            foreignKeyName: "curriculum_subjects_semester_id_fkey";
            columns: ["semester_id"];
            isOneToOne: false;
            referencedRelation: "semesters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "curriculum_subjects_semester_id_fkey";
            columns: ["semester_id"];
            isOneToOne: false;
            referencedRelation: "study_catalog";
            referencedColumns: ["semester_id"];
          },
          {
            foreignKeyName: "curriculum_subjects_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "study_catalog";
            referencedColumns: ["subject_id"];
          },
          {
            foreignKeyName: "curriculum_subjects_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
        ];
      };
      jobs: {
        Row: {
          application_deadline: string | null;
          source_url: string | null;
          last_verified_at: string | null;
          jobposting_details: Json;
          application_url: string | null;
          company_name: string;
          created_at: string;
          description: string;
          employment_type: string;
          id: string;
          image_url: string | null;
          location: string | null;
          logo_url: string | null;
          published_at: string | null;
          role: string;
          status: string;
          title: string;
          updated_at: string;
          work_arrangement: string;
        };
        ComputedFields: never;
        Insert: {
          application_deadline?: string | null;
          application_url?: string | null;
          company_name: string;
          created_at?: string;
          description: string;
          employment_type: string;
          id?: string;
          image_url?: string | null;
          location?: string | null;
          logo_url?: string | null;
          published_at?: string | null;
          role: string;
          status?: string;
          title: string;
          updated_at?: string;
          work_arrangement: string;
        };
        Update: {
          application_deadline?: string | null;
          application_url?: string | null;
          company_name?: string;
          created_at?: string;
          description?: string;
          employment_type?: string;
          id?: string;
          image_url?: string | null;
          location?: string | null;
          logo_url?: string | null;
          published_at?: string | null;
          role?: string;
          status?: string;
          title?: string;
          updated_at?: string;
          work_arrangement?: string;
        };
        Relationships: [];
      };
      job_automation_reviews: {
        Row: {
          job_id: string;
          source_provider: string;
          source_board: string;
          external_job_id: string;
          ai_classification: Json;
          review_status: string;
          verified_url: string | null;
          verified_at: string | null;
          application_deadline: string | null;
          verification_event_ms: number | null;
          link_state: string;
          posting_details: Json;
        };
        Insert: never;
        Update: never;
        Relationships: [{
          foreignKeyName: "job_automation_reviews_job_id_fkey";
          columns: ["job_id"];
          isOneToOne: true;
          referencedRelation: "jobs";
          referencedColumns: ["id"];
        }];
      };
      media_files: {
        Row: {
          bucket: string;
          created_at: string;
          id: string;
          mime_type: string;
          name: string;
          path: string;
          removal_pending: boolean;
          size: number;
          uploaded_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          bucket: string;
          created_at?: string;
          id?: string;
          mime_type: string;
          name: string;
          path: string;
          removal_pending?: boolean;
          size: number;
          uploaded_by?: string | null;
        };
        Update: {
          bucket?: string;
          created_at?: string;
          id?: string;
          mime_type?: string;
          name?: string;
          path?: string;
          removal_pending?: boolean;
          size?: number;
          uploaded_by?: string | null;
        };
        Relationships: [];
      };
      modules: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          number: number;
          subject_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          number: number;
          subject_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          number?: number;
          subject_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "modules_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "study_catalog";
            referencedColumns: ["subject_id"];
          },
          {
            foreignKeyName: "modules_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
        ];
      };
      note_categories: {
        Row: {
          created_at: string;
          id: string;
          kind: string;
          name: string;
          slug: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          kind: string;
          name: string;
          slug: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          kind?: string;
          name?: string;
          slug?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      note_curricula: {
        Row: {
          curriculum_subject_id: string;
          note_id: string;
          subject_id: string;
        };
        ComputedFields: never;
        Insert: {
          curriculum_subject_id: string;
          note_id: string;
          subject_id: string;
        };
        Update: {
          curriculum_subject_id?: string;
          note_id?: string;
          subject_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "note_curricula_curriculum_subject_id_subject_id_fkey";
            columns: ["curriculum_subject_id", "subject_id"];
            isOneToOne: false;
            referencedRelation: "curriculum_subjects";
            referencedColumns: ["id", "subject_id"];
          },
          {
            foreignKeyName: "note_curricula_note_id_subject_id_fkey";
            columns: ["note_id", "subject_id"];
            isOneToOne: false;
            referencedRelation: "cms_notes_with_context";
            referencedColumns: ["id", "subject_id"];
          },
          {
            foreignKeyName: "note_curricula_note_id_subject_id_fkey";
            columns: ["note_id", "subject_id"];
            isOneToOne: false;
            referencedRelation: "notes";
            referencedColumns: ["id", "subject_id"];
          },
          {
            foreignKeyName: "note_curricula_note_id_subject_id_fkey";
            columns: ["note_id", "subject_id"];
            isOneToOne: false;
            referencedRelation: "public_notes";
            referencedColumns: ["id", "subject_id"];
          },
        ];
      };
      note_events: {
        Row: {
          created_at: string;
          event: string;
          id: string;
          note_id: string | null;
          source_hash: string;
          target_id: string;
          window_start: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          event: string;
          id?: string;
          note_id?: string | null;
          source_hash: string;
          target_id: string;
          window_start: string;
        };
        Update: {
          created_at?: string;
          event?: string;
          id?: string;
          note_id?: string | null;
          source_hash?: string;
          target_id?: string;
          window_start?: string;
        };
        Relationships: [
          {
            foreignKeyName: "note_events_note_id_fkey";
            columns: ["note_id"];
            isOneToOne: false;
            referencedRelation: "cms_notes_with_context";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "note_events_note_id_fkey";
            columns: ["note_id"];
            isOneToOne: false;
            referencedRelation: "notes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "note_events_note_id_fkey";
            columns: ["note_id"];
            isOneToOne: false;
            referencedRelation: "public_notes";
            referencedColumns: ["id"];
          },
        ];
      };
      notes: {
        Row: {
          academic_year: string | null;
          allow_download: boolean;
          allow_index: boolean;
          author: string | null;
          branch_id: string | null;
          canonical_url: string | null;
          category_id: string | null;
          content: string;
          course_id: string | null;
          created_at: string;
          created_by: string | null;
          description: string;
          distribution_rights: string | null;
          download_count: number;
          exam_session: string | null;
          external_url: string | null;
          file_id: string | null;
          file_path: string | null;
          file_size: number | null;
          id: string;
          is_featured: boolean;
          module_id: string | null;
          og_image: string | null;
          primary_curriculum_id: string | null;
          published_at: string | null;
          review_requested_at: string | null;
          scheme_id: string | null;
          search_document: unknown;
          semester_id: string | null;
          seo_description: string | null;
          seo_title: string | null;
          slug: string;
          source: string | null;
          status: string;
          subject_id: string | null;
          tags: string[];
          thumbnail_id: string | null;
          thumbnail_path: string | null;
          title: string;
          university_id: string | null;
          updated_at: string;
          view_count: number;
        };
        ComputedFields: never;
        Insert: {
          academic_year?: string | null;
          allow_download?: boolean;
          allow_index?: boolean;
          author?: string | null;
          branch_id?: string | null;
          canonical_url?: string | null;
          category_id?: string | null;
          content?: string;
          course_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          distribution_rights?: string | null;
          download_count?: number;
          exam_session?: string | null;
          external_url?: string | null;
          file_id?: string | null;
          file_path?: string | null;
          file_size?: number | null;
          id?: string;
          is_featured?: boolean;
          module_id?: string | null;
          og_image?: string | null;
          primary_curriculum_id?: string | null;
          published_at?: string | null;
          review_requested_at?: string | null;
          scheme_id?: string | null;
          search_document?: unknown;
          semester_id?: string | null;
          seo_description?: string | null;
          seo_title?: string | null;
          slug: string;
          source?: string | null;
          status?: string;
          subject_id?: string | null;
          tags?: string[];
          thumbnail_id?: string | null;
          thumbnail_path?: string | null;
          title: string;
          university_id?: string | null;
          updated_at?: string;
          view_count?: number;
        };
        Update: {
          academic_year?: string | null;
          allow_download?: boolean;
          allow_index?: boolean;
          author?: string | null;
          branch_id?: string | null;
          canonical_url?: string | null;
          category_id?: string | null;
          content?: string;
          course_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          distribution_rights?: string | null;
          download_count?: number;
          exam_session?: string | null;
          external_url?: string | null;
          file_id?: string | null;
          file_path?: string | null;
          file_size?: number | null;
          id?: string;
          is_featured?: boolean;
          module_id?: string | null;
          og_image?: string | null;
          primary_curriculum_id?: string | null;
          published_at?: string | null;
          review_requested_at?: string | null;
          scheme_id?: string | null;
          search_document?: unknown;
          semester_id?: string | null;
          seo_description?: string | null;
          seo_title?: string | null;
          slug?: string;
          source?: string | null;
          status?: string;
          subject_id?: string | null;
          tags?: string[];
          thumbnail_id?: string | null;
          thumbnail_path?: string | null;
          title?: string;
          university_id?: string | null;
          updated_at?: string;
          view_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: "notes_branch_id_fkey";
            columns: ["branch_id"];
            isOneToOne: false;
            referencedRelation: "branches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notes_branch_id_fkey";
            columns: ["branch_id"];
            isOneToOne: false;
            referencedRelation: "cms_notes_with_context";
            referencedColumns: ["branch_id"];
          },
          {
            foreignKeyName: "notes_branch_id_fkey";
            columns: ["branch_id"];
            isOneToOne: false;
            referencedRelation: "study_catalog";
            referencedColumns: ["branch_id"];
          },
          {
            foreignKeyName: "notes_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "note_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notes_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "cms_notes_with_context";
            referencedColumns: ["course_id"];
          },
          {
            foreignKeyName: "notes_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notes_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "study_catalog";
            referencedColumns: ["course_id"];
          },
          {
            foreignKeyName: "notes_file_id_fkey";
            columns: ["file_id"];
            isOneToOne: false;
            referencedRelation: "media_files";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notes_module_id_subject_id_fkey";
            columns: ["module_id", "subject_id"];
            isOneToOne: false;
            referencedRelation: "modules";
            referencedColumns: ["id", "subject_id"];
          },
          {
            foreignKeyName: "notes_primary_curriculum_id_subject_id_fkey";
            columns: ["primary_curriculum_id", "subject_id"];
            isOneToOne: false;
            referencedRelation: "curriculum_subjects";
            referencedColumns: ["id", "subject_id"];
          },
          {
            foreignKeyName: "notes_scheme_id_fkey";
            columns: ["scheme_id"];
            isOneToOne: false;
            referencedRelation: "cms_notes_with_context";
            referencedColumns: ["scheme_id"];
          },
          {
            foreignKeyName: "notes_scheme_id_fkey";
            columns: ["scheme_id"];
            isOneToOne: false;
            referencedRelation: "schemes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notes_scheme_id_fkey";
            columns: ["scheme_id"];
            isOneToOne: false;
            referencedRelation: "study_catalog";
            referencedColumns: ["scheme_id"];
          },
          {
            foreignKeyName: "notes_semester_id_fkey";
            columns: ["semester_id"];
            isOneToOne: false;
            referencedRelation: "cms_notes_with_context";
            referencedColumns: ["semester_id"];
          },
          {
            foreignKeyName: "notes_semester_id_fkey";
            columns: ["semester_id"];
            isOneToOne: false;
            referencedRelation: "semesters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notes_semester_id_fkey";
            columns: ["semester_id"];
            isOneToOne: false;
            referencedRelation: "study_catalog";
            referencedColumns: ["semester_id"];
          },
          {
            foreignKeyName: "notes_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "study_catalog";
            referencedColumns: ["subject_id"];
          },
          {
            foreignKeyName: "notes_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notes_thumbnail_id_fkey";
            columns: ["thumbnail_id"];
            isOneToOne: false;
            referencedRelation: "media_files";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notes_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "cms_notes_with_context";
            referencedColumns: ["university_id"];
          },
          {
            foreignKeyName: "notes_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "study_catalog";
            referencedColumns: ["university_id"];
          },
          {
            foreignKeyName: "notes_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      posts: {
        Row: {
          author: string | null;
          author_id: string | null;
          category: string | null;
          content: string;
          created_at: string | null;
          deleted: boolean | null;
          excerpt: string | null;
          featured: boolean | null;
          id: string;
          image: string | null;
          publish_date: string | null;
          seo_description: string | null;
          seo_keywords: string | null;
          seo_title: string | null;
          slug: string;
          status: string | null;
          tags: string[] | null;
          title: string;
          updated_at: string | null;
          views: number | null;
        };
        ComputedFields: never;
        Insert: {
          author?: string | null;
          author_id?: string | null;
          category?: string | null;
          content: string;
          created_at?: string | null;
          deleted?: boolean | null;
          excerpt?: string | null;
          featured?: boolean | null;
          id?: string;
          image?: string | null;
          publish_date?: string | null;
          seo_description?: string | null;
          seo_keywords?: string | null;
          seo_title?: string | null;
          slug: string;
          status?: string | null;
          tags?: string[] | null;
          title: string;
          updated_at?: string | null;
          views?: number | null;
        };
        Update: {
          author?: string | null;
          author_id?: string | null;
          category?: string | null;
          content?: string;
          created_at?: string | null;
          deleted?: boolean | null;
          excerpt?: string | null;
          featured?: boolean | null;
          id?: string;
          image?: string | null;
          publish_date?: string | null;
          seo_description?: string | null;
          seo_keywords?: string | null;
          seo_title?: string | null;
          slug?: string;
          status?: string | null;
          tags?: string[] | null;
          title?: string;
          updated_at?: string | null;
          views?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "posts_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "authors";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          cms_role: string | null;
          created_at: string | null;
          id: string;
          role: string | null;
        };
        ComputedFields: never;
        Insert: {
          cms_role?: string | null;
          created_at?: string | null;
          id: string;
          role?: string | null;
        };
        Update: {
          cms_role?: string | null;
          created_at?: string | null;
          id?: string;
          role?: string | null;
        };
        Relationships: [];
      };
      schemes: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          slug: string;
          university_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          slug: string;
          university_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          slug?: string;
          university_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "schemes_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "cms_notes_with_context";
            referencedColumns: ["university_id"];
          },
          {
            foreignKeyName: "schemes_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "study_catalog";
            referencedColumns: ["university_id"];
          },
          {
            foreignKeyName: "schemes_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      semesters: {
        Row: {
          branch_id: string;
          created_at: string;
          id: string;
          number: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          branch_id: string;
          created_at?: string;
          id?: string;
          number: number;
          updated_at?: string;
        };
        Update: {
          branch_id?: string;
          created_at?: string;
          id?: string;
          number?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "semesters_branch_id_fkey";
            columns: ["branch_id"];
            isOneToOne: false;
            referencedRelation: "branches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "semesters_branch_id_fkey";
            columns: ["branch_id"];
            isOneToOne: false;
            referencedRelation: "cms_notes_with_context";
            referencedColumns: ["branch_id"];
          },
          {
            foreignKeyName: "semesters_branch_id_fkey";
            columns: ["branch_id"];
            isOneToOne: false;
            referencedRelation: "study_catalog";
            referencedColumns: ["branch_id"];
          },
        ];
      };
      site_settings: {
        Row: {
          ads_enabled: boolean;
          certificates_badge_label: string;
          certificates_visible: boolean;
          default_author: string;
          footer_tagline: string;
          id: number;
          jobs_label: string;
          notes_heading: string;
          notes_index_enabled: boolean;
          notes_intro: string;
          pdf_upload_limit_mb: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          ads_enabled?: boolean;
          certificates_badge_label?: string;
          certificates_visible?: boolean;
          default_author?: string;
          footer_tagline?: string;
          id?: number;
          jobs_label?: string;
          notes_heading?: string;
          notes_index_enabled?: boolean;
          notes_intro?: string;
          pdf_upload_limit_mb?: number;
          updated_at?: string;
        };
        Update: {
          ads_enabled?: boolean;
          certificates_badge_label?: string;
          certificates_visible?: boolean;
          default_author?: string;
          footer_tagline?: string;
          id?: number;
          jobs_label?: string;
          notes_heading?: string;
          notes_index_enabled?: boolean;
          notes_intro?: string;
          pdf_upload_limit_mb?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      subjects: {
        Row: {
          code: string;
          created_at: string;
          description: string;
          id: string;
          name: string;
          slug: string;
          university_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          description?: string;
          id?: string;
          name: string;
          slug: string;
          university_id: string;
          updated_at?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          description?: string;
          id?: string;
          name?: string;
          slug?: string;
          university_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "subjects_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "cms_notes_with_context";
            referencedColumns: ["university_id"];
          },
          {
            foreignKeyName: "subjects_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "study_catalog";
            referencedColumns: ["university_id"];
          },
          {
            foreignKeyName: "subjects_university_id_fkey";
            columns: ["university_id"];
            isOneToOne: false;
            referencedRelation: "universities";
            referencedColumns: ["id"];
          },
        ];
      };
      universities: {
        Row: {
          abbreviation: string;
          created_at: string;
          id: string;
          name: string;
          slug: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          abbreviation: string;
          created_at?: string;
          id?: string;
          name: string;
          slug: string;
          updated_at?: string;
        };
        Update: {
          abbreviation?: string;
          created_at?: string;
          id?: string;
          name?: string;
          slug?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      cms_notes_with_context: {
        Row: {
          academic_year: string | null;
          allow_index: boolean;
          author: string | null;
          branch_id: string | null;
          branch_name: string | null;
          canonical_url: string | null;
          category_id: string | null;
          category_name: string | null;
          content: string;
          course_id: string | null;
          created_at: string;
          created_by: string | null;
          description: string;
          distribution_rights: string | null;
          download_count: number;
          exam_session: string | null;
          external_url: string | null;
          file_id: string | null;
          file_path: string | null;
          file_size: number | null;
          id: string;
          is_featured: boolean;
          module_id: string | null;
          module_number: number | null;
          og_image: string | null;
          placements: string[] | null;
          primary_curriculum_id: string | null;
          published_at: string | null;
          review_requested_at: string | null;
          scheme_id: string | null;
          scheme_name: string | null;
          semester_id: string | null;
          semester_number: number | null;
          seo_description: string | null;
          seo_title: string | null;
          slug: string | null;
          source: string | null;
          status: string;
          subject_code: string | null;
          subject_id: string | null;
          tags: string[];
          title: string;
          university_id: string | null;
          university_name: string | null;
          updated_at: string;
          view_count: number;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "notes_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "note_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notes_file_id_fkey";
            columns: ["file_id"];
            isOneToOne: false;
            referencedRelation: "media_files";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notes_module_id_subject_id_fkey";
            columns: ["module_id", "subject_id"];
            isOneToOne: false;
            referencedRelation: "modules";
            referencedColumns: ["id", "subject_id"];
          },
          {
            foreignKeyName: "notes_primary_curriculum_id_subject_id_fkey";
            columns: ["primary_curriculum_id", "subject_id"];
            isOneToOne: false;
            referencedRelation: "curriculum_subjects";
            referencedColumns: ["id", "subject_id"];
          },
          {
            foreignKeyName: "notes_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "study_catalog";
            referencedColumns: ["subject_id"];
          },
          {
            foreignKeyName: "notes_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
        ];
      };
      public_notes: {
        Row: {
          academic_year: string | null;
          allow_download: boolean | null;
          allow_index: boolean;
          author: string | null;
          branch_name: string | null;
          branch_slug: string | null;
          canonical_url: string | null;
          category_id: string | null;
          category_kind: string | null;
          category_name: string | null;
          content: string;
          course_name: string | null;
          course_slug: string | null;
          description: string;
          download_count: number;
          exam_session: string | null;
          external_url: string | null;
          file_size: number | null;
          has_thumbnail: boolean | null;
          id: string;
          is_featured: boolean;
          module_name: string | null;
          module_number: number | null;
          og_image: string | null;
          primary_curriculum_id: string | null;
          published_at: string | null;
          scheme_name: string | null;
          scheme_slug: string | null;
          semester_number: number | null;
          seo_description: string | null;
          seo_title: string | null;
          slug: string | null;
          subject_code: string | null;
          subject_id: string | null;
          subject_name: string | null;
          subject_slug: string | null;
          tags: string[];
          title: string;
          university_name: string | null;
          university_slug: string | null;
          updated_at: string;
          view_count: number;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "notes_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "note_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notes_primary_curriculum_id_subject_id_fkey";
            columns: ["primary_curriculum_id", "subject_id"];
            isOneToOne: false;
            referencedRelation: "curriculum_subjects";
            referencedColumns: ["id", "subject_id"];
          },
          {
            foreignKeyName: "notes_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "study_catalog";
            referencedColumns: ["subject_id"];
          },
          {
            foreignKeyName: "notes_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
        ];
      };
      study_catalog: {
        Row: {
          abbreviation: string;
          branch_id: string | null;
          branch_name: string | null;
          branch_slug: string | null;
          course_id: string | null;
          course_name: string | null;
          course_slug: string | null;
          curriculum_id: string | null;
          module_count: number | null;
          scheme_id: string | null;
          scheme_name: string | null;
          scheme_slug: string | null;
          semester_id: string | null;
          semester_number: number | null;
          subject_code: string | null;
          subject_description: string | null;
          subject_id: string | null;
          subject_name: string | null;
          subject_slug: string | null;
          university_id: string;
          university_name: string;
          university_slug: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      study_index: {
        Row: {
          path: string | null;
          updated_at: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
    };
    Functions: {
      cms_academic_options: {
        Args: { p_table: string };
        Returns: {
          id: string;
          label: string;
        }[];
      };
      cms_add_note_subject: {
        Args: {
          p_code?: string;
          p_name?: string;
          p_semester?: string;
          p_subject?: string;
          p_university: string;
        };
        Returns: {
          code: string;
          curriculum_id: string;
          id: string;
          label: string;
        }[];
      };
      cms_analytics: { Args: Record<PropertyKey, never>; Returns: Json };
      cms_can_edit: { Args: Record<PropertyKey, never>; Returns: boolean };
      cms_job_review_action: {
        Args: { p_id: string; p_action: string; p_expected_at: string | null; p_posting?: Json };
        Returns: boolean;
      };
      cms_claim_media: {
        Args: { p_actor: string; p_id: string };
        Returns: {
          bucket: string;
          created_at: string;
          id: string;
          mime_type: string;
          name: string;
          path: string;
          removal_pending: boolean;
          size: number;
          uploaded_by: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "media_files";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      cms_curriculum_options: {
        Args: { p_level: string; p_parent?: string };
        Returns: {
          code: string;
          curriculum_id: string;
          id: string;
          label: string;
        }[];
      };
      cms_dashboard: { Args: Record<PropertyKey, never>; Returns: Json };
      cms_finish_media_removal: { Args: { p_actor: string; p_id: string }; Returns: undefined };
      cms_media_usage: { Args: Record<PropertyKey, never>; Returns: Json };
      cms_note_action: { Args: { p_action: string; p_ids: string[] }; Returns: string[] };
      cms_note_text: { Args: { p_html: string }; Returns: string };
      cms_role: { Args: Record<PropertyKey, never>; Returns: string };
      cms_save_note: {
        Args: { p_curricula?: string[]; p_expected?: string; p_note: Json };
        Returns: string;
      };
      cms_set_role: { Args: { p_id: string; p_role: string }; Returns: undefined };
      cms_slug_from_title: { Args: { p_fallback: string; p_title: string }; Returns: string };
      cms_storage_read: { Args: { p_bucket: string; p_path: string }; Returns: boolean };
      cms_users: {
        Args: { p_offset: number; p_search: string };
        Returns: {
          cms_role: string;
          created_at: string;
          email: string;
          id: string;
        }[];
      };
      cms_validate_note_content: {
        Args: { p_content: string; p_description: string; p_link: string; p_title: string };
        Returns: undefined;
      };
      global_search: {
        Args: {
          p_limit?: number;
          p_offset?: number;
          p_query: string;
          p_suggestions?: boolean;
          p_type?: string;
        };
        Returns: Json;
      };
      increment_views: { Args: { post_id: string }; Returns: undefined };
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      normalize_drive_link: { Args: { p_url: string }; Returns: string };
      public_note_asset: {
        Args: { p_kind: string; p_slug: string };
        Returns: {
          allow_download: boolean;
          bucket: string;
          path: string;
        }[];
      };
      record_study_event: { Args: { p_event: string; p_target: string }; Returns: boolean };
      study_matches: {
        Args: { p_filters: Json };
        Returns: {
          abbreviation: string;
          branch_id: string | null;
          branch_name: string | null;
          branch_slug: string | null;
          course_id: string | null;
          course_name: string | null;
          course_slug: string | null;
          curriculum_id: string | null;
          module_count: number | null;
          scheme_id: string | null;
          scheme_name: string | null;
          scheme_slug: string | null;
          semester_id: string | null;
          semester_number: number | null;
          subject_code: string | null;
          subject_description: string | null;
          subject_id: string | null;
          subject_name: string | null;
          subject_slug: string | null;
          university_id: string;
          university_name: string;
          university_slug: string | null;
        }[];
        SetofOptions: {
          from: "*";
          to: "study_catalog";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      study_options: {
        Args: { p_filters: Json; p_level: string };
        Returns: {
          label: string;
          value: string;
        }[];
      };
      study_resource_page: {
        Args: {
          p_filters: Json;
          p_kind: string;
          p_limit?: number;
          p_module?: number;
          p_offset?: number;
          p_query: string;
        };
        Returns: {
          academic_year: string | null;
          allow_download: boolean | null;
          allow_index: boolean;
          author: string | null;
          branch_name: string | null;
          branch_slug: string | null;
          canonical_url: string | null;
          category_id: string | null;
          category_kind: string | null;
          category_name: string | null;
          content: string;
          course_name: string | null;
          course_slug: string | null;
          description: string;
          download_count: number;
          exam_session: string | null;
          external_url: string | null;
          file_size: number | null;
          has_thumbnail: boolean | null;
          id: string;
          is_featured: boolean;
          module_name: string | null;
          module_number: number | null;
          og_image: string | null;
          primary_curriculum_id: string | null;
          published_at: string | null;
          scheme_name: string | null;
          scheme_slug: string | null;
          semester_number: number | null;
          seo_description: string | null;
          seo_title: string | null;
          slug: string | null;
          subject_code: string | null;
          subject_id: string | null;
          subject_name: string | null;
          subject_slug: string | null;
          tags: string[];
          title: string;
          university_name: string | null;
          university_slug: string | null;
          updated_at: string;
          view_count: number;
        }[];
        SetofOptions: {
          from: "*";
          to: "public_notes";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      study_resources: {
        Args: { p_curriculum: string; p_kind: string; p_query: string };
        Returns: {
          academic_year: string | null;
          allow_download: boolean | null;
          allow_index: boolean;
          author: string | null;
          branch_name: string | null;
          branch_slug: string | null;
          canonical_url: string | null;
          category_id: string | null;
          category_kind: string | null;
          category_name: string | null;
          content: string;
          course_name: string | null;
          course_slug: string | null;
          description: string;
          download_count: number;
          exam_session: string | null;
          external_url: string | null;
          file_size: number | null;
          has_thumbnail: boolean | null;
          id: string;
          is_featured: boolean;
          module_name: string | null;
          module_number: number | null;
          og_image: string | null;
          primary_curriculum_id: string | null;
          published_at: string | null;
          scheme_name: string | null;
          scheme_slug: string | null;
          semester_number: number | null;
          seo_description: string | null;
          seo_title: string | null;
          slug: string | null;
          subject_code: string | null;
          subject_id: string | null;
          subject_name: string | null;
          subject_slug: string | null;
          tags: string[];
          title: string;
          university_name: string | null;
          university_slug: string | null;
          updated_at: string;
          view_count: number;
        }[];
        SetofOptions: {
          from: "*";
          to: "public_notes";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      study_subjects: {
        Args: {
          p_filters: Json;
          p_kind: string;
          p_limit: number;
          p_offset: number;
          p_query: string;
        };
        Returns: {
          branch_name: string;
          branch_slug: string;
          course_name: string;
          course_slug: string;
          curriculum_id: string;
          module_count: number;
          resource_count: number;
          scheme_name: string;
          scheme_slug: string;
          semester_number: number;
          subject_code: string;
          subject_description: string;
          subject_id: string;
          subject_name: string;
          subject_slug: string;
          university_name: string;
          university_slug: string;
        }[];
      };
      uyarcha_search_note_candidates: {
        Args: { p_pattern: string };
        Returns: {
          description: string;
          details: string[];
          document: string;
          id: string;
          listed_at: string;
          slug: string;
          title: string;
        }[];
      };
      uyarcha_search_text: { Args: { parts: string[] }; Returns: string };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
