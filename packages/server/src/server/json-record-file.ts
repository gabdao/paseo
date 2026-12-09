import { promises as fs } from "node:fs";
import path from "node:path";
import type { z } from "zod";
import { writeJsonFileAtomic } from "./atomic-file.js";

// A small JSON array of records on disk, read once and rewritten whole on each change. Changes
// queue one behind the other, so two sessions writing at once never lose each other's record.

/** One JSON file of records, keyed by `idOf`. */
export class JsonRecordFile<T> {
  private records: Map<string, T> | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly filePath: string,
    private readonly schema: z.ZodType<T>,
    private readonly idOf: (record: T) => string,
  ) {}

  /** Every record, in the order they were first written. */
  async list(): Promise<T[]> {
    return [...(await this.load()).values()];
  }

  async get(id: string): Promise<T | null> {
    return (await this.load()).get(id) ?? null;
  }

  /** Applies `change` to a copy of the records, writes it, and answers what `change` answered. */
  mutate<R>(change: (records: Map<string, T>) => R): Promise<R> {
    const run = this.queue
      .catch(() => undefined)
      .then(async () => {
        const draft = new Map(await this.load());
        const result = change(draft);
        await fs.mkdir(path.dirname(this.filePath), { recursive: true });
        await writeJsonFileAtomic(this.filePath, [...draft.values()]);
        this.records = draft;
        return result;
      });
    this.queue = run;
    return run;
  }

  private async load(): Promise<Map<string, T>> {
    if (this.records) return this.records;
    let raw: unknown = [];
    try {
      raw = JSON.parse(await fs.readFile(this.filePath, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    const records = (raw as unknown[]).map((record) => this.schema.parse(record));
    this.records = new Map(records.map((record) => [this.idOf(record), record]));
    return this.records;
  }
}

const files = new Map<string, unknown>();

/** One shared instance per file, so every session's writes queue together. */
export function sharedRecordFile<T>(filePath: string, make: () => T): T {
  let file = files.get(filePath) as T | undefined;
  if (!file) {
    file = make();
    files.set(filePath, file);
  }
  return file;
}
