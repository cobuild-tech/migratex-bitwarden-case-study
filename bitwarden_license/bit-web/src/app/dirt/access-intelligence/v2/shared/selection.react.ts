/** The tabs' `onCheckboxChange`: a new set with the app added or removed. */
export function toggleSelected(
  selectedUrls: Set<string>,
  { applicationName, checked }: { applicationName: string; checked: boolean },
): Set<string> {
  const nextSelected = new Set(selectedUrls);
  if (checked) {
    nextSelected.add(applicationName);
  } else {
    nextSelected.delete(applicationName);
  }
  return nextSelected;
}

/** The tabs' `onSelectAllChange`: adds or removes every filtered row. */
export function toggleSelectAll(
  selectedUrls: Set<string>,
  filteredData: readonly { applicationName: string }[] | undefined,
  checked: boolean,
): Set<string> {
  if (!filteredData) {
    return selectedUrls;
  }
  const nextSelected = new Set(selectedUrls);
  filteredData.forEach((row) =>
    checked ? nextSelected.add(row.applicationName) : nextSelected.delete(row.applicationName),
  );
  return nextSelected;
}
