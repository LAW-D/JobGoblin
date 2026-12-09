import type { EffectivePlan, PlanId, PlanRow, PublicConfig } from "./types";

const PLAN_NAMES: Record<PlanId, string> = { free: "Free plan", plus: "Plus plan", pro: "Pro plan" };
export const LIMITS = {
  free: { cards: 25, messages: 20, gold5h: 3, imports: 5 },
  plus: { cards: 150, gold5h: 20, apps: 10 },
  pro: { cards: null, gold5h: 60, apps: 25 },
} as const;

export const PLAN_FEATURES: Record<PlanId, string[]> = {
  free: [`${LIMITS.free.cards} job cards a day`, `${LIMITS.free.messages} messages a day with Gobby`, "Track every match, from Saved to Offer", "Resume and cover letter builder"],
  plus: [`${LIMITS.plus.cards} job cards a day`, "Unlimited messages with Gobby", `Gobby gets ${LIMITS.plus.apps} applications a day ready`, "Cancel any time"],
  pro: ["Unlimited job cards", "Everything in Plus, with 3× more of Gobby's smartest answers", `${LIMITS.pro.apps} applications a day, plus Autopilot`, "Cancel any time"],
};

export function effectivePlan(row: Partial<PlanRow> | null | undefined, now = Date.now()): EffectivePlan {
  if (row && (row.plan === "plus" || row.plan === "pro")) return { plan: row.plan, trial: false };
  if (row && (row.trial_plan === "plus" || row.trial_plan === "pro") && row.trial_ends_at && Date.parse(row.trial_ends_at) > now)
    return { plan: row.trial_plan, trial: true, endsAt: row.trial_ends_at };
  return { plan: "free", trial: false };
}

function daysLeft(p: EffectivePlan, now = Date.now()): number {
  return p.trial && p.endsAt ? Math.max(1, Math.ceil((Date.parse(p.endsAt) - now) / 864e5)) : 0;
}

export function planLine(p: EffectivePlan): string {
  if (!p.trial) return PLAN_NAMES[p.plan];
  const d = daysLeft(p);
  return `${p.plan === "pro" ? "Pro" : "Plus"} trial, ${d} day${d === 1 ? "" : "s"} left`;
}

const TEST = {
  plus: "https://buy.stripe.com/test_eVq5kE9Kv8fGd3x0puaR200",
  pro: "https://buy.stripe.com/test_eVqeVe6yjcvWd3x3BGaR201",
  portal: "https://billing.stripe.com/p/login/test_eVq5kE9Kv8fGd3x0puaR200",
};
const httpsOrNull = (v: string | undefined) => (v && /^https:\/\//.test(v) ? v : null);

export function publicConfig(): PublicConfig {
  return {
    plans: {
      plus: { link: httpsOrNull(process.env.STRIPE_LINK_PLUS), price: process.env.PRICE_PLUS || "$4.99", gold5h: 20 },
      pro: { link: httpsOrNull(process.env.STRIPE_LINK_PRO), price: process.env.PRICE_PRO || "$9.99", gold5h: 60 },
    },
    manageLink: httpsOrNull(process.env.STRIPE_PORTAL_LINK),
    test: TEST,
  };
}
