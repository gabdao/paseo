// How the sidebar sorts repositories into the user's projects (project groups, see
// projects/project-groups.ts): each group's repositories under its header, in sidebar order,
// and every repository in no group, or in a group this client can't see, left for the list below.

/** The key a project's folded state is stored under, beside the repositories' own keys. */
export function groupCollapseKey(groupKey: string): string {
  return JSON.stringify(["group", groupKey]);
}

/** Splits `projects` (in sidebar order) between the groups `groupKeys` names and the rest. */
export function splitProjectsByGroup<T extends { groupKey?: string | null }>(
  projects: readonly T[],
  groupKeys: readonly string[],
): { byGroup: Map<string, T[]>; ungrouped: T[] } {
  const byGroup = new Map<string, T[]>(groupKeys.map((key) => [key, []]));
  const ungrouped: T[] = [];
  for (const project of projects) {
    const members = project.groupKey ? byGroup.get(project.groupKey) : undefined;
    if (members) members.push(project);
    else ungrouped.push(project);
  }
  return { byGroup, ungrouped };
}

/** The projects in each sidebar folder, folders by name, and those in none, kept in order. */
export function splitGroupsByFolder<T extends { folder: string | null }>(
  groups: readonly T[],
): { folders: { name: string; groups: T[] }[]; loose: T[] } {
  const byFolder = new Map<string, T[]>();
  const loose: T[] = [];
  for (const group of groups) {
    if (!group.folder) loose.push(group);
    else byFolder.set(group.folder, [...(byFolder.get(group.folder) ?? []), group]);
  }
  const folders = [...byFolder.entries()]
    .map(([name, members]) => ({ name, groups: members }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  return { folders, loose };
}

/** The key a folder's folded state is stored under, apart from projects' and repositories'. */
export function folderCollapseKey(folder: string): string {
  return JSON.stringify(["folder", folder]);
}
