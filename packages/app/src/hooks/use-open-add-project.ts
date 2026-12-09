import { useAddProjectFlowStore } from "@/stores/add-project-flow-store";

/** Opens the add-repository window; with a groupId the repository goes into that project. */
export function useOpenAddProject(): (preferredHostId?: string, groupId?: string) => void {
  return useAddProjectFlowStore((state) => state.open);
}
