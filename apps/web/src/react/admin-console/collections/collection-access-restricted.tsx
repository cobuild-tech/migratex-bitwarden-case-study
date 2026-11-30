import { RestrictedView } from "@bitwarden/assets/svg";
import { Button, StatusLockup, Svg } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

import { CollectionDialogTabType } from "../../../app/admin-console/organizations/shared/components/collection-dialog/collection-dialog.models";
import { useVfo1Enabled } from "../access-selector/access-selector";

export type ViewCollectionRequest = {
  readonly: boolean;
  tab: CollectionDialogTabType;
};

export type CollectionAccessRestrictedProps = {
  canEditCollection?: boolean;
  canViewCollectionInfo?: boolean;
  onViewCollection?: (request: ViewCollectionRequest) => void;
};

/**
 * React port of `CollectionAccessRestrictedComponent`, shown in the org vault when the user can't
 * see a collection's items. Edit opens the Info tab, view-only opens the Access tab read-only.
 */
export function CollectionAccessRestricted({
  canEditCollection = false,
  canViewCollectionInfo = false,
  onViewCollection,
}: CollectionAccessRestrictedProps) {
  const { t } = useI18n();
  const vfo1 = useVfo1Enabled();

  let button = null;
  if (canEditCollection) {
    button = (
      <Button
        type="button"
        buttonType="secondary"
        startIcon="bwi-pencil-square"
        onClick={() => onViewCollection?.({ readonly: false, tab: CollectionDialogTabType.Info })}
      >
        {t(vfo1 ? "editSharedFolder" : "editCollection")}
      </Button>
    );
  } else if (canViewCollectionInfo) {
    button = (
      <Button
        type="button"
        buttonType="secondary"
        startIcon="bwi-users"
        onClick={() => onViewCollection?.({ readonly: true, tab: CollectionDialogTabType.Access })}
      >
        {t("viewAccess")}
      </Button>
    );
  }

  return (
    <StatusLockup
      className="tw-mt-2 tw-block"
      graphic={<Svg content={RestrictedView} />}
      title={
        <span className="tw-block">
          {t(vfo1 ? "youDoNotHavePermissionsSharedFolder" : "youDoNotHavePermissions")}
        </span>
      }
      button={button}
    />
  );
}
