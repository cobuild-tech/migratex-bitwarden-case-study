import { useEffect, useState } from "react";

import { OrganizationManagementPreferencesService } from "@bitwarden/common/admin-console/abstractions/organization-management-preferences/organization-management-preferences.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import {
  Button,
  Checkbox,
  Dialog,
  FormControl,
  Link,
  Typography,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

export type UserConfirmDialogData = {
  name: string;
  userId: string;
  publicKey: Uint8Array;
};

/**
 * React port of `UserConfirmComponent`: shows the member's fingerprint phrase before the admin
 * confirms them. Closes with `true` when confirmed; dismissal closes with `undefined`.
 */
export function UserConfirmDialog() {
  const { t } = useI18n();
  const data = useDialogData<UserConfirmDialogData>();
  const ref = useDialogRef<boolean>();
  const legacyCompatKeyService = useService(LegacyCompatKeyService);
  const logService = useService(LogService);
  const preferences = useService(OrganizationManagementPreferencesService);

  const [loading, setLoading] = useState(true);
  const [fingerprint, setFingerprint] = useState<string | undefined>(undefined);
  const [dontAskAgain, setDontAskAgain] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        if (data.publicKey != null) {
          const phrase = await legacyCompatKeyService.getFingerprint(data.userId, data.publicKey);
          if (active && phrase != null) {
            setFingerprint(phrase.join("-"));
          }
        }
      } catch (e) {
        logService.error(e);
      }
      if (active) {
        setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [data.publicKey, data.userId, legacyCompatKeyService, logService]);

  const submit = async () => {
    if (loading) {
      return;
    }
    if (dontAskAgain) {
      await preferences.autoConfirmFingerPrints.set(true);
    }
    await ref.close(true);
  };

  return (
    <Dialog
      title={t("confirmUser")}
      titleContent={
        <>
          {" "}
          <Typography as="span" variant="body1" className="tw-text-muted">
            {data.name}
          </Typography>
        </>
      }
      footer={
        <>
          <Button type="button" buttonType="primary" action={submit}>
            {t("confirm")}
          </Button>
          <Button type="button" buttonType="secondary" onClick={(): void => void ref.close()}>
            {t("cancel")}
          </Button>
        </>
      }
    >
      <Typography as="p" variant="body1">
        {t("fingerprintEnsureIntegrityVerify")}{" "}
        <Link
          href="https://bitwarden.com/help/fingerprint-phrase/"
          target="_blank"
          rel="noreferrer"
        >
          {t("learnMore")}
        </Link>
      </Typography>
      <Typography as="p" variant="body1">
        <code>{fingerprint}</code>
      </Typography>
      <FormControl label={t("dontAskFingerprintAgain")}>
        <Checkbox
          checked={dontAskAgain}
          onChange={(event) => setDontAskAgain(event.target.checked)}
        />
      </FormControl>
    </Dialog>
  );
}
