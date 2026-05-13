import react from "@vitejs/plugin-react";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import type { IncomingMessage } from "node:http";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import { createAgentChatApiHandler } from "./src/features/ai-chat/agentChatApi";
import { createConversationApiHandler } from "./src/features/ai-chat/conversationApi";
import { createLlmSecretApiHandler } from "./src/features/ai-agent/llmSecretApi";
import { createModelProviderApiHandler } from "./src/features/ai-agent/modelProviderApi";
import { createFileContentApiHandler } from "./src/features/editor/fileContentApi";
import { createFileOperationsApiHandler } from "./src/features/file-tree/fileOperationsApi";
import { createFileTreeApiHandler } from "./src/features/file-tree/fileTreeApi";
import { writeWebResponseToNodeResponse } from "./src/shared/server/httpResponse";
import { createWorkspaceApiHandler } from "./src/features/workspace/workspaceApi";
import { createNativeMacOSDirectoryPicker } from "./src/features/workspace/workspacePicker";
import { createWorkspaceTemplateApiHandler } from "./src/features/workspace/workspaceTemplateApi";

async function toWebRequest(request: IncomingMessage, targetUrl: string) {
  const chunks: Buffer[] = [];

  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  return new Request(targetUrl, {
    body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
    headers: request.headers as HeadersInit,
    method: request.method ?? "POST",
  });
}

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ""));

  const workspaceApiHandler = createWorkspaceApiHandler(
    createNativeMacOSDirectoryPicker(),
  );
  const fileTreeApiHandler = createFileTreeApiHandler();
  const fileOperationsApiHandler = createFileOperationsApiHandler();
  const fileContentApiHandler = createFileContentApiHandler();
  const conversationApiHandler = createConversationApiHandler();
  const agentChatApiHandler = createAgentChatApiHandler();
  const llmSecretApiHandler = createLlmSecretApiHandler();
  const modelProviderApiHandler = createModelProviderApiHandler();
  const workspaceTemplateApiHandler = createWorkspaceTemplateApiHandler();

  return {
    plugins: [
      tanstackStart(),
      react(),
      {
        name: "workspace-api",
        configureServer(server) {
          server.middlewares.use(
            "/api/workspace/select",
            async (request, response) => {
              const apiRequest = await toWebRequest(
                request,
                "http://localhost/api/workspace/select",
              );
              const apiResponse = await workspaceApiHandler(apiRequest);
              await writeWebResponseToNodeResponse(response, apiResponse);
            },
          );
          server.middlewares.use(
            "/api/workspace/validate",
            async (request, response) => {
              const apiRequest = await toWebRequest(
                request,
                "http://localhost/api/workspace/validate",
              );
              const apiResponse = await workspaceApiHandler(apiRequest);
              await writeWebResponseToNodeResponse(response, apiResponse);
            },
          );
          server.middlewares.use(
            "/api/workspace/templates",
            async (request, response) => {
              const apiRequest = await toWebRequest(
                request,
                `http://localhost/api/workspace/templates${request.url ?? ""}`,
              );
              const apiResponse = await workspaceTemplateApiHandler(apiRequest);
              await writeWebResponseToNodeResponse(response, apiResponse);
            },
          );
          server.middlewares.use(
            "/api/workspace/template",
            async (request, response) => {
              const apiRequest = await toWebRequest(
                request,
                "http://localhost/api/workspace/template",
              );
              const apiResponse = await workspaceApiHandler(apiRequest);
              await writeWebResponseToNodeResponse(response, apiResponse);
            },
          );
          server.middlewares.use("/api/files/tree", async (request, response) => {
            const apiRequest = new Request(
              `http://localhost/api/files/tree${request.url ?? ""}`,
              {
                method: request.method,
              },
            );
            const apiResponse = await fileTreeApiHandler(apiRequest);
            await writeWebResponseToNodeResponse(response, apiResponse);
          });
          server.middlewares.use("/api/files/content", async (request, response) => {
            const chunks: Buffer[] = [];
            for await (const chunk of request) {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            }

            const apiRequest = new Request(
              `http://localhost/api/files/content${request.url ?? ""}`,
              {
                body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
                headers: request.headers as HeadersInit,
                method: request.method,
              },
            );
            const apiResponse = await fileContentApiHandler(apiRequest);
            await writeWebResponseToNodeResponse(response, apiResponse);
          });
          server.middlewares.use("/api/files/operations", async (request, response) => {
            const chunks: Buffer[] = [];
            for await (const chunk of request) {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            }

            const apiRequest = new Request("http://localhost/api/files/operations", {
              body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
              headers: request.headers as HeadersInit,
              method: request.method,
            });
            const apiResponse = await fileOperationsApiHandler(apiRequest);
            await writeWebResponseToNodeResponse(response, apiResponse);
          });
          server.middlewares.use("/api/conversations", async (request, response) => {
            const chunks: Buffer[] = [];
            for await (const chunk of request) {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            }

            const apiRequest = new Request(
              `http://localhost/api/conversations${request.url ?? ""}`,
              {
                body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
                headers: request.headers as HeadersInit,
                method: request.method,
              },
            );
            const apiResponse = await conversationApiHandler(apiRequest);
            await writeWebResponseToNodeResponse(response, apiResponse);
          });
          server.middlewares.use("/api/chat/messages", async (request, response) => {
            const chunks: Buffer[] = [];
            for await (const chunk of request) {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            }

            const apiRequest = new Request(
              "http://localhost/api/chat/messages",
              {
                body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
                headers: request.headers as HeadersInit,
                method: request.method,
              },
            );
            const apiResponse = await agentChatApiHandler(apiRequest);
            await writeWebResponseToNodeResponse(response, apiResponse);
          });
          server.middlewares.use("/api/llm/providers", async (request, response) => {
            const apiRequest = new Request("http://localhost/api/llm/providers", {
              headers: request.headers as HeadersInit,
              method: request.method,
            });
            const apiResponse = await modelProviderApiHandler(apiRequest);
            await writeWebResponseToNodeResponse(response, apiResponse);
          });
          server.middlewares.use("/api/llm/secrets", async (request, response) => {
            const chunks: Buffer[] = [];
            for await (const chunk of request) {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            }

            const apiRequest = new Request(
              `http://localhost/api/llm/secrets${request.url ?? ""}`,
              {
                body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
                headers: request.headers as HeadersInit,
                method: request.method,
              },
            );
            const apiResponse = await llmSecretApiHandler(apiRequest);
            await writeWebResponseToNodeResponse(response, apiResponse);
          });
        },
      },
    ],
    test: {
      environment: "jsdom",
      exclude: ["e2e/**", "node_modules/**", "dist/**"],
      globals: true,
      setupFiles: "./src/test/setup.ts",
    },
  };
});
