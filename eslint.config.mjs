import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  { files: ["src/components/jobs/CompanyLogo.tsx", "src/components/app/workspace-ui/OwnerTools.tsx", "src/components/ui/TutorialGif.tsx", "src/components/marketing/Shot.tsx", "src/components/ui/Avatar.tsx", "src/components/app/AvatarDialog.tsx"], rules: { "@next/next/no-img-element": "off" } },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "supabase/functions/**", "tests/mock/**"]),
]);
