import { useCallback } from "react";
import { router, type Href } from "expo-router";
import type { ProjectTicket } from "@getpaseo/protocol/messages";
import { useFormPreferences } from "@/hooks/use-form-preferences";
import { normalizeWorkspaceDescriptor } from "@/stores/session-store";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { buildHostWorkspaceRoute } from "@/utils/host-routes";

// Starting work in a project. A ticket: the host prepares the ticket's folder (a worktree for each repository the
// work changes, the project's other repositories linked), then a workspace is made there with a
// conversation whose first message is the ticket, on the provider and model last used to start
// one, and the conversation opens. A free conversation about the project works in the project's
// own folder, where every repository is linked.

/** Starts `ticket` of the project on `serverId`, changing the repositories `projectIds`. */
export function useStartTicket(): (input: {
  serverId: string;
  ticket: ProjectTicket;
  projectIds: string[];
}) => Promise<void> {
  const { preferences } = useFormPreferences();
  return useCallback(
    async ({ serverId, ticket, projectIds }) => {
      const client = getHostRuntimeStore().getClient(serverId);
      if (!client) throw new Error("This host isn't connected");
      const task = await client.startProjectTicket(ticket.ticketId, projectIds);
      const provider = preferences.provider ?? "claude";
      const chosen = preferences.providerPreferences?.[provider];
      const payload = await client.createWorkspace({
        source: { kind: "directory", path: task.path, projectId: task.projectId },
        title: ticket.title,
        idempotencyKey: `ticket:${ticket.ticketId}:${Date.now()}`,
        agent: {
          config: {
            provider,
            cwd: task.path,
            ...(chosen?.model ? { model: chosen.model } : {}),
            ...(chosen?.mode ? { modeId: chosen.mode } : {}),
          },
          initialPrompt: task.brief,
        },
      });
      if (payload.error || !payload.workspace) {
        throw new Error(payload.error ?? "The ticket's workspace couldn't be made");
      }
      const workspace = normalizeWorkspaceDescriptor(payload.workspace);
      getHostRuntimeStore().acceptWorkspaceSnapshots(serverId, [workspace]);
      router.navigate(buildHostWorkspaceRoute(serverId, workspace.id) as Href);
    },
    [preferences],
  );
}

/** Opens a conversation about the whole project, in its own folder where every repository is linked. */
export function useStartProjectConversation(): (input: {
  serverId: string;
  groupId: string;
  projectName: string;
}) => Promise<void> {
  const { preferences } = useFormPreferences();
  return useCallback(
    async ({ serverId, groupId, projectName }) => {
      const client = getHostRuntimeStore().getClient(serverId);
      if (!client) throw new Error("This host isn't connected");
      const home = await client.prepareProjectGroupHome(groupId);
      const provider = preferences.provider ?? "claude";
      const chosen = preferences.providerPreferences?.[provider];
      const payload = await client.createWorkspace({
        source: { kind: "directory", path: home.path, projectId: home.projectId },
        title: projectName,
        idempotencyKey: `project:${groupId}:${Date.now()}`,
        agent: {
          config: {
            provider,
            cwd: home.path,
            ...(chosen?.model ? { model: chosen.model } : {}),
            ...(chosen?.mode ? { modeId: chosen.mode } : {}),
          },
        },
      });
      if (payload.error || !payload.workspace) {
        throw new Error(payload.error ?? "The project's conversation couldn't be made");
      }
      const workspace = normalizeWorkspaceDescriptor(payload.workspace);
      getHostRuntimeStore().acceptWorkspaceSnapshots(serverId, [workspace]);
      router.navigate(buildHostWorkspaceRoute(serverId, workspace.id) as Href);
    },
    [preferences],
  );
}
