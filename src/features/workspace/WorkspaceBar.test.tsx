import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../app/App";

describe("WorkspaceBar", () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("starts without an active workspace", () => {
    render(<App />);

    expect(screen.getByText("未選択")).toBeInTheDocument();
    expect(screen.getByText("ワークスペースを選択してください。")).toBeInTheDocument();
  });

  it("shows the selected workspace returned by the API", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ workspaceRoot: "/Users/ryo/project" }), {
        headers: { "content-type": "application/json" },
        status: 200,
      }),
    );

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "ワークスペースを開く" }));

    await waitFor(() => {
      expect(screen.getByText("/Users/ryo/project")).toBeInTheDocument();
    });
  });

  it("shows a fallback error when native workspace selection fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          code: "workspace_selection_failed",
          message: "Native picker unavailable",
        }),
        { headers: { "content-type": "application/json" }, status: 500 },
      ),
    );

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "ワークスペースを開く" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Native picker unavailable");
    });
    expect(screen.getByLabelText("フォールバック用パス入力")).toBeInTheDocument();
  });
});
