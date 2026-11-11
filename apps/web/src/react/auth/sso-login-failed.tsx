import { useEffect, useRef, useState } from "react";

import { AnonLayoutWrapperDataService } from "@bitwarden/components";
import { Button, Typography } from "@bitwarden/react-components";
import { useI18n, useNavigate, useQueryParams, useService } from "@bitwarden/react-core";

import { getSsoLoginFailedUi } from "../../app/auth/sso/get-sso-login-failed-ui.func";
import { isSsoLoginFailedErrorKind } from "../../app/auth/sso/sso-login-failed-error-kind.type";

/**
 * `#/sso-login-failed`: terminal page for SSO-login failure states. The `kind` query param picks
 * the variant through `getSsoLoginFailedUi`; an unrecognized or missing kind redirects to /login.
 */
export function SsoLoginFailedPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryParams = useQueryParams();
  const initialQuery = useRef(queryParams);
  const layout = useService(AnonLayoutWrapperDataService);

  const [bodyMessage, setBodyMessage] = useState("");

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // Read once, as Angular's `ngOnInit` reads the first query-param emission.
    const query = initialQuery.current;
    if (!isSsoLoginFailedErrorKind(query.kind)) {
      void navigate(["/login"]);
      return;
    }
    const ui = getSsoLoginFailedUi(query.kind, query);
    layout.setAnonLayoutWrapperData(ui.anonLayoutData);
    const [p1, p2, p3] = ui.bodyMessage.placeholders ?? [];
    setBodyMessage(t(ui.bodyMessage.key, p1, p2, p3));
  }, [layout, navigate, t]);

  return (
    <>
      <Typography as="p" variant="body1" className="tw-text-main tw-mb-4 tw-text-center">
        {bodyMessage}
      </Typography>
      <div className="tw-flex tw-justify-center">
        <Button
          as="a"
          href="#/login"
          buttonType="primary"
          data-testid="sso-login-failed-return-button"
          onClick={(event) => {
            event.preventDefault();
            void navigate("/login");
          }}
        >
          {t("returnToLogin")}
        </Button>
      </div>
    </>
  );
}
