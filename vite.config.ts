import { defineConfig } from "vite";
import tsConfigPaths from "vite-tsconfig-paths";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // Relative paths: the site is served from /<repo>/ on GitHub Pages.
  base: "./",
  build: {
    assetsDir: "",
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules")) {
            if (id.includes("react-dom") || id.includes("/scheduler/")) return "reactdom";
            if (id.includes("/react/") || id.includes("react@")) return "react";
            if (id.includes("@base-ui")) return "baseui";
            return "vendor";
          }
        },
      },
    },
  },
  plugins: [tsConfigPaths(), viteReact(), tailwindcss()],
});
