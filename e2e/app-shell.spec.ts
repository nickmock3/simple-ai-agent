import { expect, test } from "@playwright/test";

test("opens the app shell", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("main", { name: "シンプルAIエージェント" })).toBeVisible();
  await expect(page.getByRole("button", { name: "ワークスペースを開く" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "ファイルツリー" })).toBeVisible();
  await expect(page.getByRole("region", { name: "テキストエディター" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "AIチャット" })).toBeVisible();
});
