import { describe, expect, it } from "vitest";
import { createNativeMacOSDirectoryPicker } from "./workspacePicker";

describe("createNativeMacOSDirectoryPicker", () => {
  it("returns the selected path from osascript stdout", async () => {
    const picker = createNativeMacOSDirectoryPicker(async (command, args) => {
      expect(command).toBe("osascript");
      expect(args).toEqual([
        "-e",
        'POSIX path of (choose folder with prompt "ワークスペースを選択してください")',
      ]);

      return {
        exitCode: 0,
        stderr: "",
        stdout: "/Users/example/project\n",
      };
    });

    await expect(picker.selectDirectory()).resolves.toBe("/Users/example/project");
  });

  it("reports stderr when native selection fails", async () => {
    const picker = createNativeMacOSDirectoryPicker(async () => ({
      exitCode: 1,
      stderr: "User canceled.\n",
      stdout: "",
    }));

    await expect(picker.selectDirectory()).rejects.toThrow("User canceled.");
  });
});
