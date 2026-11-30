import { useMemo } from "react";

import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { SelectionReadOnlyRequest } from "@bitwarden/common/admin-console/models/request/selection-read-only.request";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { uuidAsString } from "@bitwarden/common/platform/abstractions/sdk/sdk.service";
import { Badge, BadgeList } from "@bitwarden/react-components";
import { useService } from "@bitwarden/react-core";
import { CollectionId } from "@bitwarden/sdk-internal";

import { GroupView } from "../../../app/admin-console/organizations/core/views/group.view";

/** The `collectionNameFromId` pipe (`GetCollectionNameFromIdPipe`). */
export function collectionNameFromId(
  id: string,
  collections: CollectionView[],
): string | undefined {
  return collections.find((collection) => collection.id === id)?.name;
}

export type CollectionNameBadgeProps = {
  collectionIds?: CollectionId[] | string[];
  collections?: CollectionView[];
};

/**
 * React port of `CollectionNameBadgeComponent`: up to three badges, or two and "+ N more".
 * The "more" text is hard-coded English in Angular and is kept that way.
 */
export function CollectionNameBadge({
  collectionIds = [],
  collections = [],
}: CollectionNameBadgeProps) {
  const showXMore = collectionIds.length > 3;
  const shown = (showXMore ? collectionIds.slice(0, 2) : collectionIds).map((id) =>
    uuidAsString(id as CollectionId),
  );

  return (
    <>
      {shown.map((id, i) => (
        <Badge key={`${i}-${id}`} variant="secondary">
          {collectionNameFromId(id, collections)}
        </Badge>
      ))}
      {showXMore && <Badge variant="secondary">+ {collectionIds.length - 2} more</Badge>}
    </>
  );
}

export type GroupNameBadgeProps = {
  selectedGroups?: SelectionReadOnlyRequest[];
  allGroups?: GroupView[];
};

/** React port of `GroupNameBadgeComponent`: sorted names of the selected groups, max three badges. */
export function GroupNameBadge({ selectedGroups = [], allGroups = [] }: GroupNameBadgeProps) {
  const i18nService = useService(I18nService);
  const groupNames = useMemo(() => {
    if (!allGroups) {
      return [];
    }
    return selectedGroups
      .map((selected) => allGroups.find((group) => group.id === selected.id)?.name)
      .filter((name): name is string => name !== undefined)
      .sort(i18nService.collator?.compare);
  }, [allGroups, i18nService, selectedGroups]);

  return <BadgeList items={groupNames} maxItems={3} variant="secondary" />;
}
