import { Button } from "@bitwarden/react-components";
import { useI18n, useNavigate } from "@bitwarden/react-core";

/**
 * `#/authentication-timeout`: shown when an in-progress login session (2FA, new-device
 * verification) expires. Offers a single route back to `/login`.
 */
export function AuthenticationTimeoutPage() {
  const { t } = useI18n();
  const navigate = useNavigate();

  return (
    <>
      <p className="tw-text-center">{t("authenticationSessionTimedOut")}</p>
      <Button
        as="a"
        href="#/login"
        buttonType="primary"
        block
        onClick={(event) => {
          event.preventDefault();
          void navigate("/login");
        }}
      >
        {t("logIn")}
      </Button>
    </>
  );
}
