import { access } from "node:fs/promises";
import path from "node:path";
import { projectGroupStoreFor, type ProjectGroupRecord } from "./project-groups.js";
import {
  prepareProjectFolder,
  projectFolderName,
  taskRepositoryNames,
  type TaskRepository,
} from "./project-tasks.js";
import type { PersistedProjectRecord } from "./workspace-registry.js";

// Where a project (a group of repositories) is worked: $PASEO_HOME/project-folders/<its name>/,
// made the first time it's needed and remembered on the group, so renaming the project keeps the
// folder its conversations already work in. A second project with the same name gets a suffix.

export interface ProjectHome {
  folder: string;
  /** The project's repositories as its folders name them, in that order. */
  repositories: Omit<TaskRepository, "changes">[];
  /** The repository records, in the same order. */
  members: PersistedProjectRecord[];
}

/** The project's folder, made or completed, with a link for each of its repositories. */
export async function ensureProjectHome(input: {
  paseoHome: string;
  group: ProjectGroupRecord;
  projects: readonly PersistedProjectRecord[];
}): Promise<ProjectHome> {
  const store = projectGroupStoreFor(input.paseoHome);
  const members = input.projects
    .filter((project) => project.groupId === input.group.groupId && !project.archivedAt)
    .sort((a, b) => displayName(a).localeCompare(displayName(b)));
  const names = taskRepositoryNames(members.map((project) => project.rootPath));
  const repositories = members.map((project, index) => ({
    rootPath: project.rootPath,
    name: names[index]!,
  }));
  let folder = input.group.homePath;
  if (!folder) {
    folder = await freeFolder(input.paseoHome, input.group, await store.list());
    await store.setHomePath(input.group.groupId, folder);
  }
  await prepareProjectFolder({ folder, projectName: input.group.name, repositories });
  return { folder, repositories, members };
}

/** The folder a ticket of the project is worked in. */
export function ticketFolder(home: ProjectHome, slug: string): string {
  return path.join(home.folder, "tickets", slug);
}

async function freeFolder(
  paseoHome: string,
  group: ProjectGroupRecord,
  groups: readonly ProjectGroupRecord[],
): Promise<string> {
  const root = path.join(paseoHome, "project-folders");
  const taken = new Set(
    groups.flatMap((other) =>
      other.groupId !== group.groupId && other.homePath ? [other.homePath] : [],
    ),
  );
  const base = projectFolderName(group.name);
  const suffix = group.groupId.replace(/^grp_/, "").slice(0, 4);
  for (const name of [base, `${base}-${suffix}`, `${base}-${group.groupId}`]) {
    const candidate = path.join(root, name);
    if (!taken.has(candidate) && !(await exists(candidate))) return candidate;
  }
  return path.join(root, group.groupId);
}

async function exists(target: string): Promise<boolean> {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

function displayName(project: PersistedProjectRecord): string {
  return project.customName ?? project.displayName;
}
