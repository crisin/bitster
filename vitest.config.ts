import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: {
    globals: true,
    // Session worktrees carry a full copy of the repo incl. tests
    exclude: ["**/node_modules/**", ".claude/**"],
  },
});
