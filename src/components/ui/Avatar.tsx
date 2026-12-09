import { Initials, initialsOf } from "./Initials";

export function Avatar({ src, name, email, className }: { src?: string | null; name?: string | null; email?: string | null; className: string }) {
  if (src) return <span className={`ini av-img ${className}`}><img src={src} alt="" draggable={false} /></span>;
  return <Initials text={initialsOf(name ?? "", email ?? "")} className={className} />;
}
