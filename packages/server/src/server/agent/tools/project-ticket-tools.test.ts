import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { projectGroupStoreFor } from "../../project-groups.js";
import { createPersistedProjectRecord } from "../../workspace-registry.js";
import { registerProjectTicketTools } from "./project-ticket-tools.js";
import type { PaseoToolResult } from "./types.js";

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "paseo-ticket-tools-")));
const home = path.join(root, "home");
afterAll(() => rmSync(root, { recursive: true, force: true }));

function repository(name: string): string {
  const dir = path.join(root, "repos", name);
  execFileSync("git", ["init", "-q", "-b", "main", dir]);
  writeFileSync(path.join(dir, "README.md"), `# ${name}\n`);
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=T", ...args], {
      cwd: dir,
    });
  git("add", ".");
  git("commit", "-q", "-m", "init");
  return dir;
}

let groupId = "";
let otherGroupId = "";
const project = (projectId: string, rootPath: string, group: string | null) =>
  createPersistedProjectRecord({
    projectId,
    rootPath,
    kind: "git",
    displayName: path.basename(rootPath),
    groupId: group,
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
  });
const handlers = new Map<string, (input: never) => Promise<PaseoToolResult>>();
const created: Array<[string, string, string]> = [];
const call = async (name: string, input: unknown) =>
  (await handlers.get(name)!(input as never)).structuredContent as Record<string, unknown>;

beforeAll(async () => {
  const store = projectGroupStoreFor(home);
  groupId = (await store.save({ name: "Predicta" }))!.groupId;
  otherGroupId = (await store.save({ name: "Other" }))!.groupId;
  const projects = [
    project("prj_api", repository("api"), groupId),
    project("prj_web", repository("web"), groupId),
  ];
  registerProjectTicketTools({
    registerTool: (name, _config, handler) => handlers.set(name, handler),
    paseoHome: home,
    callerProject: async () => projects[0]!,
    listProjects: async () => projects,
    createDirectoryWorkspace: async (cwd, title, projectId) => {
      created.push([cwd, title, projectId]);
      return { workspaceId: "wks_0000000000000001" };
    },
  });
});

describe("project ticket tools", () => {
  it("creates, lists and updates the tickets of the caller's project", async () => {
    const { ticket } = (await call("create_ticket", {
      title: "Export CSV",
      description: "The predictions, as CSV.",
      labels: ["backend"],
    })) as { ticket: { ticketId: string } };
    await call("update_ticket", { ticketId: ticket.ticketId, status: "done" });
    const listed = await call("list_tickets", {});
    expect(listed).toMatchObject({
      project: "Predicta",
      labels: [{ name: "backend" }],
      tickets: [{ title: "Export CSV", status: "done", labels: ["backend"] }],
    });
    expect(await call("list_tickets", { status: "todo" })).toMatchObject({ tickets: [] });
  });

  it("refuses a ticket of another project", async () => {
    const elsewhere = await projectGroupStoreFor(home).saveTicket({
      groupId: otherGroupId,
      title: "Not ours",
      description: "",
      status: "todo",
    });
    await expect(
      call("update_ticket", { ticketId: elsewhere!.ticketId, status: "done" }),
    ).rejects.toThrow("isn't one of this project's tickets");
  });

  it("starts a ticket: a worktree for the named repository, a workspace, and the brief", async () => {
    const { ticket } = (await call("create_ticket", { title: "Fix login" })) as {
      ticket: { ticketId: string };
    };
    const started = await call("start_ticket", {
      ticketId: ticket.ticketId,
      repositories: ["web"],
    });
    expect(started).toMatchObject({ workspaceId: "wks_0000000000000001" });
    expect(String(started.brief)).toContain("web/: worktrees on the branch");
    expect(String(started.brief)).toContain("api/: links to the developer's own checkouts");
    expect(created.at(-1)).toEqual([started.path, "Fix login", "prj_web"]);
    expect(await call("list_tickets", { status: "in_progress" })).toMatchObject({
      tickets: [{ title: "Fix login" }],
    });
    await expect(
      call("start_ticket", { ticketId: ticket.ticketId, repositories: ["nope"] }),
    ).rejects.toThrow("Its repositories: api, web");
  });
});
