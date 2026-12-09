const SIZES = { dashboard: [1280, 880], resume: [1011, 800], chat: [1011, 800] } as const;
export type ShotName = keyof typeof SIZES;

export function Shot({ name, alt, sizes, className }: { name: ShotName; alt: string; sizes: string; className?: string }) {
  const [w, h] = SIZES[name];
  const src = (theme: "light" | "dark") => ({
    src: `/landing/${name}-${theme}-1x.webp`,
    srcSet: `/landing/${name}-${theme}-1x.webp ${w}w, /landing/${name}-${theme}-2x.webp ${w * 2}w`,
  });
  return (
    <figure className={`shot${className ? " " + className : ""}`}>
      <div className="shot-bar" aria-hidden="true"><i /><i /><i /></div>
      <img className="shot-light" {...src("light")} sizes={sizes} width={w} height={h} alt={alt} loading="lazy" decoding="async" />
      <img className="shot-dark" {...src("dark")} sizes={sizes} width={w} height={h} alt={alt} loading="lazy" decoding="async" />
    </figure>
  );
}
