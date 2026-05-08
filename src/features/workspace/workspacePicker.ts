export type DirectoryPicker = {
  selectDirectory(): Promise<string>;
};

type BunLike = {
  spawn(command: string[], options?: { stdout?: "pipe"; stderr?: "pipe" }): {
    exited: Promise<number>;
    stdout: ReadableStream<Uint8Array>;
    stderr: ReadableStream<Uint8Array>;
  };
};

function getBun(): BunLike | undefined {
  return (globalThis as typeof globalThis & { Bun?: BunLike }).Bun;
}

async function readStream(stream: ReadableStream<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  const chunks: string[] = [];
  const reader = stream.getReader();

  while (true) {
    const result = await reader.read();
    if (result.done) {
      break;
    }
    chunks.push(decoder.decode(result.value, { stream: true }));
  }

  chunks.push(decoder.decode());
  return chunks.join("");
}

export function createNativeMacOSDirectoryPicker(): DirectoryPicker {
  return {
    async selectDirectory() {
      const bun = getBun();
      if (!bun) {
        throw new Error("Native picker unavailable");
      }

      const script =
        'POSIX path of (choose folder with prompt "ワークスペースを選択してください")';
      const process = bun.spawn(["osascript", "-e", script], {
        stderr: "pipe",
        stdout: "pipe",
      });

      const [exitCode, stdout, stderr] = await Promise.all([
        process.exited,
        readStream(process.stdout),
        readStream(process.stderr),
      ]);

      if (exitCode !== 0) {
        throw new Error(stderr.trim() || "Native picker unavailable");
      }

      const selectedPath = stdout.trim();
      if (!selectedPath) {
        throw new Error("Native picker returned no workspace");
      }

      return selectedPath;
    },
  };
}
