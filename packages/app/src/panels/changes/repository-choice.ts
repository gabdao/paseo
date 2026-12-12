import { useCallback, useSyncExternalStore } from "react";
import { useFetchQuery } from "@/data/query";
import { getHostRuntimeStore } from "@/runtime/host-runtime";

// The Changes panel in a folder holding several repositories (a project's or a ticket's folder):
// which repositories it holds, and which one the workspace's Changes panels show, shared so that
// a diff opened from the list shows the same repository.

export interface FolderRepository {
  name: string;
  path: string;
}

const EMPTY: FolderRepository[] = [];

/** The repositories directly inside `cwd`; empty when `cwd` is a repository itself. */
export function useFolderRepositories(serverId: string, cwd: string | null): FolderRepository[] {
  const result = useFetchQuery<FolderRepository[]>({
    queryKey: ["folderRepositories", serverId, cwd],
    dataShape: "list",
    enabled: Boolean(cwd),
    queryFn: async () => {
      const client = getHostRuntimeStore().getClient(serverId);
      if (!client || !cwd) return [];
      return client.listFolderRepositories(cwd);
    },
    staleTimeMs: 30_000,
  });
  return result.data ?? EMPTY;
}

const chosen = new Map<string, string>();
const listeners = new Set<() => void>();

/** The repository the workspace's Changes panels show, by name, and a way to change it. */
export function useChosenRepository(workspaceKey: string): [string | null, (name: string) => void] {
  const name = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => chosen.get(workspaceKey) ?? null,
  );
  const choose = useCallback(
    (next: string) => {
      chosen.set(workspaceKey, next);
      for (const listener of listeners) listener();
    },
    [workspaceKey],
  );
  return [name, choose];
}

/**
 * Whether a workspace has changes to show: a checkout does, and so does a folder that holds
 * some (a project's or a ticket's), though it isn't one.
 */
export function useWorkspaceHasChanges(
  serverId: string,
  cwd: string | null,
  isGitCheckout: boolean,
): boolean {
  return useFolderRepositories(serverId, cwd).length > 0 || isGitCheckout;
}
