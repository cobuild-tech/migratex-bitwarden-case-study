import { useEffect, useState } from "react";

import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import {
  Button,
  Dialog,
  Typography,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

export type AccountRecoveryTrustDialogData = {
  /** Display name of the organization. */
  name: string;
  orgId: string;
  /** The organization's public key. */
  publicKey: Uint8Array;
};

/**
 * React port of `AccountRecoveryTrustComponent` (`@bitwarden/key-management-ui`): shows the
 * organization's fingerprint phrase before the user trusts it with their account recovery key.
 * Closes with `true` when trusted; "Do not trust" and dismissal close with `undefined`.
 */
export function AccountRecoveryTrustDialog() {
  const { t } = useI18n();
  const params = useDialogData<AccountRecoveryTrustDialogData>();
  const ref = useDialogRef<boolean>();
  const legacyCompatKeyService = useService(LegacyCompatKeyService);
  const logService = useService(LogService);

  const [loading, setLoading] = useState(true);
  const [fingerprint, setFingerprint] = useState("");

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const phrase = await legacyCompatKeyService.getFingerprint(params.orgId, params.publicKey);
        if (active && phrase != null) {
          setFingerprint(phrase.join("-"));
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
  }, [legacyCompatKeyService, logService, params.orgId, params.publicKey]);

  const submit = async () => {
    if (loading) {
      return;
    }
    await ref.close(true);
  };

  return (
    <Dialog
      size="large"
      loading={loading}
      title={t("trustOrganization")}
      subtitle={params.name}
      footer={
        <>
          <Button type="button" buttonType="primary" action={submit}>
            <span>{t("trust")}</span>
          </Button>
          <Button type="button" buttonType="secondary" onClick={(): void => void ref.close()}>
            {t("doNotTrust")}
          </Button>
        </>
      }
    >
      <Typography as="p" variant="body1">
        {t("orgTrustWarning1")}
        <br />
        <br />
        {t("fingerprintPhrase")} <code>{fingerprint}</code>
      </Typography>
    </Dialog>
  );
}
