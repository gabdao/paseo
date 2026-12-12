import { access, lstat, mkdir, readdir, stat, symlink, writeFile } from "node:fs/promises";
import path from "node:path";

// The folder a user's project (a group of repositories) is worked in, made by project-home.ts:
// a link to each of its repositories, the developer's own checkouts, and a short note agents
// read. The project's conversation works there, directly in those repositories.

/** A repository of the project, and its folder's name in the project's folder. */
export interface ProjectRepository {
  /** Its own checkout. */
  rootPath: string;
  /** Its folder in the project's folder, unique among the project's repositories. */
  name: string;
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
 * Makes or completes a project's own folder: a link to each of its repositories (what is already
 * there is left as it is), and the short note Claude Code (CLAUDE.md) and other agents
 * (AGENTS.md) read on their own, saying what the folder holds and where the project's tickets are.
 */
export async function prepareProjectFolder(input: {
  folder: string;
  projectName: string;
  repositories: readonly ProjectRepository[];
}): Promise<void> {
  await mkdir(input.folder, { recursive: true });
  for (const repository of input.repositories) {
    const target = path.join(input.folder, repository.name);
    if (!(await exists(target))) await symlink(repository.rootPath, target, "dir");
  }
  const note = [
    `# ${input.projectName}`,
    "",
    `This folder is the project ${input.projectName}. Each folder here links to one of its repositories, the developer's own checkout: ${input.repositories.map((repository) => `${repository.name}/`).join(", ")}. Work happens in them directly.`,
    "",
    "The project's tickets are kept by Paseo: list_tickets, create_ticket and update_ticket read and change them.",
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
 * The git checkouts directly inside `folder` (linked repositories and checkouts alike), by name.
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

async function exists(target: string): Promise<boolean> {
  try {
    await lstat(target);
    return true;
  } catch {
    return false;
  }
}
