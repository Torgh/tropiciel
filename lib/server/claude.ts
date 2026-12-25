import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { dataDir } from "./store";

const exe = (name: string) => (process.platform === "win32" ? `${name}.exe` : name);

/** The program in its usual folder under the home folder, else whatever PATH has. */
const inHome = (folder: string, name: string) => {
  const local = path.join(os.homedir(), folder, "bin", exe(name));
  return fs.existsSync(local) ? local : exe(name);
};

/** The MCP server needs Bun; the board itself runs on Node. */
const bunPath = () => (process.versions.bun ? process.execPath : inHome(".bun", "bun"));

/**
 * Runs Claude Code without a window, with this repo's MCP server only and just the given tools. Offers are other people's
 * text and nobody watches this run: never allow a tool that sends, fetches an address from an offer, or deletes.
 */
export function runClaude(prompt: string, tools: string[], timeoutMs: number): Promise<string> {
  const server = path.join(process.cwd(), "mcp", "server.ts");
  const home = dataDir();
  const config = JSON.stringify({ mcpServers: { tropiciel: { command: bunPath(), args: [server], env: { TROPICIEL_HOME: home } } } });
  const args = ["-p", "--strict-mcp-config", "--mcp-config", config, "--tools", "", "--allowedTools", tools.join(","), "--no-session-persistence"];
  return new Promise((resolve, reject) => {
    // Outside the repo, so that its developer instructions are not loaded.
    const child = spawn(inHome(".local", "claude"), args, { cwd: home, env: { ...process.env, ENABLE_TOOL_SEARCH: "false" }, windowsHide: true, timeout: timeoutMs });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => reject(new Error(`Claude: ${e.message}`)));
    child.on("close", (code) => (code === 0 ? resolve(out.trim()) : reject(new Error(`Claude: ${code == null ? "przekroczony czas" : (err || out).trim().slice(-200) || `kod ${code}`}`))));
    child.stdin.end(prompt);
  });
}
