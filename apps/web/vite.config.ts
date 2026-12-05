import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// GitHub Pages serves the site under /<repository>/; set PREFLYT_BASE there.
export default defineConfig({
  base: process.env["PREFLYT_BASE"] ?? "/",
  plugins: [react()],
  server: { fs: { allow: ["../.."] } },
});
