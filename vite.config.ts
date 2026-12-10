import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Keep a fixed loopback port so Tauri loads the same development entry point.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  envPrefix: ["VITE_", "TAURI_ENV_"],
});
