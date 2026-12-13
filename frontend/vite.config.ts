import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";

const gateway = process.env.CLIPSTREAM_GATEWAY_URL ?? "http://127.0.0.1:18080";

export default defineConfig({
  plugins: [react(), tailwind()],
  server: {
    host: "127.0.0.1",
    proxy: {
      "/api/status": {
        target: gateway,
        rewrite: () => "/actuator/health",
      },
      "/api": gateway,
    },
  },
});
