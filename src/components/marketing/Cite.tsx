import Link from "next/link";
import { source } from "@/lib/sources";

export function Cite({ id }: { id: string }) {
  const s = source(id);
  return <Link className="cite" href={`/sources#${id}`} title={`${s.org}, ${s.year}`}>[source]<span className="vh">: {s.org}, {s.label}</span></Link>;
}
