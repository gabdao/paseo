import { usePanelStore, type MobilePanelSelection } from "@/stores/panel-store";

/** Observe panel commands, including layout commands published before subscription. */
export function subscribeMobilePanelSelection(
  onSelection: (selection: MobilePanelSelection, immediate: boolean) => void,
  isSuspended?: () => boolean,
) {
  const readImmediate = () =>
    isSuspended ? isSuspended() : usePanelStore.getState().layout.leftSidebar === "suspended";
  const unsubscribe = usePanelStore.subscribe((state, previousState) => {
    if (state.mobilePanel !== previousState.mobilePanel) {
      onSelection(state.mobilePanel, readImmediate());
    }
  });
  const state = usePanelStore.getState();
  onSelection(state.mobilePanel, readImmediate());
  return unsubscribe;
}
