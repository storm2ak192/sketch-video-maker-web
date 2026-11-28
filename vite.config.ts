import { defineConfig } from "vite";
import tsConfigPaths from "vite-tsconfig-paths";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // Relative paths: the site is served from /<repo>/ on GitHub Pages.
  base: "./",
  build: { assetsDir: "" },
  plugins: [tsConfigPaths(), viteReact(), tailwindcss()],
});
