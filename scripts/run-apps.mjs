import { spawn } from "node:child_process";

const command = process.argv[2];
if (!["dev", "start"].includes(command)) throw new Error("Expected dev or start.");

const children = ["backend", "frontend"].map(workspace => spawn(
  "npm", ["run", command, "-w", workspace], { stdio: "inherit", detached: process.platform !== "win32" },
));
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) {
    if (!child.pid || child.exitCode !== null) continue;
    try {
      if (process.platform === "win32") child.kill();
      else process.kill(-child.pid, "SIGTERM");
    } catch (error) {
      if (error.code !== "ESRCH") console.error(error.message);
    }
  }
}
for (const child of children) {
  child.on("error", error => { console.error(error.message); stop(1); });
  child.on("exit", code => stop(code ?? 1));
}
process.on("SIGINT", () => stop(130));
process.on("SIGTERM", () => stop(143));
