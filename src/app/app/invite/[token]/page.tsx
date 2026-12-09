import { AcceptInvite } from "@/components/app/AcceptInvite";

export const metadata = { title: "Admin invite" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <AcceptInvite token={/^[0-9a-f]{64}$/.test(token) ? token : ""} />;
}
