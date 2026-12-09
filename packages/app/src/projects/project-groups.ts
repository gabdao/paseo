import { useCallback, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useFetchQueries } from "@/data/query";
import type { ProjectGroup } from "@getpaseo/protocol/messages";
import { getHostRuntimeStore, useHosts } from "@/runtime/host-runtime";
import { projectGroupKey } from "@/projects/workspace-structure";
import { compareNames } from "@/utils/collation";

// Projects as the user means them: named groups of repositories, kept by each host's daemon
// (project-groups.json). Paseo's own "project" is one repository; a group gathers several.

/** One host's project group, ready for the sidebar. */
export interface ProjectGroupView {
  /** projectGroupKey(serverId, groupId): unique across hosts. */
  key: string;
  serverId: string;
  groupId: string;
  name: string;
}

const queryKey = (serverId: string) => ["projectGroups", serverId] as const;

/** Every connected host's project groups, by name. */
export function useProjectGroups(): ProjectGroupView[] {
  const serverIds = useHosts().map((host) => host.serverId);
  const results = useFetchQueries<ProjectGroup[]>(
    serverIds.map((serverId) => ({
      queryKey: queryKey(serverId),
      dataShape: "list" as const,
      queryFn: async (): Promise<ProjectGroup[]> => {
        const client = getHostRuntimeStore().getClient(serverId);
        // Fails until the host connects, so the query retries rather than caching nothing.
        if (!client) throw new Error("This host isn't connected");
        return client.listProjectGroups();
      },
      staleTimeMs: 30_000,
      retry: true,
      retryDelay: 2_000,
    })),
  );
  return useMemo(
    () =>
      results
        .flatMap((result, index) =>
          (result.data ?? []).map((group) => toView(serverIds[index]!, group)),
        )
        .sort((a, b) => compareNames(a.name, b.name)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [results.map((result) => result.dataUpdatedAt).join(), serverIds.join()],
  );
}

function toView(serverId: string, group: ProjectGroup): ProjectGroupView {
  return {
    key: projectGroupKey(serverId, group.groupId),
    serverId,
    groupId: group.groupId,
    name: group.name,
  };
}

/** The changes a project group can go through; each refreshes the host's list once done. */
export function useProjectGroupActions() {
  const queryClient = useQueryClient();
  const run = useCallback(
    async <T>(
      serverId: string,
      change: (client: NonNullable<ReturnType<typeof clientOf>>) => Promise<T>,
    ) => {
      const client = clientOf(serverId);
      if (!client) throw new Error("This host isn't connected");
      try {
        return await change(client);
      } finally {
        await queryClient.invalidateQueries({ queryKey: queryKey(serverId) });
      }
    },
    [queryClient],
  );
  return useMemo(
    () => ({
      create: (serverId: string, name: string) =>
        run(serverId, (client) => client.saveProjectGroup({ name })),
      rename: (group: ProjectGroupView, name: string) =>
        run(group.serverId, (client) => client.saveProjectGroup({ groupId: group.groupId, name })),
      remove: (group: ProjectGroupView) =>
        run(group.serverId, (client) => client.deleteProjectGroup(group.groupId)),
      /** Puts the repository `projectId` of `serverId` in `group`, or out of its group with null. */
      move: (serverId: string, projectId: string, group: ProjectGroupView | null) =>
        run(serverId, (client) => client.setProjectGroup(projectId, group?.groupId ?? null)),
    }),
    [run],
  );
}

function clientOf(serverId: string) {
  return getHostRuntimeStore().getClient(serverId);
}
