import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditorPane } from "./EditorPane";

vi.mock("@uiw/react-codemirror", () => ({
  EditorView: {
    lineWrapping: "line-wrapping-extension",
  },
  default: ({
    extensions,
    onChange,
    onUpdate,
    value,
  }: {
    extensions: unknown[];
    onChange: (value: string) => void;
    onUpdate?: (update: {
      state: {
        doc: { sliceString: (from: number, to: number) => string };
        selection: { main: { empty: boolean; from: number; to: number } };
      };
      view: {
        coordsAtPos: (pos: number) => { bottom: number; left: number; top: number };
      };
    }) => void;
    value: string;
  }) => (
    <>
      <textarea
        aria-label="エディター本文"
        onChange={(event) => onChange(event.currentTarget.value)}
        onSelect={(event) => {
          const selectionStart = event.currentTarget.selectionStart;
          const selectionEnd = event.currentTarget.selectionEnd;
          onUpdate?.({
            state: {
              doc: {
                sliceString: (from, to) => event.currentTarget.value.slice(from, to),
              },
              selection: {
                main: {
                  empty: selectionStart === selectionEnd,
                  from: selectionStart,
                  to: selectionEnd,
                },
              },
            },
            view: {
              coordsAtPos: () => ({ bottom: 70, left: 130, top: 50 }),
            },
          });
        }}
        value={value}
      />
      <output aria-label="CodeMirror拡張">
        {extensions.includes("line-wrapping-extension") ? "line-wrapping" : "no-wrapping"}
      </output>
    </>
  ),
}));

const fileContents = new Map<string, string>();

function mockFetch() {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? new URL(input, window.location.origin) : new URL(input.toString());

    if (url.pathname === "/api/files/content" && (!init?.method || init.method === "GET")) {
      const filePath = url.searchParams.get("path") ?? "";
      const content = fileContents.get(filePath);

      if (content === undefined) {
        return Response.json({ message: "not found" }, { status: 404 });
      }

      return Response.json({ content, path: filePath }, { status: 200 });
    }

    if (url.pathname === "/api/files/content" && init?.method === "PUT") {
      const body = JSON.parse(String(init.body)) as { content: string; path: string };
      fileContents.set(body.path, body.content);
      return Response.json({ content: body.content, path: body.path }, { status: 200 });
    }

    return Response.json({ message: "unexpected request" }, { status: 500 });
  });
}

describe("EditorPane", () => {
  beforeEach(() => {
    fileContents.clear();
    fileContents.set("src/app.ts", "app v1");
    fileContents.set("src/util.ts", "util v1");
    vi.stubGlobal("fetch", mockFetch());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does not render editor tabs before a file is selected", () => {
    render(<EditorPane workspaceRoot="/workspace" selectedPath={null} />);

    expect(screen.queryByRole("tablist", { name: "開いているファイル" })).not.toBeInTheDocument();
    expect(screen.queryByText("ファイル未選択")).not.toBeInTheDocument();
    expect(screen.getByTestId("editor-tabs-spacer")).toBeInTheDocument();
    expect(
      screen.getByText("ワークスペースを選択し、テキストファイルを開くとここで編集できます。"),
    ).toBeInTheDocument();
  });

  it("opens selected files as reusable tabs and switches between them", async () => {
    const { rerender } = render(
      <EditorPane workspaceRoot="/workspace" selectedPath="src/app.ts" />,
    );

    expect(await screen.findByRole("tab", { name: /src\/app\.ts/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByLabelText("エディター本文")).toHaveValue("app v1");

    rerender(<EditorPane workspaceRoot="/workspace" selectedPath="src/util.ts" />);

    expect(await screen.findByRole("tab", { name: /src\/util\.ts/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tab", { name: /src\/app\.ts/ })).toBeInTheDocument();
    expect(screen.getByLabelText("エディター本文")).toHaveValue("util v1");

    rerender(<EditorPane workspaceRoot="/workspace" selectedPath="src/app.ts" />);

    expect(await screen.findByRole("tab", { name: /src\/app\.ts/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getAllByRole("tab", { name: /src\/app\.ts/ })).toHaveLength(1);
    expect(screen.getByLabelText("エディター本文")).toHaveValue("app v1");
  });

  it("marks dirty tabs and asks before closing unsaved content", async () => {
    const confirmSpy = vi.fn(() => false);
    vi.stubGlobal("confirm", confirmSpy);

    render(<EditorPane workspaceRoot="/workspace" selectedPath="src/app.ts" />);

    fireEvent.change(await screen.findByLabelText("エディター本文"), {
      target: { value: "changed" },
    });

    expect(screen.getByRole("tab", { name: /src\/app\.ts.*未保存/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "src/app.ts を閉じる" }));

    expect(confirmSpy).toHaveBeenCalledWith("src/app.ts には未保存の変更があります。破棄して閉じますか？");
    expect(screen.getByRole("tab", { name: /src\/app\.ts.*未保存/ })).toBeInTheDocument();
  });

  it("refreshes an already open tab when an applied edit changes its file", async () => {
    const { rerender } = render(
      <EditorPane workspaceRoot="/workspace" selectedPath="src/app.ts" refreshKey={0} />,
    );

    expect(await screen.findByLabelText("エディター本文")).toHaveValue("app v1");

    fileContents.set("src/app.ts", "app v2");
    rerender(<EditorPane workspaceRoot="/workspace" selectedPath="src/app.ts" refreshKey={1} />);

    await waitFor(() => {
      expect(screen.getByLabelText("エディター本文")).toHaveValue("app v2");
    });
  });

  it("wraps long lines for display without inserting newlines into saved content", async () => {
    const longLine = "https://example.test/" + "very-long-segment".repeat(20);
    fileContents.set("notes/long-line.txt", longLine);

    render(<EditorPane workspaceRoot="/workspace" selectedPath="notes/long-line.txt" />);

    expect(await screen.findByLabelText("エディター本文")).toHaveValue(longLine);
    expect(screen.getByLabelText("CodeMirror拡張")).toHaveTextContent("line-wrapping");

    fireEvent.change(screen.getByLabelText("エディター本文"), {
      target: { value: `${longLine} edited` },
    });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => {
      expect(fileContents.get("notes/long-line.txt")).toBe(`${longLine} edited`);
    });
    expect(fileContents.get("notes/long-line.txt")).not.toContain("\n");
  });

  it("shows a character count that follows edits, saves, and tab switches without redundant status text", async () => {
    fileContents.set("src/app.ts", "abcde");
    fileContents.set("src/util.ts", "");

    const { rerender } = render(
      <EditorPane workspaceRoot="/workspace" selectedPath="src/app.ts" />,
    );

    expect(await screen.findByLabelText("エディター本文")).toHaveValue("abcde");
    expect(screen.getByLabelText("文字数")).toHaveTextContent("5文字");
    expect(screen.queryByText("UTF-8")).not.toBeInTheDocument();
    expect(screen.queryByText("Ln 1, Col 1")).not.toBeInTheDocument();
    expect(screen.queryByText("Spaces: 2")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("エディター本文"), {
      target: { value: "abcde changed" },
    });
    expect(screen.getByLabelText("文字数")).toHaveTextContent("13文字");

    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => {
      expect(fileContents.get("src/app.ts")).toBe("abcde changed");
    });
    expect(screen.getByLabelText("文字数")).toHaveTextContent("13文字");

    rerender(<EditorPane workspaceRoot="/workspace" selectedPath="src/util.ts" />);

    expect(await screen.findByRole("tab", { name: /src\/util\.ts/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByLabelText("文字数")).toHaveTextContent("0文字");

    fireEvent.click(screen.getByRole("tab", { name: /src\/app\.ts/ }));

    expect(screen.getByLabelText("エディター本文")).toHaveValue("abcde changed");
    expect(screen.getByLabelText("文字数")).toHaveTextContent("13文字");
  });

  it("shows a floating action for selected editor text and sends it to chat", async () => {
    const onSendSelectionToChat = vi.fn();
    fileContents.set("src/app.ts", "const value = 1;\nconsole.log(value);");

    render(
      <EditorPane
        onSendSelectionToChat={onSendSelectionToChat}
        workspaceRoot="/workspace"
        selectedPath="src/app.ts"
      />,
    );

    const editor = await screen.findByLabelText("エディター本文") as HTMLTextAreaElement;
    editor.setSelectionRange(6, 11);
    fireEvent.select(editor);

    const action = screen.getByRole("button", { name: "選択範囲をチャットへ送る" });
    expect(action).toHaveStyle({ left: "142px", top: "10px" });
    fireEvent.click(action);

    expect(onSendSelectionToChat).toHaveBeenCalledWith('"value"');
    expect(screen.queryByRole("button", { name: "選択範囲をチャットへ送る" })).not.toBeInTheDocument();
  });
});
