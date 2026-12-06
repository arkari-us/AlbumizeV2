import { build } from "esbuild";
import { dotenvRun } from "@dotenv-run/esbuild";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const backendDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(backendDir, "../..");
const buildArgs = process.argv.slice(2);
if (buildArgs.length > 1 || buildArgs.some((arg) => arg !== "--prod")) {
	throw new Error("Usage: node build.mjs [--prod]");
}
const isProduction = buildArgs.includes("--prod");

const results = await build({
	write: true,
	bundle: true,
	outfile: resolve(backendDir, "dist/app.js"),
	minify: true,
	platform: "node",
	entryPoints: [resolve(backendDir, "src/server.ts")],
	plugins: [
		dotenvRun({
			verbose: true,
			cwd: backendDir,
			root: projectRoot,
			prefix: "^API",
			files: isProduction ? ["prod.env"] : undefined,
		}),
	],
});

console.log("Build complete:", results);
