import { randomBytes } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import { JsonRecordFile, sharedRecordFile } from "./json-record-file.js";

// The host's project groups (the user's projects): named sets of repositories worked on
// together, each with its tickets. Groups live in $PASEO_HOME/projects/project-groups.json and
// tickets in project-tickets.json; a repository names its group through the `groupId` of its own
// record, so deleting a group here leaves the repositories' ids to clear.

/** A ticket label: a name, and the hue (0–359) of its colour. */
const ProjectLabelSchema = z.object({ name: z.string(), hue: z.number() });

export type ProjectLabel = z.infer<typeof ProjectLabelSchema>;

const ProjectGroupRecordSchema = z.object({
  groupId: z.string(),
  name: z.string(),
  // The sidebar folder the project sits in; null at the top level. A folder is only a name.
  folder: z.string().nullable().default(null),
  // The project's own folder (project-home.ts), set the first time it is made so a rename keeps it.
  homePath: z.string().nullable().default(null),
  // The labels the project's tickets can carry, in the order they were first used.
  labels: z.array(ProjectLabelSchema).default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type ProjectGroupRecord = z.infer<typeof ProjectGroupRecordSchema>;

export const PROJECT_TICKET_STATUSES = ["todo", "in_progress", "done"] as const;

const ProjectTicketRecordSchema = z.object({
  ticketId: z.string(),
  groupId: z.string(),
  title: z.string(),
  description: z.string(),
  status: z.enum(PROJECT_TICKET_STATUSES),
  // Names from the project's labels.
  labels: z.array(z.string()).default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type ProjectTicketRecord = z.infer<typeof ProjectTicketRecordSchema>;

/** One host's projects and their tickets. */
export class ProjectGroupStore {
  private readonly groups: JsonRecordFile<ProjectGroupRecord>;
  private readonly tickets: JsonRecordFile<ProjectTicketRecord>;

  constructor(directory: string) {
    this.groups = new JsonRecordFile(
      path.join(directory, "project-groups.json"),
      ProjectGroupRecordSchema,
      (group) => group.groupId,
    );
    this.tickets = new JsonRecordFile(
      path.join(directory, "project-tickets.json"),
      ProjectTicketRecordSchema,
      (ticket) => ticket.ticketId,
    );
  }

  async list(): Promise<ProjectGroupRecord[]> {
    return (await this.groups.list()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  get(groupId: string): Promise<ProjectGroupRecord | null> {
    return this.groups.get(groupId);
  }

  /**
   * Makes a group, or renames the one `groupId` names and, when `folder` is given, moves it to
   * that folder (null: the top level). Null when that group is gone.
   */
  save(input: {
    groupId?: string;
    name: string;
    folder?: string | null;
  }): Promise<ProjectGroupRecord | null> {
    const name = input.name.trim();
    if (!name) return Promise.reject(new Error("A project needs a name"));
    const folder = input.folder === undefined ? undefined : input.folder?.trim() || null;
    return this.groups.mutate((records) => {
      const now = new Date().toISOString();
      const existing = input.groupId ? records.get(input.groupId) : undefined;
      if (input.groupId && !existing) return null;
      const record: ProjectGroupRecord = existing
        ? {
            ...existing,
            name,
            folder: folder === undefined ? existing.folder : folder,
            updatedAt: now,
          }
        : {
            groupId: newId("grp"),
            name,
            folder: folder ?? null,
            homePath: null,
            labels: [],
            createdAt: now,
            updatedAt: now,
          };
      records.set(record.groupId, record);
      return record;
    });
  }

  /** Records where a group's own folder is. */
  setHomePath(groupId: string, homePath: string): Promise<void> {
    return this.groups.mutate((records) => {
      const group = records.get(groupId);
      if (group) records.set(groupId, { ...group, homePath });
    });
  }

  /** Removes a group and its tickets. False when there was none. */
  async delete(groupId: string): Promise<boolean> {
    await this.tickets.mutate((records) => {
      for (const [id, ticket] of records) if (ticket.groupId === groupId) records.delete(id);
    });
    return this.groups.mutate((records) => records.delete(groupId));
  }

  /** A project's tickets, oldest first. */
  async listTickets(groupId: string): Promise<ProjectTicketRecord[]> {
    return (await this.tickets.list())
      .filter((ticket) => ticket.groupId === groupId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  getTicket(ticketId: string): Promise<ProjectTicketRecord | null> {
    return this.tickets.get(ticketId);
  }

  /**
   * Makes a ticket in a project, or changes the one `ticketId` names. Null when the project or
   * the ticket is gone.
   */
  async saveTicket(input: {
    ticketId?: string;
    groupId: string;
    title: string;
    description: string;
    status: ProjectTicketRecord["status"];
    labels?: readonly string[];
  }): Promise<ProjectTicketRecord | null> {
    const title = input.title.trim();
    if (!title) throw new Error("A ticket needs a title");
    if (!(await this.groups.get(input.groupId))) return null;
    const labels = input.labels ? normalizeLabels(input.labels) : undefined;
    if (labels) await this.addLabels(input.groupId, labels);
    return this.tickets.mutate((records) => {
      const now = new Date().toISOString();
      const existing = input.ticketId ? records.get(input.ticketId) : undefined;
      if (input.ticketId && (!existing || existing.groupId !== input.groupId)) return null;
      const fields = {
        title,
        description: input.description.trim(),
        status: input.status,
        labels: labels ?? existing?.labels ?? [],
      };
      const record: ProjectTicketRecord = existing
        ? { ...existing, ...fields, updatedAt: now }
        : {
            ticketId: newId("tkt"),
            groupId: input.groupId,
            ...fields,
            createdAt: now,
            updatedAt: now,
          };
      records.set(record.ticketId, record);
      return record;
    });
  }

  /** Adds to a project's labels the names it doesn't have yet, each with a colour of its own. */
  private addLabels(groupId: string, names: readonly string[]): Promise<void> {
    return this.groups.mutate((records) => {
      const group = records.get(groupId);
      if (!group) return;
      const known = new Set(group.labels.map((label) => label.name.toLowerCase()));
      const added = names
        .filter((name) => !known.has(name.toLowerCase()))
        .map((name) => ({ name, hue: hueFor(name) }));
      if (added.length > 0) records.set(groupId, { ...group, labels: [...group.labels, ...added] });
    });
  }

  /** Removes a ticket. False when there was none. */
  deleteTicket(ticketId: string): Promise<boolean> {
    return this.tickets.mutate((records) => records.delete(ticketId));
  }
}

/** Trimmed, without empty names, and each name once whatever its case. */
export function normalizeLabels(names: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of names) {
    const name = raw.trim();
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  return out;
}

/** A hue for a new label, stable for its name, among twelve evenly spaced ones. */
export function hueFor(name: string): number {
  let hash = 0;
  for (const char of name.toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return (hash % 12) * 30;
}

function newId(prefix: string): string {
  return `${prefix}_${randomBytes(8).toString("hex")}`;
}

/** The one store for a Paseo home, shared by every session so their writes queue together. */
export function projectGroupStoreFor(paseoHome: string): ProjectGroupStore {
  const directory = path.join(paseoHome, "projects");
  return sharedRecordFile(directory, () => new ProjectGroupStore(directory));
}
