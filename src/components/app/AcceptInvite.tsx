"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ScreenHead } from "./AppShell";
import { useApp } from "./AppContext";

const SAY: Record<string, string> = {
  pending: "Request sent. The owner has to approve you before you can do anything as an admin.",
  approved: "You're already an admin.",
  owner: "That's your own invite link. Send it to the person you want as an admin.",
  invalid: "That invite link was already used or has expired. Ask the owner for a new one.",
};

export function AcceptInvite({ token }: { token: string }) {
  const { sb, reloadOwner } = useApp();
  const [status, setStatus] = useState<string>(token ? "working" : "invalid");
  useEffect(() => {
    if (!token) return;
    sb.rpc("accept_admin_invite", { token }).then(async ({ data, error }) => {
      const st = error ? "error" : data?.status;
      setStatus(st || "error");
      if (st === "pending") { sb.functions.invoke("notify-owner", { method: "POST" }).catch(() => {}); await reloadOwner(); }
    });
  }, [token, sb, reloadOwner]);
  return (
    <div className="screen narrow"><ScreenHead title="Admin invite" />
      <div>
        <p className="pr-note" role="status">{status === "working" ? "Checking your invite…" : SAY[status] || "Couldn't use that invite link. Try again."}</p>
        <p><Link className="btn primary" href="/app/profile#owner">Go to your profile</Link></p>
      </div>
    </div>
  );
}
