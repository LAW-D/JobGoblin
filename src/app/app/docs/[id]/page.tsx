import { notFound } from "next/navigation";
import { Builder } from "@/components/app/docs/Builder";
import { isUuid } from "@/lib/format";

export const metadata = { title: "Resume and cover letter builder" };

export default async function DocPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  return <Builder key={id} id={id} />;
}
