import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { Button, Dialog, useDialogData, useDialogRef } from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

export type KeyRotationTrustDialogData = {
  orgName?: string;
  numberOfEmergencyAccessUsers: number;
};

/** React port of `KeyRotationTrustInfoComponent`. */
export function KeyRotationTrustInfoDialog() {
  const { t } = useI18n();
  const params = useDialogData<KeyRotationTrustDialogData>();
  const ref = useDialogRef<boolean, KeyRotationTrustDialogData>();
  const log = useService(LogService);

  const continueRotation = async () => {
    try {
      await ref.close(true);
    } catch (error) {
      log.error(error);
    }
  };

  return (
    <Dialog
      size="large"
      title={t("userkeyRotationDisclaimerTitle")}
      footer={
        <>
          <Button type="button" buttonType="primary" onClick={(): void => void continueRotation()}>
            {t("continue")}
          </Button>
          <Button type="button" buttonType="secondary" onClick={(): void => void ref.close()}>
            {t("close")}
          </Button>
        </>
      }
    >
      {t("userkeyRotationDisclaimerDescription")}
      <ul className="tw-mt-2 tw-mb-0 tw-pl-4">
        {params.orgName != null && (
          <li>{t("userkeyRotationDisclaimerAccountRecoveryOrgsText", params.orgName)}</li>
        )}
        {params.numberOfEmergencyAccessUsers > 0 && (
          <li>
            {t("userkeyRotationDisclaimerEmergencyAccessText", params.numberOfEmergencyAccessUsers)}
          </li>
        )}
      </ul>
    </Dialog>
  );
}
