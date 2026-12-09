import { spawn } from "node:child_process";

const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-test",
  ANTHROPIC_API_KEY: "test",
  JOBGOBLIN_AI_BASE_URL: "http://localhost:54321",
  NEXT_PUBLIC_BRANDFETCH_CLIENT_ID: "",
};
const kids = [
  spawn(process.execPath, ["tests/mock/server.mjs"], { env, stdio: "inherit" }),
  spawn("npx", ["next", "dev", "-p", process.env.PORT || "3000"], { env, stdio: "inherit", shell: process.platform === "win32" }),
];
console.log(`\n  JobGoblin demo: open http://localhost:${process.env.PORT || 3000} and log in with any email and password.\n  Press Ctrl+C to stop.\n`);
const stop = () => { for (const k of kids) k.kill(); process.exit(0); };
process.on("SIGINT", stop); process.on("SIGTERM", stop);
for (const k of kids) k.on("exit", (code) => { if (code) { console.error("A part of the demo stopped. Is port 3000 or 54321 already in use?"); stop(); } });
