import { readdir, realpath } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { resolveWorkspaceFilePath } from "./workspaceFilePaths";
import { resolveWorkspaceRoot } from "./workspacePaths";
import type {
  GlobToolInput,
  GlobToolOutput,
  GrepToolInput,
  GrepToolOutput,
  SearchToolInput,
  SearchToolOutput,
} from "../ai-tools/ripgrepTools";

const MAX_SEARCH_RESULTS = 10;

export type WorkspaceSearchContext = {
  readonly workspaceRoot: string;
};

export type WorkspaceSearchStore = {
  createContext(workspaceRoot: string): Promise<WorkspaceSearchContext>;
  glob(
    context: WorkspaceSearchContext,
    input: Omit<GlobToolInput, "workspaceRoot">,
  ): Promise<GlobToolOutput>;
  grep(
    context: WorkspaceSearchContext,
    input: Omit<GrepToolInput, "workspaceRoot">,
  ): Promise<GrepToolOutput>;
  search(
    context: WorkspaceSearchContext,
    input: Omit<SearchToolInput, "workspaceRoot">,
  ): Promise<SearchToolOutput>;
};

type RgResult = {
  exitCode: number;
  stdout: string;
  stderr: string;
};

type GrepMatch = {
  line: string;
  lineNumber: number;
  path: string;
};

function runRg(args: string[], cwd: string): Promise<RgResult> {
  return new Promise((resolve, reject) => {
    const child = spawn("rg", args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];

    child.stdout.on("data", (chunk: Buffer) => stdoutChunks.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderrChunks.push(chunk));
    child.on("error", reject);
    child.on("close", (exitCode) => {
      resolve({
        exitCode: exitCode ?? 1,
        stderr: Buffer.concat(stderrChunks).toString("utf8"),
        stdout: Buffer.concat(stdoutChunks).toString("utf8"),
      });
    });
  });
}

function ensureRgSuccess(result: RgResult): void {
  if (result.exitCode !== 0 && result.exitCode !== 1) {
    throw new Error(result.stderr.trim() || "ripgrep failed");
  }
}

function toWorkspacePath(filePath: string): string {
  return filePath.split(path.sep).join("/");
}

function isWithinWorkspace(workspaceRoot: string, candidatePath: string): boolean {
  const relativePath = path.relative(workspaceRoot, candidatePath);
  return relativePath === "" || (!relativePath.startsWith("..") && !path.isAbsolute(relativePath));
}

async function isSafeWorkspaceEntry(workspaceRoot: string, workspaceRelativePath: string): Promise<boolean> {
  try {
    const absolutePath = path.resolve(workspaceRoot, workspaceRelativePath);
    const realAbsolutePath = await realpath(absolutePath);
    return isWithinWorkspace(workspaceRoot, realAbsolutePath);
  } catch {
    return false;
  }
}

async function filterSafeWorkspaceEntries(
  workspaceRoot: string,
  workspaceRelativePaths: string[],
): Promise<string[]> {
  const safetyChecks = await Promise.all(
    workspaceRelativePaths.map(async (entryPath) => ({
      entryPath,
      isSafe: await isSafeWorkspaceEntry(workspaceRoot, entryPath),
    })),
  );

  return safetyChecks.filter((check) => check.isSafe).map((check) => check.entryPath);
}

async function listWorkspaceDirectories(workspaceRoot: string): Promise<string[]> {
  const directories: string[] = [];

  async function walk(relativeDirectoryPath: string): Promise<void> {
    const absoluteDirectoryPath = path.join(workspaceRoot, relativeDirectoryPath);
    const entries = await readdir(absoluteDirectoryPath, { withFileTypes: true });

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) {
        continue;
      }

      const relativePath = toWorkspacePath(path.join(relativeDirectoryPath, entry.name));
      if (!(await isSafeWorkspaceEntry(workspaceRoot, relativePath))) {
        continue;
      }

      directories.push(relativePath);
      await walk(relativePath);
    }
  }

  await walk("");
  return directories;
}

function escapeRegex(pattern: string): string {
  return pattern.replace(/[|\\{}()[\]^$+?.]/g, "\\$&");
}

function globPatternToRegex(pattern: string): RegExp {
  const normalizedPattern = toWorkspacePath(pattern);
  let source = "";

  for (let index = 0; index < normalizedPattern.length; index += 1) {
    const character = normalizedPattern[index];
    const nextCharacter = normalizedPattern[index + 1];

    if (character === "*" && nextCharacter === "*") {
      source += ".*";
      index += 1;
    } else if (character === "*") {
      source += "[^/]*";
    } else if (character === "?") {
      source += "[^/]";
    } else {
      source += escapeRegex(character);
    }
  }

  return new RegExp(`^${source}$`);
}

function matchesGlobPattern(workspaceRelativePath: string, pattern: string): boolean {
  const normalizedPath = toWorkspacePath(workspaceRelativePath);
  const regex = globPatternToRegex(pattern);

  if (regex.test(normalizedPath)) {
    return true;
  }

  if (!pattern.includes("/") && regex.test(path.posix.basename(normalizedPath))) {
    return true;
  }

  return false;
}

function parseGrepLine(line: string): GrepMatch | null {
  const match = /^(.*?):(\d+):(.*)$/.exec(line);
  if (!match) {
    return null;
  }

  return {
    line: match[3],
    lineNumber: Number.parseInt(match[2], 10),
    path: match[1],
  };
}

const stopWords = new Set([
  "about",
  "does",
  "file",
  "files",
  "from",
  "have",
  "into",
  "that",
  "the",
  "this",
  "what",
  "when",
  "where",
  "with",
]);

function extractQueryTerms(query: string): string[] {
  const terms = query
    .toLowerCase()
    .match(/[a-z0-9_./-]{3,}/g)
    ?.filter((term) => !stopWords.has(term));

  return Array.from(new Set(terms ?? [])).slice(0, 5);
}

function scoreMatch(match: GrepMatch, terms: string[]): number {
  const haystack = `${match.path} ${match.line}`.toLowerCase();
  return terms.reduce((score, term) => score + (haystack.includes(term) ? 1 : 0), 0);
}

async function createLocalWorkspaceSearchContext(
  workspaceRoot: string,
): Promise<WorkspaceSearchContext> {
  const resolvedWorkspaceRoot = await resolveWorkspaceRoot(workspaceRoot);
  return { workspaceRoot: resolvedWorkspaceRoot };
}

async function globWorkspaceEntries(
  context: WorkspaceSearchContext,
  input: Omit<GlobToolInput, "workspaceRoot">,
): Promise<GlobToolOutput> {
  const result = await runRg(["--files"], context.workspaceRoot);
  ensureRgSuccess(result);

  const filePaths = result.stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map(toWorkspacePath);
  const directoryPaths = await listWorkspaceDirectories(context.workspaceRoot);
  const safePaths = await filterSafeWorkspaceEntries(context.workspaceRoot, [...filePaths, ...directoryPaths]);
  const paths = Array.from(new Set(safePaths))
    .filter((entryPath) => matchesGlobPattern(entryPath, input.pattern))
    .sort((left, right) => left.localeCompare(right))
    .slice(0, MAX_SEARCH_RESULTS + 1);

  return {
    limit: MAX_SEARCH_RESULTS,
    matches: paths.slice(0, MAX_SEARCH_RESULTS),
    truncated: paths.length > MAX_SEARCH_RESULTS,
  };
}

async function grepWorkspaceEntries(
  context: WorkspaceSearchContext,
  input: Omit<GrepToolInput, "workspaceRoot">,
): Promise<GrepToolOutput> {
  const args = ["--line-number", "--color", "never", "--fixed-strings"];

  if (input.options?.glob) {
    args.push("--glob", input.options.glob);
  }

  if (input.options?.path) {
    const resolved = await resolveWorkspaceFilePath(context.workspaceRoot, input.options.path, {
      requireExisting: true,
    });
    args.push("--", input.query, resolved.workspaceRelativePath);
  } else {
    args.push("--", input.query);
  }

  const result = await runRg(args, context.workspaceRoot);
  ensureRgSuccess(result);
  const matches = result.stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map(parseGrepLine)
    .filter((match): match is GrepMatch => match !== null)
    .slice(0, MAX_SEARCH_RESULTS + 1);

  return {
    limit: MAX_SEARCH_RESULTS,
    matches: matches.slice(0, MAX_SEARCH_RESULTS),
    truncated: matches.length > MAX_SEARCH_RESULTS,
  };
}

async function searchWorkspaceEntries(
  context: WorkspaceSearchContext,
  input: Omit<SearchToolInput, "workspaceRoot">,
): Promise<SearchToolOutput> {
  const queryTerms = extractQueryTerms(input.query);
  const rankedMatches = new Map<string, GrepMatch & { score: number }>();

  for (const term of queryTerms) {
    const grepResult = await grepWorkspaceEntries(context, { query: term });

    for (const match of grepResult.matches) {
      const key = `${match.path}:${match.lineNumber}`;
      const score = scoreMatch(match, queryTerms);
      const existing = rankedMatches.get(key);
      if (!existing || score > existing.score) {
        rankedMatches.set(key, { ...match, score });
      }
    }
  }

  const results = Array.from(rankedMatches.values())
    .sort((left, right) => right.score - left.score || left.path.localeCompare(right.path))
    .slice(0, MAX_SEARCH_RESULTS + 1);

  return {
    limit: MAX_SEARCH_RESULTS,
    queryTerms,
    results: results.slice(0, MAX_SEARCH_RESULTS).map((result) => ({
      lineNumber: result.lineNumber,
      path: result.path,
      score: result.score,
      snippet: result.line,
    })),
    truncated: results.length > MAX_SEARCH_RESULTS,
  };
}

export const localWorkspaceSearchStore: WorkspaceSearchStore = {
  createContext: createLocalWorkspaceSearchContext,
  glob: globWorkspaceEntries,
  grep: grepWorkspaceEntries,
  search: searchWorkspaceEntries,
};
