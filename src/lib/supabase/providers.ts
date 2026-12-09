import "server-only";
import { SUPABASE_ANON_KEY, SUPABASE_URL, accountsEnabled } from "./env";

export const PROVIDERS = ["google", "azure"] as const;
export type Provider = (typeof PROVIDERS)[number];

export async function signInProviders(): Promise<Provider[]> {
  if (!accountsEnabled()) return [];
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_ANON_KEY }, next: { revalidate: 300 }, signal: AbortSignal.timeout(2500) });
    if (!res.ok) return [];
    const settings = (await res.json()) as { external?: Record<string, boolean> };
    return PROVIDERS.filter((p) => settings.external?.[p] === true);
  } catch {
    return [];
  }
}
