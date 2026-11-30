import { Link, Typography } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";
import {
  EnabledSwitch,
  enabledOnlyValues,
} from "@bitwarden/web-vault/react/admin-console/policies/editors/simple-toggle";
import { ReactPolicyEditor } from "@bitwarden/web-vault/react/admin-console/policies/policy-editor";

/** React port of `ActivateAutofillPolicyComponent`. */
export const activateAutofillPolicyEditor: ReactPolicyEditor<null> = {
  defaultValues: enabledOnlyValues,
  Fields: function ActivateAutofillPolicyFields() {
    const { t } = useI18n();
    return (
      <>
        <Typography as="p" variant="body1">
          {t("activateAutofillPolicyDescV3")}{" "}
          <Link
            href="https://bitwarden.com/help/auto-fill-browser/#on-page-load"
            target="_blank"
            rel="noreferrer"
          >
            {t("exploitAutofillOnPageLoad")}
          </Link>
          .
        </Typography>
        <EnabledSwitch />
      </>
    );
  },
};
