import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { defaultConversationDataRoot } from "../ai-chat/conversationHistory";
import {
  hasHiddenPathSegment,
  normalizeWorkspaceRelativePath,
} from "./workspaceFilePaths";

export const builtInWorkspaceTemplateId = "built-in/basic-workspace";

const templateItemSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("directory"),
    path: z.string().min(1),
  }),
  z.object({
    content: z.string(),
    kind: z.literal("file"),
    path: z.string().min(1),
  }),
]);

const workspaceTemplateInputSchema = z.object({
  id: z.string().min(1).optional(),
  items: z.array(templateItemSchema),
  name: z.string(),
});

const userWorkspaceTemplateSchema = workspaceTemplateInputSchema.extend({
  id: z.string().min(1),
  source: z.literal("user"),
});

const workspaceTemplateFileSchema = z.object({
  templates: z.array(userWorkspaceTemplateSchema),
});

export type WorkspaceTemplateItem = z.infer<typeof templateItemSchema>;
export type WorkspaceTemplateInput = z.infer<typeof workspaceTemplateInputSchema>;
export type UserWorkspaceTemplate = z.infer<typeof userWorkspaceTemplateSchema>;

export type BuiltInWorkspaceTemplate = {
  readonly id: typeof builtInWorkspaceTemplateId;
  readonly items: readonly WorkspaceTemplateItem[];
  readonly name: string;
  readonly source: "built-in";
};

export type WorkspaceTemplate = BuiltInWorkspaceTemplate | UserWorkspaceTemplate;

export type WorkspaceTemplateStoreOptions = {
  dataRoot?: string;
};

export const builtInWorkspaceTemplate: BuiltInWorkspaceTemplate = {
  id: builtInWorkspaceTemplateId,
  items: [
    { kind: "file", path: "AGENTS.md", content: `# AGENTS.md

## Project Notes

- Describe the purpose of this workspace here.
- Keep task notes under \`tasks/open/\` and completed notes under \`tasks/done/\`.
- Use \`notes/\` for free-form research and working notes.
` },
    { kind: "directory", path: "notes" },
    { kind: "directory", path: "tasks" },
    { kind: "directory", path: "tasks/open" },
    { kind: "directory", path: "tasks/done" },
  ],
  name: "Basic workspace",
  source: "built-in",
};

function templatesFilePath(dataRoot: string): string {
  return path.join(dataRoot, "workspace-templates.json");
}

function dataRootOrDefault(dataRoot?: string): string {
  return dataRoot ?? defaultConversationDataRoot();
}

function pathSegments(workspaceRelativePath: string): string[] {
  return workspaceRelativePath.split(/[\\/]+/).filter(Boolean);
}

function validateTemplatePath(item: WorkspaceTemplateItem): WorkspaceTemplateItem {
  const normalizedPath = normalizeWorkspaceRelativePath(item.path);

  if (hasHiddenPathSegment(normalizedPath)) {
    throw new Error("Hidden path segments are not allowed");
  }

  const segments = pathSegments(normalizedPath);
  if (item.kind === "directory" && segments.length !== 1) {
    throw new Error("Directory template paths must be one segment");
  }

  if (item.kind === "file" && segments.length > 2) {
    throw new Error("File template paths must be at most two segments");
  }

  if (item.kind === "file" && item.content.includes("\u0000")) {
    throw new Error("Template file content must be text");
  }

  return { ...item, path: normalizedPath };
}

export function validateWorkspaceTemplateDefinition(
  template: unknown,
): WorkspaceTemplateInput {
  const parsedTemplate = workspaceTemplateInputSchema.parse(template);
  const name = parsedTemplate.name.trim();

  if (!name) {
    throw new Error("Template name is required");
  }

  return {
    ...parsedTemplate,
    items: parsedTemplate.items.map(validateTemplatePath),
    name,
  };
}

async function readUserTemplates(dataRoot: string): Promise<UserWorkspaceTemplate[]> {
  try {
    const parsedFile = workspaceTemplateFileSchema.parse(
      JSON.parse(await readFile(templatesFilePath(dataRoot), "utf8")),
    );
    return parsedFile.templates.map((template) => ({
      ...template,
      ...validateWorkspaceTemplateDefinition(template),
      source: "user",
    }));
  } catch (error) {
    if (
      error instanceof Error &&
      (error as NodeJS.ErrnoException).code === "ENOENT"
    ) {
      return [];
    }

    if (error instanceof SyntaxError || error instanceof z.ZodError) {
      throw new Error("Invalid workspace template metadata file");
    }

    throw error;
  }
}

async function writeUserTemplates(
  dataRoot: string,
  templates: UserWorkspaceTemplate[],
): Promise<void> {
  await mkdir(dataRoot, { recursive: true });
  await writeFile(
    templatesFilePath(dataRoot),
    `${JSON.stringify({ templates }, null, 2)}\n`,
    "utf8",
  );
}

export async function listWorkspaceTemplates(
  options: WorkspaceTemplateStoreOptions = {},
): Promise<WorkspaceTemplate[]> {
  const dataRoot = dataRootOrDefault(options.dataRoot);
  return [builtInWorkspaceTemplate, ...(await readUserTemplates(dataRoot))];
}

export async function getWorkspaceTemplate(
  options: WorkspaceTemplateStoreOptions & {
    templateId: string;
  },
): Promise<WorkspaceTemplate | null> {
  const templates = await listWorkspaceTemplates({ dataRoot: options.dataRoot });
  return templates.find((template) => template.id === options.templateId) ?? null;
}

export async function saveUserWorkspaceTemplate(
  options: WorkspaceTemplateStoreOptions & {
    template: WorkspaceTemplateInput;
  },
): Promise<UserWorkspaceTemplate> {
  const dataRoot = dataRootOrDefault(options.dataRoot);
  const template = validateWorkspaceTemplateDefinition(options.template);
  const templateId = template.id ?? randomUUID();

  if (templateId === builtInWorkspaceTemplateId) {
    throw new Error("Built-in templates cannot be edited");
  }

  const userTemplate: UserWorkspaceTemplate = {
    ...template,
    id: templateId,
    source: "user",
  };
  const templates = await readUserTemplates(dataRoot);
  const existingIndex = templates.findIndex((item) => item.id === templateId);
  const nextTemplates =
    existingIndex === -1
      ? [...templates, userTemplate]
      : templates.map((item, index) => (index === existingIndex ? userTemplate : item));

  await writeUserTemplates(dataRoot, nextTemplates);
  return userTemplate;
}

export async function deleteUserWorkspaceTemplate(
  options: WorkspaceTemplateStoreOptions & {
    templateId: string;
  },
): Promise<void> {
  const dataRoot = dataRootOrDefault(options.dataRoot);

  if (options.templateId === builtInWorkspaceTemplateId) {
    throw new Error("Built-in templates cannot be deleted");
  }

  const templates = await readUserTemplates(dataRoot);
  await writeUserTemplates(
    dataRoot,
    templates.filter((template) => template.id !== options.templateId),
  );
}
