export const PUBLISHED_NAME: string;
export const REGISTRY: string;
export const LICENSE: string;
type Entry = { types: string; import: string; default: string };
export function buildClient(outDir?: string): {
  outDir: string;
  manifest: {
    name: string; version: string; description: string; license: string; type: "module"; keywords: string[];
    exports: Record<string, Entry> & { "./package.json": string };
    repository: { type: string; url: string };
    homepage: string;
    bugs: { url: string };
    publishConfig: { registry: string; access: "public" };
    dependencies?: Record<string, string>;
  };
};
