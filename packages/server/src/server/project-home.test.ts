import { existsSync, mkdtempSync, readlinkSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { projectGroupStoreFor } from "./project-groups.js";
import { ensureProjectHome, ticketFolder } from "./project-home.js";
import { createPersistedProjectRecord } from "./workspace-registry.js";

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "paseo-home-")));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const repo = (projectId: string, name: string, groupId: string | null) =>
  createPersistedProjectRecord({
    projectId,
    rootPath: path.join(root, "repos", name),
    kind: "git",
    displayName: name,
    groupId,
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
  });

describe("a project's folder", () => {
  it("is named after the project, keeps its place on a rename, and links each repository", async () => {
    const home = path.join(root, "paseo");
    const store = projectGroupStoreFor(home);
    const group = (await store.save({ name: "Predicta" }))!;
    const projects = [repo("prj_web", "web", group.groupId), repo("prj_other", "other", null)];

    const first = await ensureProjectHome({ paseoHome: home, group, projects });
    expect(first.folder).toBe(path.join(home, "project-folders", "Predicta"));
    expect(first.repositories.map((repository) => repository.name)).toEqual(["web"]);
    expect(readlinkSync(path.join(first.folder, "web"))).toBe(path.join(root, "repos", "web"));
    expect(ticketFolder(first, "fix-1")).toBe(path.join(first.folder, "tickets", "fix-1"));

    const renamed = (await store.save({ groupId: group.groupId, name: "Predicta 2" }))!;
    expect((await ensureProjectHome({ paseoHome: home, group: renamed, projects })).folder).toBe(
      first.folder,
    );

    const twin = (await store.save({ name: "Predicta" }))!;
    const second = await ensureProjectHome({ paseoHome: home, group: twin, projects });
    expect(second.folder).not.toBe(first.folder);
    expect(path.basename(second.folder)).toMatch(/^Predicta-/);
    expect(existsSync(path.join(second.folder, "CLAUDE.md"))).toBe(true);
  });
});
