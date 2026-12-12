import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  folderRepositories,
  prepareProjectFolder,
  projectFolderName,
  taskRepositoryNames,
} from "./project-tasks.js";

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "paseo-tasks-")));
afterAll(() => rmSync(root, { recursive: true, force: true }));

function repository(name: string): string {
  const dir = path.join(root, "repos", name);
  execFileSync("git", ["init", "-q", "-b", "main", dir]);
  writeFileSync(path.join(dir, "README.md"), `# ${name}\n`);
  return dir;
}

describe("a project's folder", () => {
  it("gives repositories sharing a folder name distinct folders", () => {
    expect(taskRepositoryNames(["/a/api", "/b/api", "/c/web"])).toEqual(["api", "api-2", "web"]);
  });

  it("names a project's folder after it, without what a path can't hold", () => {
    expect(projectFolderName("Predicta")).toBe("Predicta");
    expect(projectFolderName("Client/Site: v2")).toBe("Client-Site- v2");
    expect(projectFolderName("..")).toBe("project");
  });

  it("links every repository, writes the note agents read, and lists its repositories", async () => {
    const api = repository("api");
    const web = repository("web");
    const folder = path.join(root, "home", "Predicta");
    const repositories = [
      { rootPath: api, name: "api" },
      { rootPath: web, name: "web" },
    ];
    await prepareProjectFolder({ folder, projectName: "Predicta", repositories });
    // Again, as when a repository joins: what is there stays.
    await prepareProjectFolder({ folder, projectName: "Predicta", repositories });

    expect(readlinkSync(path.join(folder, "api"))).toBe(api);
    const note = readFileSync(path.join(folder, "CLAUDE.md"), "utf8");
    expect(note).toContain("This folder is the project Predicta");
    expect(note).toContain("list_tickets, create_ticket and update_ticket");
    expect(readFileSync(path.join(folder, "AGENTS.md"), "utf8")).toBe(note);
    expect(await folderRepositories(folder)).toEqual([
      { name: "api", path: path.join(folder, "api") },
      { name: "web", path: path.join(folder, "web") },
    ]);
    expect(await folderRepositories(api)).toEqual([]);
  });
});
