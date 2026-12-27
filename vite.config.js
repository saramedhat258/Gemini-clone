import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import chatHandler from "./api/chat.js";
import modelsHandler from "./api/models.js";

function localApiProxyPlugin(env) {
  return {
    name: "local-gemini-api-proxy",
    configureServer(server) {
      if (env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY) {
        process.env.GEMINI_API_KEY = env.GEMINI_API_KEY;
      }
      if (env.VITE_GEMINI_API && !process.env.VITE_GEMINI_API) {
        process.env.VITE_GEMINI_API = env.VITE_GEMINI_API;
      }

      server.middlewares.use("/api/chat", (req, res) => {
        chatHandler(req, res);
      });
      server.middlewares.use("/api/models", (req, res) => {
        modelsHandler(req, res);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [react(), localApiProxyPlugin(env)],
    base: env.VITE_BASE_PATH || "/",
  };
});
