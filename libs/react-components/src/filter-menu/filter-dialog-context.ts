import { createContext, useContext } from "react";

/**
 * Where the responsive filter dialog wants a drilled-into filter's options page rendered. Like
 * Angular's `optionsTemplate`, the chip renders the same panel it shows in its popover, portaled
 * into `host` while its `key` is active.
 */
export type FilterDialogTarget = { key: string; host: HTMLElement };

export const FilterDialogContext = createContext<FilterDialogTarget | null>(null);

export function useFilterDialogTarget(): FilterDialogTarget | null {
  return useContext(FilterDialogContext);
}
