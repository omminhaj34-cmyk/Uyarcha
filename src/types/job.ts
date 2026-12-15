import type { Json } from "./database.generated";

export type WorkArrangement = "Remote" | "Hybrid" | "On-site";
export type EmploymentType = "Full-time" | "Part-time" | "Internship" | "Contract";
export type JobStatus = "draft" | "published";

export interface Job {
  id: string;
  title: string;
  company_name: string;
  role: string;
  description: string;
  work_arrangement: WorkArrangement;
  employment_type: EmploymentType;
  location?: string | null;
  image_url?: string | null;
  application_url?: string | null;
  application_deadline?: string | null;
  source_url?: string | null;
  last_verified_at?: string | null;
  jobposting_details?: Json;
  status: JobStatus;
  published_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export type JobInput = Omit<Job, "id" | "created_at" | "updated_at"> & {
  id?: string;
};
