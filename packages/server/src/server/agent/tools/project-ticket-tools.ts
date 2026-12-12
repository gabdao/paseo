import { z } from "zod";
import { ensureValidJson } from "../../json-utils.js";
import { PROJECT_TICKET_STATUSES, projectGroupStoreFor } from "../../project-groups.js";
import type { PersistedProjectRecord } from "../../workspace-registry.js";
import { PaseoToolInputError, type PaseoToolConfig, type PaseoToolResult } from "./types.js";

// The agent tools for the user's project tickets (project-groups.ts): an agent sees and writes
// the tickets of the project its conversation belongs to, the project being the group of
// the repository its workspace is in.

type TicketToolName = "list_tickets" | "create_ticket" | "update_ticket";

export interface ProjectTicketToolDependencies {
  registerTool: (
    name: TicketToolName,
    config: PaseoToolConfig,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Tool handlers are schema-validated at registration boundaries.
    handler: (input: any) => Promise<PaseoToolResult>,
  ) => void;
  paseoHome: string | undefined;
  /** The repository record of the caller's workspace; throws when the caller has none. */
  callerProject: () => Promise<PersistedProjectRecord>;
}

const StatusSchema = z.enum(PROJECT_TICKET_STATUSES);

export function registerProjectTicketTools(deps: ProjectTicketToolDependencies): void {
  const store = () => {
    if (!deps.paseoHome) throw new PaseoToolInputError("Tickets need the daemon's home");
    return projectGroupStoreFor(deps.paseoHome);
  };
  const callerGroupId = async () => {
    const project = await deps.callerProject();
    if (!project.groupId) {
      throw new PaseoToolInputError(
        "This conversation's repository is in no project, so it has no tickets",
      );
    }
    return project.groupId;
  };
  const ownTicket = async (ticketId: string) => {
    const groupId = await callerGroupId();
    const ticket = await store().getTicket(ticketId);
    if (!ticket || ticket.groupId !== groupId) {
      throw new PaseoToolInputError(`Ticket ${ticketId} isn't one of this project's tickets`);
    }
    return ticket;
  };
  const reply = (value: unknown): PaseoToolResult => ({
    content: [],
    structuredContent: ensureValidJson(value),
  });

  deps.registerTool(
    "list_tickets",
    {
      title: "List tickets",
      description:
        "List the tickets of the project this conversation belongs to: id, title, description, status (todo, in_progress, done) and labels, with the project's labels. Filter by status if useful.",
      inputSchema: { status: StatusSchema.optional().describe("Only tickets with this status.") },
    },
    async ({ status }: { status?: z.infer<typeof StatusSchema> }) => {
      const groupId = await callerGroupId();
      const group = await store().get(groupId);
      const tickets = (await store().listTickets(groupId)).filter(
        (ticket) => !status || ticket.status === status,
      );
      return reply({ project: group?.name ?? null, labels: group?.labels ?? [], tickets });
    },
  );

  deps.registerTool(
    "create_ticket",
    {
      title: "Create ticket",
      description:
        "Create a ticket in the project this conversation belongs to. The developer sees it on the project's page. New label names join the project's labels.",
      inputSchema: {
        title: z.string().min(1).describe("A short title."),
        description: z
          .string()
          .optional()
          .describe("What the work is and why, with enough context to pick it up later."),
        status: StatusSchema.optional().describe("Defaults to todo."),
        labels: z.array(z.string()).optional().describe("Label names, the first one leads."),
      },
    },
    async (input: {
      title: string;
      description?: string;
      status?: z.infer<typeof StatusSchema>;
      labels?: string[];
    }) => {
      const groupId = await callerGroupId();
      const ticket = await store().saveTicket({
        groupId,
        title: input.title,
        description: input.description ?? "",
        status: input.status ?? "todo",
        labels: input.labels ?? [],
      });
      if (!ticket) throw new PaseoToolInputError("The project is gone");
      return reply({ ticket });
    },
  );

  deps.registerTool(
    "update_ticket",
    {
      title: "Update ticket",
      description:
        "Change a ticket of this conversation's project: its title, description, status or labels. Fields left out keep their value; labels replace the ticket's labels.",
      inputSchema: {
        ticketId: z.string().min(1).describe("From list_tickets."),
        title: z.string().min(1).optional(),
        description: z.string().optional(),
        status: StatusSchema.optional(),
        labels: z.array(z.string()).optional(),
      },
    },
    async (input: {
      ticketId: string;
      title?: string;
      description?: string;
      status?: z.infer<typeof StatusSchema>;
      labels?: string[];
    }) => {
      const ticket = await ownTicket(input.ticketId);
      const saved = await store().saveTicket({
        ticketId: ticket.ticketId,
        groupId: ticket.groupId,
        title: input.title ?? ticket.title,
        description: input.description ?? ticket.description,
        status: input.status ?? ticket.status,
        ...(input.labels ? { labels: input.labels } : {}),
      });
      return reply({ ticket: saved });
    },
  );
}
