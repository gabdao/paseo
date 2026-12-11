import { access, lstat, mkdir, readdir, stat, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { runGitCommand } from "../utils/run-git-command.js";

// The folders the user's projects (groups of repositories) are worked in. A project's folder
// (project-home.ts) links each of its repositories and holds a short note agents read; a ticket's
// folder, under the project's `tickets/`, holds a git worktree on the ticket's branch for each
// repository the work changes and a link to each other one, there to be read. One conversation
// works in a folder and so sees the whole project.

/** A repository of the project, by its folder name in the task, and whether the task changes it. */
export interface TaskRepository {
  /** Its own checkout. */
  rootPath: string;
  /** Its folder in the task, unique among the project's repositories. */
  name: string;
  changes: boolean;
}

export interface PreparedTask {
  path: string;
  branch: string;
}

/** A short, path-safe slug from a ticket's title and id, stable for the ticket. */
export function taskSlug(title: string, ticketId: string): string {
  const words = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  const suffix = ticketId.replace(/^tkt_/, "").slice(0, 6);
  return words ? `${words}-${suffix}` : `ticket-${suffix}`;
}

/** Folder names for the repositories: their own folder's name, numbered where two share one. */
export function taskRepositoryNames(rootPaths: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return rootPaths.map((rootPath) => {
    const base = path.basename(rootPath) || "repository";
    const count = (seen.get(base.toLowerCase()) ?? 0) + 1;
    seen.set(base.toLowerCase(), count);
    return count === 1 ? base : `${base}-${count}`;
  });
}

/**
 * Makes the task's folder, or completes it when the ticket was started before: a worktree on
 * `paseo/<slug>` for each repository the task changes (the branch is made from the checkout's
 * current commit, or reused when it exists), and a link for each other one. What is already
 * there is left as it is.
 */
export async function prepareTaskFolder(input: {
  /** Where the task's folder goes: the project folder's tickets/<slug>. */
  folder: string;
  slug: string;
  repositories: readonly TaskRepository[];
}): Promise<PreparedTask> {
  const folder = input.folder;
  const branch = `paseo/${input.slug}`;
  await mkdir(folder, { recursive: true });
  for (const repository of input.repositories) {
    const target = path.join(folder, repository.name);
    if (await exists(target)) continue;
    if (!repository.changes) {
      await symlink(repository.rootPath, target, "dir");
      continue;
    }
    const known = await runGitCommand(
      ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`],
      {
        cwd: repository.rootPath,
        acceptExitCodes: [0, 1],
      },
    );
    const args =
      known.exitCode === 0
        ? ["worktree", "add", target, branch]
        : ["worktree", "add", "-b", branch, target];
    await runGitCommand(args, { cwd: repository.rootPath, timeout: 120_000 });
  }
  return { path: folder, branch };
}

async function exists(target: string): Promise<boolean> {
  try {
    await lstat(target);
    return true;
  } catch {
    return false;
  }
}

/** The first message of the task's conversation: the ticket, and where its work lives. */
export function taskBrief(input: {
  title: string;
  description: string;
  labels: readonly string[];
  folder: string;
  branch: string;
  repositories: readonly TaskRepository[];
}): string {
  const changed = input.repositories.filter((repository) => repository.changes);
  const others = input.repositories.filter((repository) => !repository.changes);
  const lines = [input.title];
  if (input.description.trim()) lines.push("", input.description.trim());
  if (input.labels.length > 0) lines.push("", `Labels: ${input.labels.join(", ")}`);
  lines.push(
    "",
    `This ticket is worked in ${input.folder}.`,
    `- ${changed.map((repository) => `${repository.name}/`).join(", ")}: worktrees on the branch ${input.branch}, for this ticket's changes.`,
  );
  if (others.length > 0) {
    lines.push(
      `- ${others.map((repository) => `${repository.name}/`).join(", ")}: links to the developer's own checkouts of the project's other repositories, there to be read; changes there would land in those checkouts.`,
    );
  }
  lines.push("", "When the work is done, open a pull request for each repository you changed.");
  return lines.join("\n");
}

/**
 * Makes or completes a project's own folder: a link to each of its repositories, and the short
 * note Claude Code (CLAUDE.md) and other agents (AGENTS.md) read on their own, saying what the
 * folder holds and where the project's tickets are.
 */
export async function prepareProjectFolder(input: {
  folder: string;
  projectName: string;
  repositories: readonly Omit<TaskRepository, "changes">[];
}): Promise<void> {
  await prepareTaskFolder({
    folder: input.folder,
    slug: "project",
    repositories: input.repositories.map((repository) => ({ ...repository, changes: false })),
  });
  const note = [
    `# ${input.projectName}`,
    "",
    `This folder is the project ${input.projectName}. Each folder here links to one of its repositories, the developer's own checkout: ${input.repositories.map((repository) => `${repository.name}/`).join(", ")}.`,
    "",
    "The project's tickets are kept by Paseo: list_tickets, create_ticket, update_ticket and start_ticket read and change them. start_ticket gives a ticket its own folder under tickets/, with worktrees for the repositories it changes; that is where its code changes go.",
    "",
  ].join("\n");
  await writeFile(path.join(input.folder, "CLAUDE.md"), note);
  await writeFile(path.join(input.folder, "AGENTS.md"), note);
}

/** A folder name from a project's name: readable, without what a path can't hold. */
export function projectFolderName(name: string): string {
  const cleaned = Array.from(name, (char) =>
    char.charCodeAt(0) < 32 || FORBIDDEN_IN_NAMES.has(char) ? "-" : char,
  )
    .join("")
    .replace(/-{2,}/g, "-")
    .replace(/^[.\s-]+|[.\s]+$/g, "")
    .trim();
  return cleaned || "project";
}

const FORBIDDEN_IN_NAMES = new Set(["/", "\\", ":", "*", "?", '"', "<", ">", "|"]);

/**
 * The git checkouts directly inside `folder` (worktrees and linked repositories alike), by name.
 * Empty when `folder` is a checkout itself: its own changes are the ones to show.
 */
export async function folderRepositories(
  folder: string,
): Promise<{ name: string; path: string }[]> {
  if (await exists(path.join(folder, ".git"))) return [];
  const entries = await readdir(folder, { withFileTypes: true });
  const found = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
      .map(async (entry) => {
        const target = path.join(folder, entry.name);
        const isFolder = await stat(target).then(
          (stats) => stats.isDirectory(),
          () => false,
        );
        if (!isFolder) return null;
        const isCheckout = await access(path.join(target, ".git")).then(
          () => true,
          () => false,
        );
        return isCheckout ? { name: entry.name, path: target } : null;
      }),
  );
  return found
    .filter((repository): repository is { name: string; path: string } => repository !== null)
    .sort((a, b) => a.name.localeCompare(b.name));
}
