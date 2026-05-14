import { expect, test, type Page } from "@playwright/test";

async function gotoEditor(page: Page) {
  await page.goto("/editor");
  await expect(page.getByRole("region", { name: "エディターワークスペース" })).toBeVisible();
  await page.waitForFunction(() => window.__SIMPLE_AI_AGENT_HYDRATED__ === true);
}

test("opens the app shell", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveURL(/\/editor$/);
  await expect(page.getByRole("main", { name: "シンプルAIエージェント" })).toBeVisible();
  await expect(page.getByRole("button", { name: "ワークスペースを開く" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "ファイルツリー" })).toBeVisible();
  await expect(page.getByRole("region", { name: "テキストエディター" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "AIチャット" })).toBeVisible();
});

test("routes between editor and settings as full pages", async ({ page }) => {
  await page.goto("/editor");

  await expect(page.getByRole("link", { name: "エディット画面" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByRole("region", { name: "エディターワークスペース" })).toBeVisible();

  await page.getByRole("link", { name: "設定ページ" }).click();

  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole("link", { name: "設定ページ" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByRole("region", { name: "設定" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "ファイルツリー" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "テキストエディター" })).toHaveCount(0);
  await expect(page.getByRole("complementary", { name: "AIチャット" })).toHaveCount(0);

  await page.getByRole("link", { name: "エディット画面" }).click();

  await expect(page).toHaveURL(/\/editor$/);
  await expect(page.getByRole("link", { name: "エディット画面" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByRole("region", { name: "エディターワークスペース" })).toBeVisible();
});

test("keeps the templates page list compact and avoids duplicate validation text", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route("**/api/workspace/templates**", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      json: {
        templates: [
          {
            id: "template-layout-check",
            items: [
              { content: "hello", kind: "file", path: "AGENTS.md" },
              { kind: "directory", path: "notes" },
              { kind: "directory", path: ".invalid" },
              { kind: "directory", path: "tasks/open" },
              { kind: "directory", path: "tasks/done" },
            ],
            name: "Layout check",
            source: "user",
          },
        ],
      },
    });
  });

  await page.goto("/templates");
  await page.waitForFunction(() => window.__SIMPLE_AI_AGENT_HYDRATED__ === true);
  await expect(page.getByRole("region", { name: "テンプレート管理" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Layout check" })).toBeVisible();

  const layoutMetrics = await page.evaluate(() => {
    const listPanel = document.querySelector(".templates-list-panel");
    const listButton = document.querySelector(".template-list-button");
    const entries = document.querySelector(".templates-entries");
    const thirdItem = document.querySelectorAll(".template-item")[2];

    if (
      !(listPanel instanceof HTMLElement) ||
      !(listButton instanceof HTMLElement) ||
      !(entries instanceof HTMLElement) ||
      !(thirdItem instanceof HTMLElement)
    ) {
      throw new Error("Missing templates page element");
    }

    return {
      entriesLeft: entries.getBoundingClientRect().left,
      listButtonHeight: listButton.getBoundingClientRect().height,
      listPanelHeight: listPanel.getBoundingClientRect().height,
      thirdItemLeft: thirdItem.getBoundingClientRect().left,
    };
  });

  expect(layoutMetrics.listButtonHeight).toBeLessThan(96);
  expect(layoutMetrics.listPanelHeight).toBeGreaterThan(layoutMetrics.listButtonHeight * 3);
  expect(layoutMetrics.thirdItemLeft).toBeGreaterThanOrEqual(layoutMetrics.entriesLeft);
  await expect(page.locator(".templates-validation-summary")).toHaveCount(0);
});

test("uses a light IDE chrome with a dark editor surface", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoEditor(page);

  const visualShell = await page.evaluate(() => {
    const styleOf = (selector: string) => {
      const element = document.querySelector(selector);
      if (!(element instanceof HTMLElement)) {
        throw new Error(`Missing element: ${selector}`);
      }
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        backgroundColor: style.backgroundColor,
        borderColor: style.borderColor,
        borderRadius: style.borderRadius,
        color: style.color,
        height: rect.height,
        width: rect.width,
      };
    };

    return {
      chatPane: styleOf(".chat-pane"),
      editorSurface: styleOf(".editor-surface"),
      fileTreePane: styleOf(".file-tree-pane"),
      layout: styleOf(".three-pane-layout"),
      topBar: styleOf(".workspace-bar"),
    };
  });

  expect(visualShell.topBar.height).toBeLessThanOrEqual(54);
  expect(visualShell.layout.backgroundColor).toBe("rgb(226, 231, 238)");
  expect(visualShell.fileTreePane.backgroundColor).toBe("rgb(250, 251, 253)");
  expect(visualShell.editorSurface.backgroundColor).toBe("rgb(9, 17, 31)");
  expect(visualShell.editorSurface.borderRadius).toBe("6px");
  expect(visualShell.chatPane.backgroundColor).toBe("rgb(255, 255, 255)");
  expect(visualShell.chatPane.width).toBeGreaterThan(340);
});

test("keeps editor file tabs compact while preserving tab actions", async ({ page }) => {
  const workspaceRoot = "/tmp/simple-ai-agent-tab-fixture";
  const longPath = "src/features/editor/very-long-file-name-for-tab-density-check.ts";

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.route("**/api/workspace/select**", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      json: { workspaceRoot },
    });
  });
  await page.route("**/api/files/tree**", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      json: {
        items: [
          { kind: "file", path: "src/app.ts" },
          { kind: "file", path: longPath },
        ],
        limit: 100,
        truncated: false,
      },
    });
  });
  await page.route("**/api/files/content**", async (route) => {
    const requestUrl = new URL(route.request().url());
    const requestedPath = requestUrl.searchParams.get("path") ?? "";

    await route.fulfill({
      contentType: "application/json",
      json: {
        content: requestedPath === longPath ? "export const value = 1;" : "console.log('app');",
        path: requestedPath,
      },
    });
  });

  await gotoEditor(page);
  await page.getByRole("button", { name: "ワークスペースを開く" }).click();
  await page.getByRole("treeitem", { name: "app.ts" }).click();
  await expect(page.getByRole("tab", { name: "src/app.ts" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.getByRole("treeitem", { name: "very-long-file-name-for-tab-density-check.ts" }).click();

  const tabMetrics = await page.locator(".editor-tab-item").first().evaluate((element) => {
    const tab = element.querySelector(".editor-tab");
    const label = element.querySelector(".editor-tab strong");
    const closeButton = element.querySelector(".tab-close-button");
    const tabList = document.querySelector(".editor-tabs");

    if (
      !(tab instanceof HTMLElement) ||
      !(label instanceof HTMLElement) ||
      !(closeButton instanceof HTMLElement) ||
      !(tabList instanceof HTMLElement)
    ) {
      throw new Error("Missing tab element");
    }

    const tabStyle = getComputedStyle(tab);
    const labelStyle = getComputedStyle(label);

    return {
      closeButtonHeight: closeButton.getBoundingClientRect().height,
      closeButtonWidth: closeButton.getBoundingClientRect().width,
      labelOverflow: labelStyle.overflow,
      labelTextOverflow: labelStyle.textOverflow,
      maxWidth: tab.getBoundingClientRect().width,
      paddingLeft: Number.parseFloat(tabStyle.paddingLeft),
      tabHeight: tab.getBoundingClientRect().height,
      tabListHeight: tabList.getBoundingClientRect().height,
      tabMinWidth: Number.parseFloat(tabStyle.minWidth),
    };
  });

  expect(tabMetrics.tabListHeight).toBeLessThanOrEqual(40);
  expect(tabMetrics.tabHeight).toBeLessThanOrEqual(32);
  expect(tabMetrics.paddingLeft).toBeLessThanOrEqual(10);
  expect(tabMetrics.tabMinWidth).toBeLessThanOrEqual(132);
  expect(tabMetrics.maxWidth).toBeLessThanOrEqual(220);
  expect(tabMetrics.closeButtonWidth).toBeLessThanOrEqual(20);
  expect(tabMetrics.closeButtonHeight).toBeLessThanOrEqual(20);
  expect(tabMetrics.labelOverflow).toBe("hidden");
  expect(tabMetrics.labelTextOverflow).toBe("ellipsis");

  await page.getByRole("button", { name: "src/app.ts を閉じる" }).click();
  await expect(page.getByRole("tab", { name: "src/app.ts" })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: longPath })).toHaveAttribute("aria-selected", "true");
});

test("uses a narrower file tree by default and keeps the editor wider", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoEditor(page);

  const paneMetrics = await page.evaluate(() => {
    const readWidth = (selector: string) => {
      const element = document.querySelector(selector);
      if (!(element instanceof HTMLElement)) {
        throw new Error(`Missing element: ${selector}`);
      }

      return Math.round(element.getBoundingClientRect().width);
    };

    return {
      chat: readWidth(".chat-pane"),
      editor: readWidth(".editor-pane"),
      fileTree: readWidth(".file-tree-pane"),
    };
  });

  expect(paneMetrics.fileTree).toBeGreaterThanOrEqual(250);
  expect(paneMetrics.fileTree).toBeLessThanOrEqual(290);
  expect(paneMetrics.editor).toBeGreaterThan(paneMetrics.fileTree * 2.1);
  expect(paneMetrics.chat).toBeGreaterThanOrEqual(320);
});

test("removes duplicate chat model chrome and assistant message border", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoEditor(page);

  await expect(page.getByLabel("チャットLLMモデル")).toBeVisible();
  await expect(page.getByText("チャットLLMモデル")).toHaveCount(0);
  await expect(page.locator(".chat-disclaimer")).toHaveCount(0);

  const assistantChrome = await page.locator(".assistant-message").first().evaluate((element) => {
    const style = getComputedStyle(element);

    return {
      borderStyle: style.borderStyle,
      borderWidth: style.borderWidth,
      paddingLeft: style.paddingLeft,
    };
  });

  expect(assistantChrome.borderStyle).toBe("none");
  expect(assistantChrome.borderWidth).toBe("0px");
  expect(Number.parseFloat(assistantChrome.paddingLeft)).toBeGreaterThan(0);
});

test("keeps header actions readable at a narrow width", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await gotoEditor(page);

  const headerLayout = await page.evaluate(() => {
    const header = document.querySelector(".workspace-bar");
    const summary = document.querySelector(".workspace-summary");
    const actions = document.querySelector(".workspace-actions");
    const openButton = document.querySelector(".workspace-open-action");
    const templateButton = document.querySelector(".workspace-template-action");

    if (
      !(header instanceof HTMLElement) ||
      !(summary instanceof HTMLElement) ||
      !(actions instanceof HTMLElement) ||
      !(openButton instanceof HTMLElement) ||
      !(templateButton instanceof HTMLElement)
    ) {
      throw new Error("Missing header element");
    }

    const summaryRect = summary.getBoundingClientRect();
    const actionsRect = actions.getBoundingClientRect();
    const openButtonRect = openButton.getBoundingClientRect();
    const templateButtonRect = templateButton.getBoundingClientRect();

    return {
      actionsInsideHeader:
        actionsRect.right <= header.getBoundingClientRect().right &&
        actionsRect.left >= header.getBoundingClientRect().left,
      buttonsDoNotOverlap:
        openButtonRect.right <= templateButtonRect.left ||
        openButtonRect.bottom <= templateButtonRect.top ||
        templateButtonRect.right <= openButtonRect.left ||
        templateButtonRect.bottom <= openButtonRect.top,
      summaryActionsDoNotOverlap:
        summaryRect.right <= actionsRect.left ||
        summaryRect.bottom <= actionsRect.top ||
        actionsRect.right <= summaryRect.left ||
        actionsRect.bottom <= summaryRect.top,
    };
  });

  expect(headerLayout).toEqual({
    actionsInsideHeader: true,
    buttonsDoNotOverlap: true,
    summaryActionsDoNotOverlap: true,
  });
});

test("keeps pane resize reset control out of the divider and fills the right edge", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoEditor(page);

  const divider = page.getByRole("separator", { name: "中央ペインとAIチャットの幅を調整" });
  const dividerBox = await divider.boundingBox();
  expect(dividerBox).not.toBeNull();

  const startX = dividerBox!.x + dividerBox!.width / 2;
  await divider.dispatchEvent("pointerdown", {
    button: 0,
    clientX: startX,
    pointerId: 1,
    pointerType: "mouse",
  });
  await page.dispatchEvent("body", "pointermove", {
    clientX: startX - 120,
    pointerId: 1,
    pointerType: "mouse",
  });
  await page.dispatchEvent("body", "pointerup", {
    pointerId: 1,
    pointerType: "mouse",
  });

  const resetButton = page.getByRole("button", { name: "中央ペインとAIチャットの幅をリセット" });
  await expect(resetButton).toBeVisible();

  const resizeLayout = await page.evaluate(() => {
    const layout = document.querySelector(".three-pane-layout");
    const chatPane = document.querySelector(".chat-pane");
    const resetButton = document.querySelector(".pane-layout-reset-button");
    const divider = document.querySelector(".pane-resize-handle");

    if (
      !(layout instanceof HTMLElement) ||
      !(chatPane instanceof HTMLElement) ||
      !(resetButton instanceof HTMLElement) ||
      !(divider instanceof HTMLElement)
    ) {
      throw new Error("Missing pane resize element");
    }

    const layoutRect = layout.getBoundingClientRect();
    const chatRect = chatPane.getBoundingClientRect();
    const resetRect = resetButton.getBoundingClientRect();
    const dividerRect = divider.getBoundingClientRect();

    const overlapsDivider =
      resetRect.left < dividerRect.right &&
      resetRect.right > dividerRect.left &&
      resetRect.top < dividerRect.bottom &&
      resetRect.bottom > dividerRect.top;

    return {
      chatRightGap: Math.round(layoutRect.right - chatRect.right),
      resetInsideChat:
        resetRect.left >= chatRect.left &&
        resetRect.right <= chatRect.right &&
        resetRect.top >= chatRect.top &&
        resetRect.bottom <= chatRect.bottom,
      resetOverlapsDivider: overlapsDivider,
    };
  });

  expect(resizeLayout.chatRightGap).toBeLessThanOrEqual(1);
  expect(resizeLayout.resetInsideChat).toBe(true);
  expect(resizeLayout.resetOverlapsDivider).toBe(false);
});

test("keeps file tree, editor, and chat scrolling independent inside the viewport", async ({
  page,
}) => {
  const now = new Date("2026-05-09T00:00:00.000Z").toISOString();
  const workspaceRoot = "/tmp/simple-ai-agent-scroll-fixture";
  const longContent = Array.from(
    { length: 180 },
    (_, index) => `line ${String(index + 1).padStart(3, "0")} ${"content ".repeat(12)}`,
  ).join("\n");
  const longDiff = Array.from(
    { length: 80 },
    (_, index) => `+ proposed change ${String(index + 1).padStart(2, "0")}`,
  ).join("\n");

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.route("**/api/workspace/select**", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      json: { workspaceRoot },
    });
  });
  await page.route("**/api/files/tree**", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      json: {
        items: Array.from({ length: 100 }, (_, index) => ({
          kind: "file",
          path: `src/deep/file-${String(index + 1).padStart(3, "0")}.ts`,
        })),
        limit: 100,
        truncated: false,
      },
    });
  });
  await page.route("**/api/files/content**", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      json: {
        content: longContent,
        path: "src/deep/file-001.ts",
      },
    });
  });
  await page.route("**/api/conversations**", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      json: {
        activeConversation: {
          createdAt: now,
          editProposals: [
            {
              createdAt: now,
              diff: longDiff,
              id: "proposal-1",
              newText: "new",
              oldText: "old",
              operation: "edit",
              path: "src/deep/file-001.ts",
              status: "pending",
              title: "Long edit proposal",
              updatedAt: now,
            },
          ],
          id: "conversation-1",
          lastOpenedAt: now,
          messages: Array.from({ length: 45 }, (_, index) => ({
            content: `Assistant message ${index + 1}: ${"details ".repeat(18)}`,
            createdAt: now,
            id: `message-${index + 1}`,
            role: index % 2 === 0 ? "assistant" : "user",
          })),
          title: "Long conversation",
          updatedAt: now,
          workspaceId: "workspace-1",
        },
        conversations: [
          {
            createdAt: now,
            editProposals: [],
            id: "conversation-1",
            lastOpenedAt: now,
            messages: [],
            title: "Long conversation",
            updatedAt: now,
            workspaceId: "workspace-1",
          },
        ],
        errors: [],
      },
    });
  });

  await gotoEditor(page);
  await page.getByRole("button", { name: "ワークスペースを開く" }).click();
  await expect(page.getByText(workspaceRoot)).toBeVisible();
  await page.getByRole("treeitem", { name: "file-001.ts" }).click();

  const scrollMetrics = await page.evaluate(() => {
    const readMetrics = (selector: string) => {
      const element = document.querySelector(selector);
      if (!(element instanceof HTMLElement)) {
        throw new Error(`Missing element: ${selector}`);
      }

      return {
        clientHeight: element.clientHeight,
        overflowY: getComputedStyle(element).overflowY,
        scrollHeight: element.scrollHeight,
      };
    };

    return {
      chatContent: readMetrics(".chat-scroll-area"),
      documentClientHeight: document.documentElement.clientHeight,
      documentScrollHeight: document.documentElement.scrollHeight,
      editor: readMetrics(".editor-surface"),
      fileTree: readMetrics(".file-tree-scroll-area"),
      layout: readMetrics(".three-pane-layout"),
    };
  });

  expect(scrollMetrics.layout.clientHeight).toBeLessThanOrEqual(
    scrollMetrics.documentClientHeight,
  );
  expect(scrollMetrics.documentScrollHeight).toBe(
    scrollMetrics.documentClientHeight,
  );

  for (const metrics of [
    scrollMetrics.fileTree,
    scrollMetrics.editor,
    scrollMetrics.chatContent,
  ]) {
    expect(metrics.overflowY).toMatch(/auto|scroll/);
    expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);
  }

  const before = await page.evaluate(() => ({
    chat: document.querySelector(".chat-scroll-area")?.scrollTop ?? 0,
    editor: document.querySelector(".editor-surface")?.scrollTop ?? 0,
    fileTree: document.querySelector(".file-tree-scroll-area")?.scrollTop ?? 0,
  }));

  await page.locator(".file-tree-scroll-area").evaluate((element) => {
    element.scrollTop = 500;
  });
  await page.locator(".editor-surface").evaluate((element) => {
    element.scrollTop = 600;
  });
  await page.locator(".chat-scroll-area").evaluate((element) => {
    element.scrollTop = 700;
  });

  const after = await page.evaluate(() => ({
    chat: document.querySelector(".chat-scroll-area")?.scrollTop ?? 0,
    documentTop: document.documentElement.scrollTop,
    editor: document.querySelector(".editor-surface")?.scrollTop ?? 0,
    fileTree: document.querySelector(".file-tree-scroll-area")?.scrollTop ?? 0,
  }));

  expect(before).toEqual({ chat: 0, editor: 0, fileTree: 0 });
  expect(after.fileTree).toBeGreaterThan(0);
  expect(after.editor).toBeGreaterThan(0);
  expect(after.chat).toBeGreaterThan(0);
  expect(after.documentTop).toBe(0);
});
