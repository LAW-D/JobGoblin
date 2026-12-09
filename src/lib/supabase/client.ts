"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL, accountsEnabled } from "./env";

let client: SupabaseClient | null = null;

export function browserClient(): SupabaseClient | null {
  if (!accountsEnabled()) return null;
  return (client ||= createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY));
}
