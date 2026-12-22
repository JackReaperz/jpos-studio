import { defineConfig, transformWithEsbuild } from "vite";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { relative, join, sep } from "node:path";
import { createHash } from "node:crypto";

const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { version?: string };

export default defineConfig({
  base: "./",
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version || "4.0.0"),
  },
  optimizeDeps: { exclude: ["pdf-oxide-wasm"] },
  build: { target: "es2022", outDir: "dist", emptyOutDir: true },
  plugins: [
    {
      name: "offline-assets",
      apply: "build",
      async writeBundle({ dir }) {
        if (!dir) throw Error("Expected a build directory");
        const { code } = await transformWithEsbuild(readFileSync("src/sw.ts", "utf8"), "sw.ts", { target: "es2022" });
        const files = readdirSync(dir, { recursive: true, withFileTypes: true })
          .filter((f) => f.isFile() && !f.name.startsWith(".") && f.name !== "sw.js")
          .map((f) => relative(dir, join(f.parentPath, f.name)).split(sep).join("/"))
          .sort();
        const hash = createHash("sha256").update(code);
        for (const file of files) hash.update(file).update(readFileSync(join(dir, file)));
        const revision = hash.digest("hex").slice(0, 16);
        writeFileSync(
          join(dir, "sw.js"),
          "const revision=" + JSON.stringify(revision) + ", files=" + JSON.stringify(files) + ";\n" + code,
        );
      },
    },
  ],
});
