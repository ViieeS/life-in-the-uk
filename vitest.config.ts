import { configDefaults, defineConfig } from "vitest/config";

// Agent worktrees live in .claude/worktrees; without this their copies of the tests run too.
export default defineConfig({
  test: { exclude: [...configDefaults.exclude, ".claude/**"] },
});
