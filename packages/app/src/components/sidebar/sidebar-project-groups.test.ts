import { describe, expect, it } from "vitest";
import { projectGroupKey } from "@/projects/workspace-structure";
import { groupCollapseKey, splitProjectsByGroup } from "./sidebar-project-groups";

const predicta = projectGroupKey("mac", "grp_1");
const monster = projectGroupKey("mac", "grp_2");
const repo = (viewKey: string, groupKey: string | null = null) => ({ viewKey, groupKey });

describe("sidebar project groups", () => {
  it("puts each repository under its project, in sidebar order, and keeps the rest below", () => {
    const { byGroup, ungrouped } = splitProjectsByGroup(
      [repo("api", predicta), repo("notes"), repo("web", predicta), repo("old", "gone")],
      [predicta, monster],
    );
    expect(byGroup.get(predicta)!.map((p) => p.viewKey)).toEqual(["api", "web"]);
    expect(byGroup.get(monster)).toEqual([]);
    expect(ungrouped.map((p) => p.viewKey)).toEqual(["notes", "old"]);
  });

  it("stores a project's folded state apart from any repository's", () => {
    expect(groupCollapseKey(predicta)).not.toBe(predicta);
    expect(groupCollapseKey(predicta)).not.toBe(groupCollapseKey(monster));
  });
});
