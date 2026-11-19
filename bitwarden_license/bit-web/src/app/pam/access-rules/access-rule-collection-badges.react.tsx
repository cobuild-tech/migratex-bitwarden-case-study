import { useMemo } from "react";

import { CollectionAdminView } from "@bitwarden/common/admin-console/models/collections";
import { uuidAsString } from "@bitwarden/common/platform/abstractions/sdk/sdk.service";
import { Badge } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";
import type { CollectionId } from "@bitwarden/sdk-internal";

import { resolveCollectionNames } from "..";

export type AccessRuleCollectionBadgesProps = {
  collectionIds: CollectionId[];
  collections: CollectionAdminView[];
};

/**
 * React port of `pam-access-rule-collection-badges`: one count badge for a rule's collections, with
 * their names as its tooltip so the column stays narrow.
 */
export function AccessRuleCollectionBadges({
  collectionIds,
  collections,
}: AccessRuleCollectionBadgesProps) {
  const { t } = useI18n();
  const names = useMemo(
    () => resolveCollectionNames(collectionIds.map(uuidAsString), collections),
    [collectionIds, collections],
  );

  if (names.length === 0) {
    return <span className="tw-text-muted">{t("pamAccessRuleCollectionsNone")}</span>;
  }

  const label =
    names.length === 1
      ? t("pamAccessRuleCollectionCountSingular")
      : t("pamAccessRuleCollectionCount", names.length);

  return (
    <Badge
      variant="primary"
      startIcon="bwi-collection-shared"
      tabIndex={0}
      tooltip={names.join(", ")}
      addTooltipToDescribedby
    >
      {label}
    </Badge>
  );
}
