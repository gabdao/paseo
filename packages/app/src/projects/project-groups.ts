import { useCallback, useMemo } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useFetchQueries, useFetchQuery } from "@/data/query";
import type {
  ProjectGroup,
  ProjectLabel,
  ProjectTicket,
  ProjectTicketStatus,
} from "@getpaseo/protocol/messages";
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
  /** The sidebar folder it sits in; null at the top level. */
  folder: string | null;
  /** The labels its tickets can carry, each with the hue of its colour. */
  labels: ProjectLabel[];
}

const queryKey = (serverId: string) => ["projectGroups", serverId] as const;
const ticketsKey = (serverId: string, groupId: string) =>
  ["projectTickets", serverId, groupId] as const;

/** Marks a host's project groups stale, so every list of them reads them again. */
export function invalidateProjectGroups(queryClient: QueryClient, serverId: string): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: queryKey(serverId) });
}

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
    folder: group.folder ?? null,
    labels: group.labels ?? [],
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
      /** Moves a project to a sidebar folder, or to the top level with null. */
      setFolder: (group: ProjectGroupView, folder: string | null) =>
        run(group.serverId, (client) =>
          client.saveProjectGroup({ groupId: group.groupId, name: group.name, folder }),
        ),
      /** Renames a folder by moving every project in it, or empties it with null. */
      renameFolder: async (
        groups: readonly ProjectGroupView[],
        folder: string,
        next: string | null,
      ) => {
        for (const group of groups.filter((item) => item.folder === folder)) {
          await run(group.serverId, (client) =>
            client.saveProjectGroup({ groupId: group.groupId, name: group.name, folder: next }),
          );
        }
      },
      remove: (group: ProjectGroupView) =>
        run(group.serverId, (client) => client.deleteProjectGroup(group.groupId)),
      /** Puts the repository `projectId` of `serverId` in `group`, or out of its group with null. */
      move: (serverId: string, projectId: string, group: ProjectGroupView | null) =>
        run(serverId, (client) => client.setProjectGroup(projectId, group?.groupId ?? null)),
    }),
    [run],
  );
}

/** The project `groupId` of `serverId`, once its host's list has loaded; null until then. */
export function useProjectGroup(serverId: string, groupId: string): ProjectGroupView | null {
  const groups = useProjectGroups();
  return groups.find((group) => group.serverId === serverId && group.groupId === groupId) ?? null;
}

/** A project's tickets, oldest first, and whether they are still loading. */
export function useProjectTickets(
  serverId: string,
  groupId: string,
): { tickets: ProjectTicket[]; loading: boolean; error: Error | null } {
  const result = useFetchQuery<ProjectTicket[]>({
    queryKey: ticketsKey(serverId, groupId),
    dataShape: "list",
    queryFn: async () => {
      const client = clientOf(serverId);
      if (!client) throw new Error("This host isn't connected");
      return client.listProjectTickets(groupId);
    },
    staleTimeMs: 10_000,
    retry: true,
    retryDelay: 2_000,
  });
  return { tickets: result.data ?? [], loading: result.isLoading, error: result.error };
}

/** What a ticket form sends: a new ticket has no ticketId. */
export interface ProjectTicketDraft {
  ticketId?: string;
  title: string;
  description: string;
  status: ProjectTicketStatus;
  /** The ticket's labels; new names join the project's. Absent keeps the ticket's labels. */
  labels?: string[];
}

/** Saving and deleting a project's tickets; each refreshes the project's list once done. */
export function useProjectTicketActions(serverId: string, groupId: string) {
  const queryClient = useQueryClient();
  return useMemo(() => {
    const run = async <T>(
      change: (client: NonNullable<ReturnType<typeof clientOf>>) => Promise<T>,
    ) => {
      const client = clientOf(serverId);
      if (!client) throw new Error("This host isn't connected");
      try {
        return await change(client);
      } finally {
        await queryClient.invalidateQueries({ queryKey: ticketsKey(serverId, groupId) });
        await queryClient.invalidateQueries({ queryKey: queryKey(serverId) });
      }
    };
    return {
      save: (draft: ProjectTicketDraft) =>
        run((client) => client.saveProjectTicket({ ...draft, groupId })),
      remove: (ticketId: string) => run((client) => client.deleteProjectTicket(ticketId)),
    };
  }, [groupId, queryClient, serverId]);
}

function clientOf(serverId: string) {
  return getHostRuntimeStore().getClient(serverId);
}
