import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "./App";

describe("App", () => {
  it("renders the three-pane editor shell", () => {
    render(<App />);

    expect(screen.getByRole("main", { name: "シンプルAIエージェント" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ワークスペースを開く" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "ファイルツリー" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "テキストエディター" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "AIチャット" })).toBeInTheDocument();
  });
});
