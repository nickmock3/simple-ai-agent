import { spawn } from "node:child_process";

export type DirectoryPicker = {
  selectDirectory(): Promise<string>;
};

type CommandResult = {
  exitCode: number;
  stderr: string;
  stdout: string;
};

type CommandRunner = (command: string, args: string[]) => Promise<CommandResult>;

async function runCommand(command: string, args: string[]): Promise<CommandResult> {
  const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
  const chunks: string[] = [];
  const errorChunks: string[] = [];

  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => chunks.push(chunk));
  child.stderr.on("data", (chunk: string) => errorChunks.push(chunk));

  return await new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (exitCode) => {
      resolve({
        exitCode: exitCode ?? 1,
        stderr: errorChunks.join(""),
        stdout: chunks.join(""),
      });
    });
  });
}

export function createNativeMacOSDirectoryPicker(commandRunner: CommandRunner = runCommand): DirectoryPicker {
  return {
    async selectDirectory() {
      const script =
        'POSIX path of (choose folder with prompt "ワークスペースを選択してください")';
      const { exitCode, stdout, stderr } = await commandRunner("osascript", [
        "-e",
        script,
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
