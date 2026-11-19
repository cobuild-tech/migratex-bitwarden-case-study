import { useEffect, useState } from "react";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import {
  Accordion,
  AccordionGroup,
  Button,
  Card,
  Dialog,
  DialogService,
  FormField,
  Icon,
  IconButton,
  Input,
  Section,
  SectionHeader,
  ToastService,
  Typography,
  useDialogData,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { formatMediumDate } from "../../shared/medium-date";
import { SecretVersionView } from "../../models/view/secret-version.view";
import { SecretVersionService } from "../secret-version.service";
import { SecretService } from "../secret.service";
import { SecretVersionDialogParams } from "./secret-version.component";

const MASKED_VALUE = "•".repeat(16);

/** React drawer for current and previous secret values. */
export function SecretVersionDialog() {
  const { t } = useI18n();
  const data = useDialogData<SecretVersionDialogParams>();
  const versions = useService(SecretVersionService);
  const secrets = useService(SecretService);
  const platform = useService(PlatformUtilsService);
  const toast = useService(ToastService);
  const dialogs = useService(DialogService);
  const log = useService(LogService);
  const validation = useService(ValidationService);
  const i18n = useService(I18nService);
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<SecretVersionView[]>([]);
  const [currentValue, setCurrentValue] = useState(data.currentValue);
  const [revisionDate, setRevisionDate] = useState<Date | undefined>(
    data.revisionDate ? new Date(data.revisionDate) : undefined,
  );
  const [currentAuthor, setCurrentAuthor] = useState<string>();
  const [currentVisible, setCurrentVisible] = useState(false);
  const [visible, setVisible] = useState<Set<string>>(new Set());

  const load = async (refreshCurrent = false) => {
    setLoading(true);
    setVisible(new Set());
    setCurrentVisible(false);
    try {
      const [current, history] = await Promise.all([
        refreshCurrent ? secrets.getBySecretId(data.secretId) : Promise.resolve(undefined),
        versions.getSecretVersions(data.organizationId, data.secretId),
      ]);
      if (current) {
        setCurrentValue(current.value);
        setRevisionDate(current.revisionDate ? new Date(current.revisionDate) : undefined);
      }
      setCurrentAuthor(history.currentValueAuthorName ?? undefined);
      if (history.currentValueDate) setRevisionDate(new Date(history.currentValueDate));
      setRows(history.versions);
    } catch (error) {
      log.error("Retrieving secret versions failed", error);
      validation.showError(error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // This drawer's identity is fixed for its lifetime.
  }, []);

  const copy = (value: string) => {
    platform.copyToClipboard(value);
    toast.showToast({ variant: "success", message: i18n.t("secretValueCopied") });
  };
  const restore = async (version: SecretVersionView) => {
    const confirmed = await dialogs.openSimpleDialog({
      title: { key: "restoreVersionConfirmTitle" },
      content: { key: "restoreVersionConfirmMessage" },
      acceptButtonText: { key: "restore" },
      cancelButtonText: { key: "cancel" },
      type: "warning",
    });
    if (!confirmed) return;
    try {
      await secrets.restoreVersion(data.secretId, version.id);
      toast.showToast({ variant: "success", message: t("secretVersionRestored") });
      await load(true);
    } catch (error) {
      log.error("secret restoration failed", error);
      validation.showError(error);
    }
  };

  const valueField = (id: string, value: string, isVisible: boolean, toggle: () => void) => (
    <FormField
      disableMargin
      label={t("value")}
      readOnly
      suffix={[
        <IconButton
          key="visibility"
          type="button"
          icon={isVisible ? "bwi-eye-slash" : "bwi-eye"}
          label={t("toggleVisibility")}
          onClick={toggle}
        />,
        <IconButton
          key="copy"
          type="button"
          icon="bwi-clone"
          label={t("copyValue")}
          onClick={() => copy(value)}
        />,
      ]}
    >
      <Input
        as="textarea"
        id={id}
        readOnly
        aria-readonly="true"
        rows={isVisible ? 3 : 1}
        value={isVisible ? value : MASKED_VALUE}
        className="tw-font-mono"
      />
    </FormField>
  );

  return (
    <Dialog title={data.name} background="alt" loading={loading}>
      {currentValue !== undefined && (
        <Section>
          <SectionHeader>
            <Typography as="h2" variant="h6">
              {t("currentVersion")}
            </Typography>
          </SectionHeader>
          <Card>
            <Typography as="p" variant="body1" className="tw-mb-1">
              {revisionDate ? formatMediumDate(revisionDate, i18n.translationLocale) : undefined}
            </Typography>
            <Typography
              as="p"
              variant="body2"
              className="tw-mb-3 tw-flex tw-items-center tw-gap-1.5"
            >
              <Icon name="bwi-user" />
              <span>{t("modifiedBy", currentAuthor || t("unknown"))}</span>
            </Typography>
            {valueField("secret-version_textarea_current-value", currentValue, currentVisible, () =>
              setCurrentVisible((value) => !value),
            )}
          </Card>
        </Section>
      )}
      <Section disableMargin>
        <SectionHeader>
          <Typography as="h2" variant="h6">
            {t("previousVersions")}
          </Typography>
        </SectionHeader>
        {rows.length === 0 ? (
          <Typography as="p" variant="body2">
            {t("noVersionHistory")}
          </Typography>
        ) : (
          <AccordionGroup variant="subtle">
            {rows.map((version) => {
              const shown = visible.has(version.id);
              return (
                <Accordion
                  key={version.id}
                  title={formatMediumDate(version.versionDate, i18n.translationLocale)}
                  size="sm"
                  onOpenChange={(open) => {
                    if (!open) {
                      setVisible((values) => {
                        const next = new Set(values);
                        next.delete(version.id);
                        return next;
                      });
                    }
                  }}
                >
                  {valueField(`secret-version-${version.id}`, version.value, shown, () => {
                    setVisible((values) => {
                      const next = new Set(values);
                      if (next.has(version.id)) {
                        next.delete(version.id);
                      } else {
                        next.add(version.id);
                      }
                      return next;
                    });
                  })}
                  <Typography as="p" variant="helper" className="tw-mb-3 tw-mt-1">
                    {t("modifiedBy", version.authorName || t("unknown"))}
                  </Typography>
                  <Button
                    type="button"
                    buttonType="secondary"
                    block
                    startIcon="bwi-refresh"
                    disabled={data.canWrite === false}
                    action={() => restore(version)}
                  >
                    {t("restoreThisVersion")}
                  </Button>
                </Accordion>
              );
            })}
          </AccordionGroup>
        )}
      </Section>
    </Dialog>
  );
}
