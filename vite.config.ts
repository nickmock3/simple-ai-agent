import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { createWorkspaceApiHandler } from "./src/features/workspace/workspaceApi";
import { createNativeMacOSDirectoryPicker } from "./src/features/workspace/workspacePicker";

const workspaceApiHandler = createWorkspaceApiHandler(
  createNativeMacOSDirectoryPicker(),
);

async function writeResponse(
  serverResponse: import("node:http").ServerResponse,
  response: Response,
) {
  serverResponse.statusCode = response.status;
  response.headers.forEach((value, key) => {
    serverResponse.setHeader(key, value);
  });
  serverResponse.end(Buffer.from(await response.arrayBuffer()));
}

export default defineConfig({
  plugins: [
    react(),
    {
      name: "workspace-api",
      configureServer(server) {
        server.middlewares.use(
          "/api/workspace/select",
          async (request, response) => {
            const apiRequest = new Request(
              "http://localhost/api/workspace/select",
              {
                method: request.method,
              },
            );
            const apiResponse = await workspaceApiHandler(apiRequest);
            await writeResponse(response, apiResponse);
          },
        );
      },
    },
  ],
  test: {
    environment: "jsdom",
    exclude: ["e2e/**", "node_modules/**", "dist/**"],
    globals: true,
    setupFiles: "./src/test/setup.ts",
  },
});
