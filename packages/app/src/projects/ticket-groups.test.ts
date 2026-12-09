import { describe, expect, it } from "vitest";
import type { ProjectTicket } from "@getpaseo/protocol/messages";
import { groupTickets } from "./ticket-groups";

const ticket = (
  id: string,
  status: ProjectTicket["status"],
  labels: string[] = [],
  createdAt = "2026-12-01T00:00:00Z",
): ProjectTicket => ({
  ticketId: id,
  groupId: "grp",
  title: id,
  description: "",
  status,
  labels,
  createdAt,
  updatedAt: createdAt,
});

const labels = [
  { name: "mobile", hue: 280 },
  { name: "bug", hue: 0 },
];
const keysAndIds = (groups: ReturnType<typeof groupTickets>) =>
  groups.map((group) => [group.key, group.tickets.map((item) => item.ticketId)]);

describe("groupTickets", () => {
  it("groups by status, what is moving first, newest first inside", () => {
    const groups = groupTickets(
      [
        ticket("a", "todo", [], "2026-12-01T00:00:00Z"),
        ticket("b", "done"),
        ticket("c", "todo", [], "2026-12-02T00:00:00Z"),
        ticket("d", "in_progress"),
      ],
      "status",
      labels,
    );
    expect(keysAndIds(groups)).toEqual([
      ["in_progress", ["d"]],
      ["todo", ["c", "a"]],
      ["done", ["b"]],
    ]);
  });

  it("groups open tickets by their first label, then no label, then the done ones", () => {
    const groups = groupTickets(
      [
        ticket("a", "todo", ["bug", "mobile"]),
        ticket("b", "in_progress", ["Mobile"]),
        ticket("c", "todo"),
        ticket("d", "todo", ["unknown"]),
        ticket("e", "done", ["bug"]),
      ],
      "label",
      labels,
    );
    expect(keysAndIds(groups)).toEqual([
      ["label:mobile", ["b"]],
      ["label:bug", ["a"]],
      ["label:none", ["c", "d"]],
      ["done", ["e"]],
    ]);
    expect(groups[1]!.target).toEqual({ status: "todo", labels: ["bug"] });
  });
});
