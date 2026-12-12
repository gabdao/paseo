import { useCallback } from "react";
import { router, type Href } from "expo-router";
import type { ProjectTicket } from "@getpaseo/protocol/messages";
import { useFormPreferences } from "@/hooks/use-form-preferences";
import { normalizeWorkspaceDescriptor, useSessionStore } from "@/stores/session-store";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { buildHostWorkspaceRoute } from "@/utils/host-routes";

// A project's conversation: one conversation per project, working in the project's folder where
// each of its repositories is linked. Opening it finds the newest conversation already there, or
// starts one on the provider and model last used; a message (a ticket sent to it) is posted to it.

/** Opens the project's conversation, posting `message` to it when one is given. */
export function useOpenProjectConversation(): (input: {
  serverId: string;
  groupId: string;
  projectName: string;
  message?: string;
}) => Promise<void> {
  const { preferences } = useFormPreferences();
  return useCallback(
    async ({ serverId, groupId, projectName, message }) => {
      const client = getHostRuntimeStore().getClient(serverId);
      if (!client) throw new Error("This host isn't connected");
      const home = await client.prepareProjectGroupHome(groupId);
      const agents = useSessionStore.getState().sessions[serverId]?.agents;
      const existing = [...(agents?.values() ?? [])]
        .filter((agent) => agent.cwd === home.path && !agent.archivedAt && agent.workspaceId)
        .sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime())[0];
      if (existing?.workspaceId) {
        if (message) await client.sendAgentMessage(existing.id, message);
        router.navigate(buildHostWorkspaceRoute(serverId, existing.workspaceId) as Href);
        return;
      }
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
          ...(message ? { initialPrompt: message } : {}),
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

/** A ticket as a message to the project's conversation. */
export function ticketMessage(ticket: ProjectTicket): string {
  const lines = [`Ticket: ${ticket.title}`];
  if (ticket.description.trim()) lines.push("", ticket.description.trim());
  if (ticket.labels?.length) lines.push("", `Labels: ${ticket.labels.join(", ")}`);
  lines.push("", `(ticket ${ticket.ticketId}, status ${ticket.status})`);
  return lines.join("\n");
}
