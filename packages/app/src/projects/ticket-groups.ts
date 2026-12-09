import type { ProjectLabel, ProjectTicket, ProjectTicketStatus } from "@getpaseo/protocol/messages";

// How a project's tickets are grouped, in the list and on the board: by status, or by label as
// the user's earlier app did (each open ticket under its first label, one group per label of the
// project then one for the tickets without any, and the done tickets in a last group of their own).

export type TicketGrouping = "status" | "label";

/** The order status groups read in: what is moving first. */
export const TICKET_STATUS_ORDER: readonly ProjectTicketStatus[] = ["in_progress", "todo", "done"];

/** One group of tickets, and what a ticket made in it starts with. */
export interface TicketGroup {
  key: string;
  /** What the group's header shows: a status glyph, a label's dot, or the dot of no label. */
  kind: { status: ProjectTicketStatus } | { label: string; hue: number } | { noLabel: true };
  /** A label group's name; status groups take theirs from the translations. */
  name: string | null;
  /** The status and labels of a ticket made from the group's +. */
  target: { status: ProjectTicketStatus; labels: string[] };
  tickets: ProjectTicket[];
}

/** The groups for `grouping`, newest ticket first inside each. */
export function groupTickets(
  tickets: readonly ProjectTicket[],
  grouping: TicketGrouping,
  labels: readonly ProjectLabel[],
): TicketGroup[] {
  const newestFirst = (a: ProjectTicket, b: ProjectTicket) =>
    b.createdAt.localeCompare(a.createdAt);
  if (grouping === "status") {
    return TICKET_STATUS_ORDER.map((status) => ({
      key: status,
      kind: { status },
      name: null,
      target: { status, labels: [] },
      tickets: tickets.filter((ticket) => ticket.status === status).sort(newestFirst),
    }));
  }
  const open = tickets.filter((ticket) => ticket.status !== "done");
  const first = (ticket: ProjectTicket) => ticket.labels?.[0]?.toLowerCase() ?? null;
  const known = new Set(labels.map((label) => label.name.toLowerCase()));
  const byLabel: TicketGroup[] = labels.map((label) => ({
    key: `label:${label.name}`,
    kind: { label: label.name, hue: label.hue },
    name: label.name,
    target: { status: "todo", labels: [label.name] },
    tickets: open.filter((ticket) => first(ticket) === label.name.toLowerCase()).sort(newestFirst),
  }));
  const unlabelled: TicketGroup = {
    key: "label:none",
    kind: { noLabel: true },
    name: null,
    target: { status: "todo", labels: [] },
    // A first label the project doesn't know (made elsewhere) counts as none, so nothing is lost.
    tickets: open
      .filter((ticket) => {
        const label = first(ticket);
        return label === null || !known.has(label);
      })
      .sort(newestFirst),
  };
  const done: TicketGroup = {
    key: "done",
    kind: { status: "done" },
    name: null,
    target: { status: "done", labels: [] },
    tickets: tickets.filter((ticket) => ticket.status === "done").sort(newestFirst),
  };
  return [...byLabel, unlabelled, done];
}
