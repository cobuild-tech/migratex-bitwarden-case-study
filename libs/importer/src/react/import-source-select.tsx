import { useMemo, useState } from "react";

import {
  Button,
  CardContent,
  Disclosure,
  FormControlCard,
  FormControlGroup,
  IconTile,
  Label,
  Link,
  RadioInput,
  Search,
  SegmentedCard,
  Svg,
  Typography,
  disclosureTriggerProps,
  useDisclosure,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { ImportOption, importUpgradeOptions, UpgradeImportType } from "../models";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";

import { pickerIconFor } from "../components/import-source-select/import-source-picker-metadata";
import {
  isFeaturedPasswordManager,
  isPickerVendor,
  pickerDisplayNameFor,
  PICKER_BROWSER_ORDER,
  PICKER_FEATURED_PASSWORD_MANAGER_ORDER,
  sortByPickerOrder,
} from "../components/import-source-select/picker-vendor-data";

export function isImportPickerVendor(value: string | undefined): value is UpgradeImportType {
  return value != null && isPickerVendor(value);
}

export function ImportSourceSelect({
  initialSource,
  isDark = false,
  onContinue,
}: {
  initialSource?: UpgradeImportType;
  isDark?: boolean;
  onContinue: (source: UpgradeImportType) => void;
}) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const [selected, setSelected] = useState<UpgradeImportType | undefined>(initialSource);
  const [search, setSearch] = useState("");
  const disclosure = useDisclosure(
    initialSource != null &&
      !importUpgradeOptions.find((option) => option.id === initialSource)?.isBrowser &&
      !isFeaturedPasswordManager(initialSource),
  );
  const normalizedSearch = search.trim().toLocaleLowerCase();

  const groups = useMemo(() => {
    const matches = (option: ImportOption) =>
      normalizedSearch.length === 0 ||
      option.name.toLocaleLowerCase().includes(normalizedSearch) ||
      pickerDisplayNameFor(option.id).toLocaleLowerCase().includes(normalizedSearch);
    const options = importUpgradeOptions.filter(
      (option) => isPickerVendor(option.id) && matches(option),
    );
    const browsers = sortByPickerOrder(
      options.filter((option) => option.isBrowser),
      PICKER_BROWSER_ORDER,
    );
    const featured = sortByPickerOrder(
      options.filter((option) => !option.isBrowser && isFeaturedPasswordManager(option.id)),
      PICKER_FEATURED_PASSWORD_MANAGER_ORDER,
    );
    const remaining = options
      .filter((option) => !option.isBrowser && !isFeaturedPasswordManager(option.id))
      .sort((a, b) =>
        i18n.collator ? i18n.collator.compare(a.name, b.name) : a.name.localeCompare(b.name),
      );
    return { browsers, featured, remaining };
  }, [i18n, normalizedSearch]);

  // Mirrors the Angular `linkedSignal`: the open state resets only when the search text changes
  // (open while searching, otherwise open only if the selection lives in the remaining list).
  // Between search changes the Show all/less toggle is the single source of truth.
  const [lastSearch, setLastSearch] = useState(normalizedSearch);
  if (lastSearch !== normalizedSearch) {
    setLastSearch(normalizedSearch);
    disclosure.setOpen(
      normalizedSearch.length > 0 || groups.remaining.some((option) => option.id === selected),
    );
  }
  const showRemaining = disclosure.open;
  const visible = [
    ...groups.browsers,
    ...groups.featured,
    ...(showRemaining ? groups.remaining : []),
  ];
  const canContinue = selected != null && visible.some((option) => option.id === selected);

  const cards = (options: readonly ImportOption[]) =>
    options.map((option) => {
      const icon = pickerIconFor(option.id, isDark);
      return (
        <FormControlCard
          key={option.id}
          label={<Label>{pickerDisplayNameFor(option.id)}</Label>}
          start={
            icon ? (
              <Svg slot="start" content={icon} className="tw-size-8" />
            ) : (
              <IconTile slot="start" icon="bwi-key" />
            )
          }
        >
          <RadioInput value={option.id} />
        </FormControlCard>
      );
    });

  const noResults =
    groups.browsers.length === 0 && groups.featured.length === 0 && groups.remaining.length === 0;

  return (
    <SegmentedCard>
      <CardContent>
        <Typography as="h2" variant="h2" noMargin className="tw-mb-0">
          {t("importSourceSelectTitle")}
        </Typography>
        <Typography as="p" variant="body1" className="tw-text-fg-body-subtle tw-mb-4">
          {t("importSourceSelectDescription")}
        </Typography>
        <Search value={search} onChange={setSearch} placeholder={t("search")} className="tw-mb-4" />
        <FormControlGroup
          grid
          value={selected ?? null}
          onChange={(value) => setSelected((value as UpgradeImportType | null) ?? undefined)}
          label={<span className="tw-sr-only">{t("importSourceSelectTitle")}</span>}
        >
          {noResults && (
            <Typography
              as="p"
              variant="body2"
              noMargin
              className="tw-col-span-full tw-text-fg-body-subtle"
            >
              {t("noMatchingItems")}
            </Typography>
          )}
          {groups.browsers.length > 0 && (
            <Typography
              as="p"
              variant="h6"
              noMargin
              className="tw-col-span-full tw-mt-6 tw-mb-2 !tw-text-fg-heading"
            >
              {t("importSourceBrowsers")}
            </Typography>
          )}
          {cards(groups.browsers)}
          {groups.featured.length > 0 && (
            <Typography
              as="p"
              variant="h6"
              noMargin
              className="tw-col-span-full tw-mt-6 tw-mb-2 !tw-text-fg-heading"
            >
              {t("importSourcePasswordManagers")}
            </Typography>
          )}
          {cards(groups.featured)}
          <Disclosure state={disclosure} className="tw-contents">
            {showRemaining ? cards(groups.remaining) : null}
          </Disclosure>
          {groups.remaining.length > 0 && (
            <Link
              {...disclosureTriggerProps(disclosure)}
              as="button"
              type="button"
              className="tw-col-span-full tw-justify-self-start"
              endIcon={disclosure.open ? "bwi-angle-up" : "bwi-angle-down"}
              id="import-source-select_button_show-all"
            >
              {t(disclosure.open ? "importSourceShowLess" : "importSourceShowAll")}
            </Link>
          )}
        </FormControlGroup>
      </CardContent>
      <CardContent>
        <div className="tw-flex tw-justify-end">
          <Button
            type="button"
            disabled={!canContinue}
            onClick={() => selected && onContinue(selected)}
            id="import-source-select_button_continue"
          >
            {t("continue")}
          </Button>
        </div>
      </CardContent>
    </SegmentedCard>
  );
}
