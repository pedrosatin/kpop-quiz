#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const THRESHOLD = 30;
const TOP = 20;
const TARGET = "src";
const SKIPPED = /\.(?:test\.[cm]?[jt]sx?|d\.ts|astro)$|^src\/tests?\//;
// max 0 makes Oxlint report every function, so its report doubles as the complexity table.
const MEASURE_ALL = {
  plugins: [],
  categories: { correctness: "off" },
  rules: { "eslint/complexity": ["error", { max: 0 }] },
};

export const crapScore = (complexity, coverage) => complexity ** 2 * (1 - coverage) ** 3 + complexity;

export const normalizePath = (filePath, root = process.cwd()) => {
  const posix = filePath.replaceAll("\\", "/");
  if (path.isAbsolute(filePath)) return path.relative(root, filePath).replaceAll("\\", "/");
  return path.posix.normalize(posix).replace(/^\.\//, "");
};

const emptyRecord = () => ({ lines: new Map(), declared: new Map(), calls: new Map(), fnCalls: [] });

const addEntry = (record, tag, value) => {
  const [first, ...rest] = value.split(",");
  if (tag === "DA") record.lines.set(Number(first), Number(rest[0]));
  if (tag === "FN") record.declared.set(rest.at(-1), Number(first));
  if (tag === "FNDA") record.calls.set(rest.join(","), Number(first));
};

export const parseLcov = (text, root = process.cwd()) => {
  const files = new Map();
  let record = emptyRecord();
  for (const line of text.split(/\r?\n/)) {
    const separator = line.indexOf(":");
    const tag = line.slice(0, separator);
    const value = line.slice(separator + 1);
    if (tag === "SF") {
      record = emptyRecord();
      files.set(normalizePath(value, root), record);
    } else {
      addEntry(record, tag, value);
    }
  }
  return files;
};

const toFnCall = (meta, hits) => {
  const decl = meta.decl ?? meta.loc;
  const loc = meta.loc ?? meta.decl;
  if (!decl?.start) return null;
  const end = loc?.end ?? decl.start;
  return {
    line: decl.start.line,
    column: decl.start.column ?? 0,
    endLine: end.line,
    endColumn: end.column ?? 0,
    hits,
  };
};

export const mergeCoverageJson = (files, jsonText, root = process.cwd()) => {
  const data = JSON.parse(jsonText);
  for (const [rawPath, entry] of Object.entries(data)) {
    const key = normalizePath(rawPath, root);
    const record = files.get(key) ?? emptyRecord();
    files.set(key, record);
    for (const [id, meta] of Object.entries(entry.fnMap ?? {})) {
      const call = toFnCall(meta, entry.f?.[id] ?? 0);
      if (call) record.fnCalls.push(call);
    }
  }
  return files;
};

const assignFnCalls = (siblings, record) => {
  const assigned = new Map();
  if (!record?.fnCalls?.length) return assigned;
  const pairs = [];
  siblings.forEach((fn, fnIdx) => {
    if (typeof fn.column !== "number") return;
    record.fnCalls.forEach((entry, entryIdx) => {
      if (entry.line !== fn.line) return;
      const endLinePenalty = Math.abs(entry.endLine - fn.endLine) * 10000;
      const colDist = Math.abs(entry.column - fn.column);
      const endColDist = typeof fn.endColumn === "number" ? Math.abs(entry.endColumn - fn.endColumn) : 0;
      pairs.push({ fnIdx, entryIdx, dist: endLinePenalty + colDist + endColDist });
    });
  });
  pairs.sort((a, b) => a.dist - b.dist || a.fnIdx - b.fnIdx || a.entryIdx - b.entryIdx);
  const usedFns = new Set();
  const usedEntries = new Set();
  for (const { fnIdx, entryIdx } of pairs) {
    if (usedFns.has(fnIdx) || usedEntries.has(entryIdx)) continue;
    usedFns.add(fnIdx);
    usedEntries.add(entryIdx);
    assigned.set(siblings[fnIdx], record.fnCalls[entryIdx].hits);
  }
  return assigned;
};

const callsAt = (record, fn, assigned) => {
  if (assigned?.has(fn)) return [assigned.get(fn)];
  if (record.fnCalls?.length > 0 && typeof fn.column === "number") {
    const sameLine = record.fnCalls.filter((entry) => entry.line === fn.line);
    if (sameLine.length > 0) {
      const closest = sameLine.reduce((best, item) =>
        Math.abs(item.column - fn.column) < Math.abs(best.column - fn.column) ? item : best,
      );
      return [closest.hits];
    }
  }
  return [...record.declared]
    .filter(([, declaredAt]) => declaredAt === fn.line)
    .map(([name]) => record.calls.get(name) ?? 0);
};

const isInside = (inner, outer) => inner !== outer && inner.start >= outer.start && inner.end <= outer.end;

/** Share of the function's own executable lines that ran; nested functions count only for themselves. */
export const coverageOf = (fn, siblings, record, assigned) => {
  if (!record) return 0;
  const calls = callsAt(record, fn, assigned);
  if (calls.length > 0 && calls.every((hits) => hits === 0)) return 0;
  const nested = siblings.filter((other) => isInside(other, fn));
  const own = [...record.lines].filter(
    ([line]) =>
      line >= fn.line &&
      line <= fn.endLine &&
      !nested.some((child) => line > child.line && line < child.endLine),
  );
  if (own.length === 0) return calls.length > 0 ? 1 : 0;
  return own.filter(([, hits]) => hits > 0).length / own.length;
};

const nameOf = (message, before) =>
  /`([^`]+)`/.exec(message)?.[1] ??
  /(?:const|let)\s+([\w$]+)\b[^=]*=\s*(?:async\s*)?$/.exec(before)?.[1] ??
  /([\w$]+)\s*[=:]\s*(?:async\s*)?$/.exec(before)?.[1] ??
  "(anonymous)";

/** Turns an Oxlint complexity diagnostic into a function span; `offset` and `length` are in bytes. */
export const toFunction = ({ message, filename, labels }, source, root = process.cwd()) => {
  const { offset, length, line } = labels[0].span;
  const body = source.subarray(offset, offset + length).toString("utf8");
  const bodyLines = body.split("\n");
  const lineStart = source.lastIndexOf("\n", offset) + 1;
  const before = source.subarray(lineStart, offset).toString("utf8");
  return {
    file: normalizePath(filename, root),
    name: nameOf(message, before),
    complexity: Number(/complexity of (\d+)/.exec(message)[1]),
    start: offset,
    end: offset + length,
    line,
    column: before.length,
    endLine: line + bodyLines.length - 1,
    endColumn: bodyLines.length === 1 ? before.length + body.length : bodyLines.at(-1).length,
  };
};

export const scoreFunctions = (functions, coverage, root = process.cwd()) => {
  const normalized = functions.map((fn) => ({ ...fn, file: normalizePath(fn.file, root) }));
  const byFile = Map.groupBy(normalized, (fn) => fn.file);
  const assignedByFile = new Map(
    [...byFile].map(([file, siblings]) => [file, assignFnCalls(siblings, coverage.get(file))]),
  );
  return normalized
    .map((fn) => {
      const covered = coverageOf(fn, byFile.get(fn.file), coverage.get(fn.file), assignedByFile.get(fn.file));
      return { ...fn, coverage: covered, crap: crapScore(fn.complexity, covered) };
    })
    .toSorted((a, b) => b.crap - a.crap || a.file.localeCompare(b.file) || a.start - b.start);
};

export const lineCoverage = (coverage) => {
  const hits = [...coverage]
    .filter(([file]) => !SKIPPED.test(file))
    .flatMap(([, record]) => [...record.lines.values()]);
  return hits.length === 0 ? 0 : hits.filter((count) => count > 0).length / hits.length;
};

const percent = (ratio) => `${(ratio * 100).toFixed(1)}%`;

const toRow = ({ file, line, name, complexity, coverage, crap }) =>
  `| ${crap > THRESHOLD ? "⚠️ " : ""}${crap.toFixed(1)} | ${complexity} | ${percent(coverage)} | \`${name}\` | ${file}:${line} |`;

export const renderReport = (scored, totalCoverage) => {
  const hotspots = scored.filter(({ crap }) => crap > THRESHOLD);
  return [
    "## CRAP score",
    "",
    `Functions: ${scored.length}. Line coverage: ${percent(totalCoverage)}. CRAP > ${THRESHOLD}: ${hotspots.length}.`,
    "",
    "| CRAP | Complexity | Coverage | Function | Location |",
    "| ---: | ---: | ---: | --- | --- |",
    ...scored.slice(0, TOP).map(toRow),
  ].join("\n");
};

const runOxlint = (root, config) => {
  const bin = path.join(root, "node_modules/.bin/oxlint");
  try {
    return execFileSync(bin, ["-c", config, "-f", "json", TARGET], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (error) {
    // Exit 1 means findings, which is expected with max 0.
    if (error.status !== 1) throw error;
    return error.stdout;
  }
};

const measureComplexity = (root) => {
  const dir = mkdtempSync(path.join(tmpdir(), "crap-"));
  try {
    const config = path.join(dir, "oxlintrc.json");
    writeFileSync(config, JSON.stringify(MEASURE_ALL));
    return JSON.parse(runOxlint(root, config)).diagnostics.filter(
      ({ code, filename }) => code === "eslint(complexity)" && !SKIPPED.test(filename),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const main = () => {
  const root = process.cwd();
  const lcovPath = path.join(root, "coverage/lcov.info");
  if (!existsSync(lcovPath)) {
    console.error("coverage/lcov.info not found. Run `npm run test:coverage` first.");
    process.exitCode = 1;
    return;
  }
  const coverage = parseLcov(readFileSync(lcovPath, "utf8"), root);
  const jsonPath = path.join(root, "coverage/coverage-final.json");
  if (existsSync(jsonPath)) mergeCoverageJson(coverage, readFileSync(jsonPath, "utf8"), root);
  const sources = new Map();
  const functions = measureComplexity(root).map((diagnostic) => {
    const { filename } = diagnostic;
    if (!sources.has(filename)) sources.set(filename, readFileSync(path.join(root, filename)));
    return toFunction(diagnostic, sources.get(filename), root);
  });
  console.log(renderReport(scoreFunctions(functions, coverage, root), lineCoverage(coverage)));
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
