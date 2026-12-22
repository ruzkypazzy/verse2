import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = new URL("..", import.meta.url).pathname;

function walk(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (["node_modules", ".git", "dist", "data", ".venv"].includes(name)) continue;
    const path = join(dir, name);
    const st = statSync(path);
    if (st.isDirectory()) walk(path, acc);
    else acc.push(path);
  }
  return acc;
}

describe("repo hygiene", () => {
  it("has no OKX, x402, crypto payment, or baked secrets in current files", () => {
    const files = walk(ROOT).filter((f) => !f.endsWith(".png") && !f.endsWith(".jpg") && !f.endsWith(".wav") && !f.endsWith(".mp3") && !f.endsWith("hygiene.test.ts"));
    const banned = [
      /okx/i,
      /x402/i,
      /usdt0/i,
      /hackathon/i,
      /RECEIVING_WALLET/,
      /src\/config\/secrets/,
      /OBFUSCATED/,
    ];
    const hits: string[] = [];
    for (const file of files) {
      if (file.endsWith("package-lock.json")) continue;
      let text = "";
      try {
        text = readFileSync(file, "utf8");
      } catch {
        continue;
      }
      for (const re of banned) {
        if (re.test(text) || re.test(file)) hits.push(`${file} :: ${re}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("does not keep .bak files or committed outputs", () => {
    const files = walk(ROOT);
    expect(files.filter((f) => f.endsWith(".bak") || f.includes("/outputs/"))).toEqual([]);
  });
});
