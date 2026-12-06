#!/usr/bin/env node
// Fails when design values bypass the token file: hex colours in TS/TSX, Tailwind
// arbitrary values (text-[13px], bg-[#123456]) and Tailwind default palette classes.
// These one-off values are how a UI drifts away from its design system.
//
//   node scripts/check-design-tokens.mjs apps/web/src [--allow src/video/theme.ts]

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const args = process.argv.slice(2);
const root = args[0] ?? "src";
const allowed = new Set();
for (let i = 1; i < args.length; i += 1) if (args[i] === "--allow" && args[i + 1]) allowed.add(args[++i]);

const RULES = [
  { name: "hex colour outside tokens", pattern: /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![0-9a-fA-F])/g },
  { name: "Tailwind arbitrary value", pattern: /\b[a-z-]+-\[(?:#|[0-9.]+(?:px|rem|em|%|ms|s)\b)[^\]]*\]/g },
  {
    name: "Tailwind default palette",
    pattern: /\b(?:bg|text|border|ring|fill|stroke|from|to|via)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/g,
  },
];

function* sourceFiles(dir) {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry.startsWith(".")) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) yield* sourceFiles(path);
    else if (/\.(tsx?|jsx?)$/.test(entry) && !/\.test\./.test(entry)) yield path;
  }
}

// The encoding contract (KONSEP §3.1): market colours only through <Value>, <Swatch>, the Notch
// and the chart, so a price never borrows the market colour somewhere else, or the other way.
const MARKET = /\b(?:text|bg|border|fill|stroke)-market(?:-text|-tint)?\b/g;
const MARKET_OK = [/components\/ui\/Value\.tsx$/, /components\/ui\/Notch\.tsx$/, /features\/room\/chart\//];

const findings = [];
for (const file of sourceFiles(root)) {
  if (allowed.has(relative(process.cwd(), file)) || allowed.has(file)) continue;
  const lines = readFileSync(file, "utf8").split("\n");
  lines.forEach((line, index) => {
    if (!MARKET_OK.some((ok) => ok.test(file))) {
      for (const match of line.matchAll(MARKET)) findings.push(`${file}:${index + 1}  market colour outside Value/chart: ${match[0]}`);
    }
    for (const rule of RULES) {
      for (const match of line.matchAll(rule.pattern)) findings.push(`${file}:${index + 1}  ${rule.name}: ${match[0]}`);
    }
  });
}

if (findings.length) {
  console.error(findings.join("\n"));
  console.error(`\n${findings.length} design value(s) bypass tokens.css. Add a token and use its utility.`);
  process.exit(1);
}
console.log(`design tokens: clean (${root})`);
