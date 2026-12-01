/// <reference types="vitest/config" />

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],

  server: {
    host: "0.0.0.0",
    port: 5173,

    allowedHosts: [
      "attendance-manager.local"
    ],

    proxy: {
      "/api": {
        target:
          process.env.API_PROXY_TARGET ??
          "http://127.0.0.1:4100",
        headers: { Origin: "http://localhost:5173" },
     },
    },
  },

  test: {
    environment: "jsdom",
  },
});
