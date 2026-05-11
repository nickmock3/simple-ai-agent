import { z } from "zod";

export const workspaceSelectSuccessSchema = z.object({
  workspaceRoot: z.string().min(1),
});

export const workspaceValidateRequestSchema = z.object({
  workspaceRoot: z.string().min(1),
});

export const workspaceSelectErrorSchema = z.object({
  code: z.literal("workspace_selection_failed"),
  message: z.string().min(1),
});

export type WorkspaceSelectSuccess = z.infer<typeof workspaceSelectSuccessSchema>;
export type WorkspaceValidateRequest = z.infer<typeof workspaceValidateRequestSchema>;
export type WorkspaceSelectError = z.infer<typeof workspaceSelectErrorSchema>;
