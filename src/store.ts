import { mkdir, readFile, rename, writeFile } from "node:fs/promises";

const FOLDER = new URL("../data/", import.meta.url);

/** One small JSON file in data/, which never leaves this computer. Writes happen one after another. */
export class JsonFile<T> {
  private path: URL | null;
  private queue: Promise<void> = Promise.resolve();

  /** Without a name nothing is written, which is what the tests use. */
  constructor(name: string | null) {
    this.path = name ? new URL(name, FOLDER) : null;
  }

  async load(fallback: T): Promise<T> {
    if (!this.path) return fallback;
    try {
      return JSON.parse(await readFile(this.path, "utf8")) as T;
    } catch {
      return fallback;
    }
  }

  save(value: T): Promise<void> {
    const path = this.path;
    if (!path) return Promise.resolve();
    const text = JSON.stringify(value);
    this.queue = this.queue
      .then(async () => {
        await mkdir(new URL(".", path), { recursive: true });
        // Write beside it first, so a crash never leaves half a file.
        const draft = new URL(`${path.href}.new`);
        await writeFile(draft, text);
        await rename(draft, path);
      })
      .catch((error: Error) => console.error("Could not save:", error.message));
    return this.queue;
  }
}
