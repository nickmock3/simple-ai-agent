import { readFile, readdir, realpath, stat } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { z } from "zod";
import { resolveWorkspaceFilePath } from "../workspace/workspaceFilePaths";
import { resolveWorkspaceRoot } from "../workspace/workspacePaths";

const MAX_READ_BYTES = 1024 * 1024;
const MAX_READ_LINES = 2000;
const MAX_SEARCH_RESULTS = 10;

const baseToolInputSchema = z.object({
  workspaceRoot: z.string().min(1),
});

export const readToolInputSchema = baseToolInputSchema.extend({
  path: z.string().min(1),
});

export const readToolOutputSchema = z.object({
  content: z.string(),
  path: z.string(),
  totalLines: z.number().int().nonnegative(),
  truncated: z.boolean(),
});

export const globToolInputSchema = baseToolInputSchema.extend({
  pattern: z.string().min(1),
});

export const globToolOutputSchema = z.object({
  limit: z.number().int().positive(),
  matches: z.array(z.string()),
  truncated: z.boolean(),
});

export const grepToolInputSchema = baseToolInputSchema.extend({
  query: z.string().min(1),
  options: z
    .object({
      glob: z.string().min(1).optional(),
      path: z.string().min(1).optional(),
    })
    .optional(),
});

const grepMatchSchema = z.object({
  line: z.string(),
  lineNumber: z.number().int().positive(),
  path: z.string(),
});

export const grepToolOutputSchema = z.object({
  limit: z.number().int().positive(),
  matches: z.array(grepMatchSchema),
  truncated: z.boolean(),
});

export const searchToolInputSchema = baseToolInputSchema.extend({
  query: z.string().min(1),
});

export const searchToolOutputSchema = z.object({
  limit: z.number().int().positive(),
  queryTerms: z.array(z.string()),
  results: z.array(
    z.object({
      lineNumber: z.number().int().positive(),
      path: z.string(),
      score: z.number(),
      snippet: z.string(),
    }),
  ),
  truncated: z.boolean(),
});

export type ReadToolInput = z.infer<typeof readToolInputSchema>;
export type ReadToolOutput = z.infer<typeof readToolOutputSchema>;
export type GlobToolInput = z.infer<typeof globToolInputSchema>;
export type GlobToolOutput = z.infer<typeof globToolOutputSchema>;
export type GrepToolInput = z.infer<typeof grepToolInputSchema>;
export type GrepToolOutput = z.infer<typeof grepToolOutputSchema>;
export type SearchToolInput = z.infer<typeof searchToolInputSchema>;
export type SearchToolOutput = z.infer<typeof searchToolOutputSchema>;

type RgResult = {
  exitCode: number;
  stdout: string;
  stderr: string;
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

function truncateLines(content: string): { content: string; totalLines: number; truncated: boolean } {
  const lines = content.split(/\r?\n/);
  const totalLines = lines.length;

  if (totalLines <= MAX_READ_LINES) {
    return { content, totalLines, truncated: false };
  }

  return {
    content: [...lines.slice(0, MAX_READ_LINES), `[truncated after ${MAX_READ_LINES} lines]`].join(
      "\n",
    ),
    totalLines,
    truncated: true,
  };
}

export async function readWorkspaceFile(input: ReadToolInput): Promise<ReadToolOutput> {
  const parsedInput = readToolInputSchema.parse(input);
  const resolved = await resolveWorkspaceFilePath(parsedInput.workspaceRoot, parsedInput.path, {
    requireExisting: true,
  });
  const fileStat = await stat(resolved.absolutePath);

  if (!fileStat.isFile()) {
    throw new Error("File is not readable as text");
  }

  if (fileStat.size > MAX_READ_BYTES) {
    throw new Error(`File is too large to read (max ${MAX_READ_BYTES} bytes)`);
  }

  const buffer = await readFile(resolved.absolutePath);
  if (buffer.includes(0x00)) {
    throw new Error("File appears to be binary");
  }

  return readToolOutputSchema.parse({
    path: resolved.workspaceRelativePath,
    ...truncateLines(buffer.toString("utf8")),
  });
}

export async function globWorkspace(input: GlobToolInput): Promise<GlobToolOutput> {
  const parsedInput = globToolInputSchema.parse(input);
  const workspaceRoot = await resolveWorkspaceRoot(parsedInput.workspaceRoot);
  const result = await runRg(["--files"], workspaceRoot);
  ensureRgSuccess(result);

  const filePaths = result.stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map(toWorkspacePath);
  const directoryPaths = await listWorkspaceDirectories(workspaceRoot);
  const safePaths = await filterSafeWorkspaceEntries(workspaceRoot, [...filePaths, ...directoryPaths]);
  const paths = Array.from(new Set(safePaths))
    .filter((entryPath) => matchesGlobPattern(entryPath, parsedInput.pattern))
    .sort((left, right) => left.localeCompare(right))
    .slice(0, MAX_SEARCH_RESULTS + 1);

  return globToolOutputSchema.parse({
    limit: MAX_SEARCH_RESULTS,
    matches: paths.slice(0, MAX_SEARCH_RESULTS),
    truncated: paths.length > MAX_SEARCH_RESULTS,
  });
}

function parseGrepLine(line: string): z.infer<typeof grepMatchSchema> | null {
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

export async function grepWorkspace(input: GrepToolInput): Promise<GrepToolOutput> {
  const parsedInput = grepToolInputSchema.parse(input);
  const workspaceRoot = await resolveWorkspaceRoot(parsedInput.workspaceRoot);
  const args = ["--line-number", "--color", "never", "--fixed-strings"];

  if (parsedInput.options?.glob) {
    args.push("--glob", parsedInput.options.glob);
  }

  if (parsedInput.options?.path) {
    const resolved = await resolveWorkspaceFilePath(workspaceRoot, parsedInput.options.path, {
      requireExisting: true,
    });
    args.push("--", parsedInput.query, resolved.workspaceRelativePath);
  } else {
    args.push("--", parsedInput.query);
  }

  const result = await runRg(args, workspaceRoot);
  ensureRgSuccess(result);
  const matches = result.stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map(parseGrepLine)
    .filter((match): match is z.infer<typeof grepMatchSchema> => match !== null)
    .slice(0, MAX_SEARCH_RESULTS + 1);

  return grepToolOutputSchema.parse({
    limit: MAX_SEARCH_RESULTS,
    matches: matches.slice(0, MAX_SEARCH_RESULTS),
    truncated: matches.length > MAX_SEARCH_RESULTS,
  });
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

function scoreMatch(match: z.infer<typeof grepMatchSchema>, terms: string[]): number {
  const haystack = `${match.path} ${match.line}`.toLowerCase();
  return terms.reduce((score, term) => score + (haystack.includes(term) ? 1 : 0), 0);
}

export async function searchWorkspace(input: SearchToolInput): Promise<SearchToolOutput> {
  const parsedInput = searchToolInputSchema.parse(input);
  const queryTerms = extractQueryTerms(parsedInput.query);
  const rankedMatches = new Map<string, z.infer<typeof grepMatchSchema> & { score: number }>();

  for (const term of queryTerms) {
    const grepResult = await grepWorkspace({
      query: term,
      workspaceRoot: parsedInput.workspaceRoot,
    });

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

  return searchToolOutputSchema.parse({
    limit: MAX_SEARCH_RESULTS,
    queryTerms,
    results: results.slice(0, MAX_SEARCH_RESULTS).map((result) => ({
      lineNumber: result.lineNumber,
      path: result.path,
      score: result.score,
      snippet: result.line,
    })),
    truncated: results.length > MAX_SEARCH_RESULTS,
  });
}
