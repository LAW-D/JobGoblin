"use client";
import { useEffect } from "react";
import { browserClient } from "@/lib/supabase/client";

const ROUTES: [RegExp, (m: RegExpExecArray) => string][] = [
  [/^#\/admin-invite\/([0-9a-f]{64})$/, (m) => `/app/invite/${m[1]}`],
  [/^#\/chat\/([0-9a-f-]{36})$/, (m) => `/app/chat/${m[1]}`],
  [/^#\/chat\/?$/, () => "/app/chat"],
  [/^#\/doc\/([0-9a-f-]{36})$/, (m) => `/app/docs/${m[1]}`],
  [/^#\/jobs\/?$/, () => "/app/matches"],
  [/^#\/owner\/?$/, () => "/app/profile#owner"],
  [/^#\/dashboard\/?$/, () => "/app/dashboard"],
];

export function LegacyLinks() {
  useEffect(() => {
    const hash = location.hash;
    if (!hash || hash.length < 3) return;
    for (const [re, to] of ROUTES) {
      const m = re.exec(hash);
      if (m) { location.replace(to(m)); return; }
    }
    if (/^#\/./.test(hash)) { location.replace("/app"); return; }
    const q = new URLSearchParams(hash.slice(1));
    const access_token = q.get("access_token"), refresh_token = q.get("refresh_token");
    if (q.get("error")) { location.replace(/otp|expired/i.test(q.get("error_code") || q.get("error_description") || "") ? "/login?mode=expired" : "/login?notice=provider"); return; }
    if (!access_token || !refresh_token) return;
    const sb = browserClient();
    if (!sb) return;
    history.replaceState(null, "", location.pathname + location.search);
    sb.auth.setSession({ access_token, refresh_token }).then(({ error }) => {
      location.replace(error ? "/login?mode=expired" : q.get("type") === "recovery" ? "/login?mode=newpw" : "/app");
    });
  }, []);
  return null;
}
