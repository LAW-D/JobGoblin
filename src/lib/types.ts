export type PlanId = "free" | "plus" | "pro";
export type Tier = "tin" | "iron" | "gold";
export type Stage = "high_school" | "college" | "graduated" | "other";
export type JobStatus = "saved" | "applied" | "interview" | "offer" | "closed";
export type DocKind = "resume" | "cover_letter";

interface Todo { id: string; text: string; done: boolean }

export interface Profile {
  user_id: string;
  stage: Stage | null;
  looking_for: string[];
  interests: string[];
  careers: string[];
  goals: string[];
  skills: string[];
  todos: Todo[];
  location: string;
  autopilot: boolean;
  onboarded_at: string | null;
  updated_at: string;
  avatar?: string | null;
}

export interface PlanRow { plan: PlanId; trial_plan: "plus" | "pro" | null; trial_ends_at: string | null }
export interface EffectivePlan { plan: PlanId; trial: boolean; endsAt?: string }

export interface Job {
  id: string;
  title: string;
  company: string;
  location: string;
  url: string;
  status: JobStatus;
  notes: string;
  posting: string;
  next_date: string | null;
  created_at: string;
  updated_at: string;
  logo_url?: string;
  company_site?: string;
}

export interface DocSummary { id: string; kind: DocKind; title: string; job_id: string | null; updated_at: string }

export interface Application {
  id: string;
  job_id: string;
  status: "preparing" | "ready" | "applied" | "failed";
  auto: boolean;
  resume_doc: string | null;
  letter_doc: string | null;
  answers: { question: string; answer: string }[];
  apply_email: string;
  created_at: string;
  updated_at: string;
}

export interface Listing {
  id: string;
  title: string;
  company: string;
  location: string;
  remote: boolean;
  type: string;
  salary: string;
  description: string;
  applyUrl: string;
  publisher: string;
  source: "jsearch" | "usajobs";
  posted: string;
  logo?: string;
  site?: string;
  fit?: number;
  why?: string[];
}

export interface Conversation { id: string; title: string; summary?: string; keywords?: string[] }
export interface ChatMessage { id?: number; role: "user" | "assistant"; content: string; created_at?: string; tier?: string | null; stopped?: boolean }

export interface OwnerSettings {
  owner: true;
  trialOn: boolean;
  trialDays: number;
  trialPlan: "plus" | "pro";
  trialSince: string | null;
  twoFactor?: boolean;
  accounts: number;
  setUp: number;
  onTrial: number;
  paying: number;
}
export interface AdminStatus {
  admin: "none" | "pending" | "approved" | "denied";
  trialOn?: boolean;
  trialDays?: number;
  trialPlan?: "plus" | "pro";
  request?: { status: string; turnOn: boolean; days: number; plan: string; at: string } | null;
}
export interface Pending {
  admins: { userId: string; email: string; status: string; at: string }[];
  requests: { id: string; email: string; turnOn: boolean; days: number; plan: string; at: string }[];
}

interface PlanOffer { link: string | null; price: string; gold5h: number }
export interface PublicConfig {
  plans: { plus: PlanOffer; pro: PlanOffer };
  manageLink: string | null;
  test: { plus: string; pro: string; portal: string };
}
