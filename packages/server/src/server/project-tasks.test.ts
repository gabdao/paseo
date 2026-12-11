import { execFileSync } from "node:child_process";
import {
  lstatSync,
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
  prepareTaskFolder,
  projectFolderName,
  taskBrief,
  taskRepositoryNames,
  taskSlug,
} from "./project-tasks.js";

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "paseo-tasks-")));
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

describe("project tasks", () => {
  it("names a task from its ticket, plainly and stably", () => {
    expect(taskSlug("Export CSV : écran d'analyse !", "tkt_0123456789abcdef")).toBe(
      "export-csv-ecran-d-analyse-012345",
    );
    expect(taskSlug("!!!", "tkt_abcdef0123")).toBe("ticket-abcdef");
  });

  it("gives repositories sharing a folder name distinct folders", () => {
    expect(taskRepositoryNames(["/a/api", "/b/api", "/c/web"])).toEqual(["api", "api-2", "web"]);
  });

  it("cuts a worktree for each repository the task changes and links the others", async () => {
    const api = repository("api");
    const web = repository("web");
    const repositories = [
      { rootPath: api, name: "api", changes: true },
      { rootPath: web, name: "web", changes: false },
    ];
    const folder = path.join(root, "home", "Predicta", "tickets", "export-csv-012345");
    const task = await prepareTaskFolder({ folder, slug: "export-csv-012345", repositories });
    expect(task.path).toBe(folder);
    expect(task.branch).toBe("paseo/export-csv-012345");
    const branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
      cwd: path.join(task.path, "api"),
    })
      .toString()
      .trim();
    expect(branch).toBe("paseo/export-csv-012345");
    expect(lstatSync(path.join(task.path, "web")).isSymbolicLink()).toBe(true);
    expect(readlinkSync(path.join(task.path, "web"))).toBe(web);

    // Starting the ticket again keeps what is there and adds what is new.
    const again = await prepareTaskFolder({
      folder,
      slug: "export-csv-012345",
      repositories: [repositories[0]!, { ...repositories[1]!, changes: true }],
    });
    expect(again.path).toBe(task.path);
    expect(lstatSync(path.join(task.path, "web")).isSymbolicLink()).toBe(true);

    // The task's folder lists both repositories, worktree and link; a checkout lists none.
    expect(await folderRepositories(task.path)).toEqual([
      { name: "api", path: path.join(task.path, "api") },
      { name: "web", path: path.join(task.path, "web") },
    ]);
    expect(await folderRepositories(api)).toEqual([]);
  });

  it("briefs the conversation with the ticket and where its work goes", () => {
    const brief = taskBrief({
      title: "Export CSV",
      description: "Export the predictions.",
      labels: ["backend"],
      folder: "/t",
      branch: "paseo/export",
      repositories: [
        { rootPath: "/r/api", name: "api", changes: true },
        { rootPath: "/r/web", name: "web", changes: false },
      ],
    });
    expect(brief).toContain("Export the predictions.");
    expect(brief).toContain("api/: worktrees on the branch paseo/export");
    expect(brief).toContain("web/: links to the developer's own checkouts");
    expect(brief).toContain("open a pull request for each repository you changed");
  });

  it("gives a project its own folder: every repository linked, and a note agents read", async () => {
    const docs = repository("docs");
    const folder = path.join(root, "home", "Docs project");
    await prepareProjectFolder({
      folder,
      projectName: "Predicta",
      repositories: [{ rootPath: docs, name: "docs" }],
    });
    expect(readlinkSync(path.join(folder, "docs"))).toBe(docs);
    const note = readFileSync(path.join(folder, "CLAUDE.md"), "utf8");
    expect(note).toContain("This folder is the project Predicta");
    expect(note).toContain("list_tickets, create_ticket, update_ticket and start_ticket");
    expect(readFileSync(path.join(folder, "AGENTS.md"), "utf8")).toBe(note);
  });

  it("names a project's folder after it, without what a path can't hold", () => {
    expect(projectFolderName("Predicta")).toBe("Predicta");
    expect(projectFolderName("Client/Site: v2")).toBe("Client-Site- v2");
    expect(projectFolderName("..")).toBe("project");
  });
});
