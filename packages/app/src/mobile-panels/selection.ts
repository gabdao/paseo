import { usePanelStore, type MobilePanelSelection } from "@/stores/panel-store";

/** Observe panel commands, including layout commands published before subscription. */
export function subscribeMobilePanelSelection(
  onSelection: (selection: MobilePanelSelection, immediate: boolean) => void,
  shouldSnapImmediately: () => boolean = () => false,
) {
  const unsubscribe = usePanelStore.subscribe((state, previousState) => {
    if (state.mobilePanel !== previousState.mobilePanel) {
      onSelection(
        state.mobilePanel,
        Boolean(state.mobilePanel.immediate) || shouldSnapImmediately(),
      );
    }
  });
  const state = usePanelStore.getState();
  onSelection(state.mobilePanel, Boolean(state.mobilePanel.immediate) || shouldSnapImmediately());
  return unsubscribe;
}
