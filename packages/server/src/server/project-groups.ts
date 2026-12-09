import { randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { writeJsonFileAtomic } from "./atomic-file.js";

// The host's project groups: named sets of projects (repositories) the user works on together.
// A group lives in $PASEO_HOME/projects/project-groups.json; a project names its group through
// the `groupId` of its own record, so deleting a group here leaves the projects' ids to clear.

const ProjectGroupRecordSchema = z.object({
  groupId: z.string(),
  name: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type ProjectGroupRecord = z.infer<typeof ProjectGroupRecordSchema>;

/** Reads and writes one host's project groups, one change at a time. */
export class ProjectGroupStore {
  private records: Map<string, ProjectGroupRecord> | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  async list(): Promise<ProjectGroupRecord[]> {
    const records = await this.load();
    return [...records.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async get(groupId: string): Promise<ProjectGroupRecord | null> {
    return (await this.load()).get(groupId) ?? null;
  }

  /** Makes a group, or renames the one `groupId` names. Null when that group is gone. */
  save(input: { groupId?: string; name: string }): Promise<ProjectGroupRecord | null> {
    const name = input.name.trim();
    if (!name) return Promise.reject(new Error("A project needs a name"));
    return this.mutate((records) => {
      const now = new Date().toISOString();
      const existing = input.groupId ? records.get(input.groupId) : undefined;
      if (input.groupId && !existing) return null;
      const record: ProjectGroupRecord = existing
        ? { ...existing, name, updatedAt: now }
        : {
            groupId: `grp_${randomBytes(8).toString("hex")}`,
            name,
            createdAt: now,
            updatedAt: now,
          };
      records.set(record.groupId, record);
      return record;
    });
  }

  /** Removes a group. False when there was none. */
  delete(groupId: string): Promise<boolean> {
    return this.mutate((records) => records.delete(groupId));
  }

  private mutate<T>(change: (records: Map<string, ProjectGroupRecord>) => T): Promise<T> {
    const run = this.queue
      .catch(() => undefined)
      .then(async () => {
        const records = await this.load();
        const draft = new Map(records);
        const result = change(draft);
        await fs.mkdir(path.dirname(this.filePath), { recursive: true });
        await writeJsonFileAtomic(this.filePath, [...draft.values()]);
        this.records = draft;
        return result;
      });
    this.queue = run;
    return run;
  }

  private async load(): Promise<Map<string, ProjectGroupRecord>> {
    if (this.records) return this.records;
    let raw: unknown = [];
    try {
      raw = JSON.parse(await fs.readFile(this.filePath, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    const records = z.array(ProjectGroupRecordSchema).parse(raw);
    this.records = new Map(records.map((record) => [record.groupId, record]));
    return this.records;
  }
}

const stores = new Map<string, ProjectGroupStore>();

/** The one store for a Paseo home, shared by every session so their writes queue together. */
export function projectGroupStoreFor(paseoHome: string): ProjectGroupStore {
  const filePath = path.join(paseoHome, "projects", "project-groups.json");
  let store = stores.get(filePath);
  if (!store) {
    store = new ProjectGroupStore(filePath);
    stores.set(filePath, store);
  }
  return store;
}
