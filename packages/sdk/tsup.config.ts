import { defineConfig } from "tsup";

// @naysayer/core is a private workspace package: inline it (code and types) so the published SDK is self-contained.
export default defineConfig({
  entry: ["src/index.ts", "src/cli.ts"],
  format: ["esm"],
  outDir: "dist",
  clean: true,
  splitting: false,
  dts: { resolve: [/^@naysayer\//] },
  noExternal: [/^@naysayer\//],
});
