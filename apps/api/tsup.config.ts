import { defineConfig } from "tsup";

// Inline the workspace packages (they ship TypeScript sources); keep npm dependencies external.
export default defineConfig({
  entry: ["src/routes.ts"],
  format: ["esm"],
  outDir: "dist",
  splitting: false,
  clean: true,
  noExternal: [/^@naysayer\//],
});
