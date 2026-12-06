import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * toolception wraps tool schemas with its own `zod` and hands them to the SDK,
 * so a second copy of `zod` or `@modelcontextprotocol/server` in the tree would
 * make `instanceof` and schema detection fail in ways that only show at runtime.
 */
interface Lockfile {
  readonly packages: Record<string, { readonly version?: string }>;
}

const lockfile = JSON.parse(
  readFileSync(new URL("../package-lock.json", import.meta.url), "utf8")
) as Lockfile;

/** @returns Every lockfile path of the named package, nested copies included */
function copiesOf(name: string): string[] {
  return Object.keys(lockfile.packages).filter(
    (path) => path === `node_modules/${name}` || path.endsWith(`/node_modules/${name}`)
  );
}

describe("dependency tree", () => {
  it.each(["zod", "@modelcontextprotocol/server"])(
    "has exactly one copy of %s",
    (name) => {
      expect(copiesOf(name)).toEqual([`node_modules/${name}`]);
    }
  );

  it("resolves Zod 4 and SDK v2", () => {
    expect(lockfile.packages["node_modules/zod"]?.version).toMatch(/^4\./);
    expect(
      lockfile.packages["node_modules/@modelcontextprotocol/server"]?.version
    ).toMatch(/^2\./);
  });
});

/** The parts of `package.json` that decide who installs which package. */
interface Manifest {
  readonly dependencies?: Record<string, string>;
  readonly peerDependencies?: Record<string, string>;
  readonly peerDependenciesMeta?: Record<string, unknown>;
  readonly devDependencies?: Record<string, string>;
}

const manifest = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8")
) as Manifest;

/**
 * Packages whose instances or types cross toolception's public API
 * (`McpServer`, the Fastify `app`, Zod schemas), so the app owns the install
 * and toolception only declares a range it works with.
 */
const SHARED_PEERS: readonly string[] = [
  "@modelcontextprotocol/server",
  "@modelcontextprotocol/node",
  "fastify",
  "zod",
];

describe("package manifest", () => {
  it.each(SHARED_PEERS)("declares %s as a required peer, not a dependency", (name) => {
    expect(manifest.peerDependencies?.[name]).toMatch(/^\^\d+\.\d+\.\d+$/);
    expect(manifest.dependencies?.[name]).toBeUndefined();
    expect(manifest.peerDependenciesMeta?.[name]).toBeUndefined();
  });

  it.each(SHARED_PEERS)("installs %s as a dev dependency for build and tests", (name) => {
    expect(manifest.devDependencies?.[name]).toBe(manifest.peerDependencies?.[name]);
  });

  it("keeps @fastify/cors, an internal plugin, as a regular dependency", () => {
    expect(manifest.dependencies?.["@fastify/cors"]).toBeTruthy();
    expect(manifest.peerDependencies?.["@fastify/cors"]).toBeUndefined();
  });
});
