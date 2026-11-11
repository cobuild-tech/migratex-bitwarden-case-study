import { ReactNode, useEffect, useMemo, useState } from "react";
import { firstValueFrom } from "rxjs";

import { AuditService } from "@bitwarden/common/abstractions/audit.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BreachAccountResponse } from "@bitwarden/common/dirt/models/response/breach-account.response";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import {
  BitForm,
  Breadcrumb,
  Breadcrumbs,
  Button,
  Callout,
  Container,
  FormField,
  Input,
  Validators,
  useBitField,
  useBitForm,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";
import { LogService } from "@bitwarden/logging";

import { WebHeader } from "../web-header";

import { ReportSurfaceState } from "./report-components";

type BreachForm = { email: string };

/** Angular sanitized the HIBP description. Render an allowlisted tree without innerHTML. */
export function SanitizedBreachDescription({ html }: { html: string }) {
  if (typeof DOMParser === "undefined") return <>{html}</>;
  const document = new DOMParser().parseFromString(html, "text/html");
  const renderNode = (node: Node, key: string): ReactNode => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const element = node as HTMLElement;
    if (["script", "style", "template"].includes(element.tagName.toLowerCase())) return null;
    const children = Array.from(element.childNodes).map((child, index) =>
      renderNode(child, `${key}-${index}`),
    );
    switch (element.tagName.toLowerCase()) {
      case "br":
        return <br key={key} />;
      case "b":
      case "strong":
        return <strong key={key}>{children}</strong>;
      case "i":
      case "em":
        return <em key={key}>{children}</em>;
      case "p":
        return <span key={key}>{children}</span>;
      case "a": {
        const href = element.getAttribute("href") ?? "";
        return /^https?:\/\//i.test(href) ? (
          <a key={key} href={href} target="_blank" rel="noreferrer noopener">
            {children}
          </a>
        ) : (
          <span key={key}>{children}</span>
        );
      }
      default:
        return <span key={key}>{children}</span>;
    }
  };
  return (
    <>{Array.from(document.body.childNodes).map((node, index) => renderNode(node, `${index}`))}</>
  );
}

function BreachResults({ email, accounts }: { email: string; accounts: BreachAccountResponse[] }) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  if (accounts.length === 0) {
    return (
      <Callout type="success" title={t("goodNews")}>
        {t("breachEmailNotFound", email)}
      </Callout>
    );
  }
  return (
    <>
      <Callout type="danger" title={t("breachFound")}>
        {t("breachEmailFound", email, accounts.length)}
      </Callout>
      <ul className="tw-list-none tw-flex-col tw-divide-x-0 tw-divide-y tw-divide-solid tw-divide-secondary-300 tw-rounded tw-border tw-border-solid tw-border-secondary-300 tw-p-0">
        {accounts.map((account) => (
          <li key={`${account.name}:${account.addedDate}`} className="tw-flex tw-gap-4 tw-p-4">
            <div className="tw-w-32 tw-flex-none">
              <img src={account.logoPath} alt="" className="tw-max-w-32 tw-items-stretch" />
            </div>
            <div className="tw-flex-auto">
              <h3 className="tw-text-lg">{account.title}</h3>
              <p>
                <SanitizedBreachDescription html={account.description} />
              </p>
              <p className="tw-mb-1">{t("compromisedData")}:</p>
              <ul>
                {account.dataClasses.map((value) => (
                  <li key={value}>{value}</li>
                ))}
              </ul>
            </div>
            <div className="tw-w-48 tw-flex-none">
              <dl>
                <dt>{t("website")}</dt>
                <dd>{account.domain}</dd>
                <dt>{t("affectedUsers")}</dt>
                <dd>{new Intl.NumberFormat(i18n.translationLocale).format(account.pwnCount)}</dd>
                <dt>{t("breachOccurred")}</dt>
                <dd>
                  {new Intl.DateTimeFormat(i18n.translationLocale, { dateStyle: "medium" }).format(
                    new Date(account.breachDate),
                  )}
                </dd>
                <dt>{t("breachReported")}</dt>
                <dd>
                  {new Intl.DateTimeFormat(i18n.translationLocale, { dateStyle: "medium" }).format(
                    new Date(account.addedDate),
                  )}
                </dd>
              </dl>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

export function BreachReportPage() {
  const { t } = useI18n();
  const audit = useService(AuditService);
  const accounts = useService(AccountService);
  const config = useService(ConfigService);
  const log = useService(LogService);
  const vfo1$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  const vfo1 = useObservable(vfo1$, false);
  const form = useBitForm<BreachForm>({ mode: "all", defaultValues: { email: "" } });
  const setFormValue = form.setValue;
  const email = useBitField({
    control: form.control,
    name: "email",
    validators: [Validators.required, Validators.email],
  });
  const [initializing, setInitializing] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [checkedEmail, setCheckedEmail] = useState<string | null>(null);
  const [breachedAccounts, setBreachedAccounts] = useState<BreachAccountResponse[]>([]);

  useEffect(() => {
    let current = true;
    log.info("[BreachReport] load start");
    void firstValueFrom(accounts.activeAccount$)
      .then((account) => {
        if (!current) return;
        setFormValue("email", account?.email ?? "");
        log.info("[BreachReport] load success");
      })
      .catch((cause) => {
        if (!current) return;
        setLoadError(true);
        log.error("[BreachReport] load failure", cause);
      })
      .finally(() => current && setInitializing(false));
    return () => {
      current = false;
    };
  }, [accounts, log, setFormValue]);

  const submit = async () => {
    form.markAllAsTouched();
    if (!(await form.trigger())) {
      log.warning("[BreachReport] submit blocked invalid form");
      return;
    }
    setError(false);
    setLoading(true);
    log.info("[BreachReport] breach check start");
    const normalized = form.getValues("email").toLowerCase();
    try {
      const results = await audit.breachedAccounts(normalized);
      setBreachedAccounts(results);
      log.info(`[BreachReport] breach check complete count=${results.length}`);
    } catch {
      setError(true);
      log.error("[BreachReport] breach check failure");
    } finally {
      setLoading(false);
      setCheckedEmail(normalized);
      log.info("[BreachReport] breach check finalize loading=false");
    }
  };

  const breadcrumbs = (
    <Breadcrumbs>
      <Breadcrumb icon="bwi-sliders" href="#/reports">
        {t("reports")}
      </Breadcrumb>
      {vfo1 && <Breadcrumb active>{t("dataBreachReport")}</Breadcrumb>}
    </Breadcrumbs>
  );
  return (
    <>
      <WebHeader title={t("dataBreachReport")} breadcrumbs={breadcrumbs} />
      <Container>
        {initializing ? (
          <ReportSurfaceState kind="loading" title={t("loading")} />
        ) : loadError ? (
          <ReportSurfaceState kind="error" title={t("reportError")} />
        ) : (
          <>
            <p>{t("breachDesc")}</p>
            <BitForm form={form} onSubmit={submit}>
              <FormField
                className="tw-w-1/2"
                disableMargin
                label={t("email")}
                control={email.control}
              >
                <Input {...email.field} type="text" />
              </FormField>
              <small className="tw-mb-4 tw-block tw-text-muted">{t("breachCheckEmail")}</small>
              <Button type="submit" buttonType="primary" formButton loading={loading}>
                {t("checkBreaches")}
              </Button>
            </BitForm>
            {!loading && checkedEmail && (
              <div className="tw-mt-4">
                {error ? (
                  <p>{t("reportError")}...</p>
                ) : (
                  <BreachResults email={checkedEmail} accounts={breachedAccounts} />
                )}
              </div>
            )}
          </>
        )}
      </Container>
    </>
  );
}
