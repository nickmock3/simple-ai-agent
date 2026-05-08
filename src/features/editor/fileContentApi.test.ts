import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createFileContentApiHandler } from "./fileContentApi";

function readRequest(workspaceRoot: string, filePath: string) {
  const url = new URL("http://localhost/api/files/content");
  url.searchParams.set("workspaceRoot", workspaceRoot);
  url.searchParams.set("path", filePath);
  return new Request(url);
}

function saveRequest(workspaceRoot: string, filePath: string, content: string) {
  return new Request("http://localhost/api/files/content", {
    body: JSON.stringify({ content, path: filePath, workspaceRoot }),
    headers: { "content-type": "application/json" },
    method: "PUT",
  });
}

describe("file content API", () => {
  it("reads and saves a workspace-relative text file", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-content-"));
    writeFileSync(path.join(root, "note.txt"), "before");

    try {
      const handler = createFileContentApiHandler();

      const readResponse = await handler(readRequest(root, "note.txt"));
      expect(readResponse.status).toBe(200);
      await expect(readResponse.json()).resolves.toMatchObject({
        content: "before",
        path: "note.txt",
      });

      const saveResponse = await handler(saveRequest(root, "note.txt", "after"));
      expect(saveResponse.status).toBe(200);
      expect(readFileSync(path.join(root, "note.txt"), "utf8")).toBe("after");
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  });

  it("rejects saves for hidden path segments", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-content-"));
    mkdirSync(path.join(root, ".private"), { recursive: true });
    writeFileSync(path.join(root, ".private/note.txt"), "before");

    try {
      const response = await createFileContentApiHandler()(
        saveRequest(root, ".private/note.txt", "after"),
      );
      const body = await response.json();

      expect(response.status).toBe(400);
      expect(body.message).toMatch(/hidden/i);
      expect(readFileSync(path.join(root, ".private/note.txt"), "utf8")).toBe("before");
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  });

  it("rejects binary-looking files with a clear error", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-content-"));
    writeFileSync(path.join(root, "binary.dat"), Buffer.from([0x61, 0x00, 0x62]));

    try {
      const response = await createFileContentApiHandler()(
        readRequest(root, "binary.dat"),
      );
      const body = await response.json();

      expect(response.status).toBe(400);
      expect(body.message).toMatch(/binary/i);
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  });

  it("rejects symlink escapes when reading", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "simple-ai-agent-content-"));
    const outsideFile = path.join(tmpdir(), "simple-ai-agent-outside.txt");
    writeFileSync(outsideFile, "outside");
    symlinkSync(outsideFile, path.join(root, "link.txt"));

    try {
      const response = await createFileContentApiHandler()(readRequest(root, "link.txt"));
      const body = await response.json();

      expect(response.status).toBe(400);
      expect(body.message).toMatch(/escape/i);
    } finally {
      rmSync(outsideFile, { force: true });
      rmSync(root, { force: true, recursive: true });
    }
  });
});
