import { z } from "zod";

export const workspaceSelectSuccessSchema = z.object({
  workspaceRoot: z.string().min(1),
});

export const workspaceSelectErrorSchema = z.object({
  code: z.literal("workspace_selection_failed"),
  message: z.string().min(1),
});

export type WorkspaceSelectSuccess = z.infer<typeof workspaceSelectSuccessSchema>;
export type WorkspaceSelectError = z.infer<typeof workspaceSelectErrorSchema>;
