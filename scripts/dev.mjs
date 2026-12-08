import { spawn } from "node:child_process";

/**
 * Runs the shared package watcher, the WS server, and the Vite client together.
 * Cross-platform, dependency-free (npm workspaces do the linking).
 */
const isWindows = process.platform === "win32";
const npmCmd = isWindows ? "npm.cmd" : "npm";

const targets = [
  ["shared", "@algo-arena/shared"],
  ["server", "@algo-arena/server"],
  ["client", "@algo-arena/client"],
];

let shuttingDown = false;
const children = [];

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;

  for (const child of children) {
    if (child.exitCode !== null || !child.pid) continue;
    if (isWindows) {
      spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      child.kill("SIGTERM");
    }
  }

  setTimeout(() => process.exit(code), 300);
}

for (const [name, workspace] of targets) {
  const child = spawn(npmCmd, ["run", "dev", "-w", workspace], {
    stdio: "inherit",
    shell: isWindows,
  });
  children.push(child);

  child.on("exit", (code) => {
    if (shuttingDown) return;
    console.error(`[dev] ${name} exited with code ${code ?? "null"}`);
    shutdown(code ?? 1);
  });
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
