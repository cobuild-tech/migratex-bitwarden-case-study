import { useEffect, useMemo, useRef, useState } from "react";
import { of } from "rxjs";

import { AccountBillingApiServiceAbstraction } from "@bitwarden/common/billing/abstractions/account/account-billing-api.service.abstraction";
import { OrganizationBillingApiServiceAbstraction } from "@bitwarden/common/billing/abstractions/organizations/organization-billing-api.service.abstraction";
import { PaymentMethodType, TransactionType } from "@bitwarden/common/billing/enums";
import {
  BillingInvoiceResponse,
  BillingTransactionResponse,
} from "@bitwarden/common/billing/models/response/billing.response";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import {
  Button,
  Container,
  Link,
  Section,
  Table,
  TableCell,
  TableRow,
  Typography,
  cx,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useParams, useService } from "@bitwarden/react-core";

import { WebHeader } from "../web-header";

import { formatBillingDate, formatDollars } from "./billing-format";

const PAGE_SIZE = 5;

/** `BillingHistoryComponent.paymentMethodClasses`. */
export function paymentMethodClasses(type: PaymentMethodType): string[] {
  switch (type) {
    case PaymentMethodType.Card:
      return ["bwi-credit-card"];
    case PaymentMethodType.BankAccount:
    case PaymentMethodType.WireTransfer:
      return ["bwi-billing"];
    case PaymentMethodType.BitPay:
      return ["bwi-bitcoin text-warning"];
    case PaymentMethodType.PayPal:
      return ["bwi-paypal text-primary"];
    default:
      return [];
  }
}

export function useLocale(): string {
  const i18n = useService(I18nService);
  const locale$ = useMemo(() => i18n.locale$ ?? of(""), [i18n]);
  return useObservable(locale$, "");
}

function InvoiceRows({ invoices, locale }: { invoices: BillingInvoiceResponse[]; locale: string }) {
  const { t } = useI18n();
  return (
    <>
      {invoices.map((i, index) => (
        <TableRow key={`${i.id ?? ""}-${index}`}>
          <TableCell>{formatBillingDate(i.date, "mediumDate", locale)}</TableCell>
          <TableCell>
            {/* `appA11yTitle` sets both title and aria-label. */}
            <a
              href={i.pdfUrl}
              target="_blank"
              rel="noreferrer"
              className="tw-mr-2"
              title={t("downloadInvoice")}
              aria-label={t("downloadInvoice")}
            >
              <i className="bwi bwi-file-text" aria-hidden="true"></i>
            </a>
            <Link href={i.url} target="_blank" rel="noreferrer" title={t("viewInvoice")}>
              {t("invoiceNumber", i.number)}
            </Link>
          </TableCell>
          <TableCell>{formatDollars(i.amount, locale)}</TableCell>
          <TableCell className="tw-w-28">
            {i.paid ? (
              <span>
                <i className="bwi bwi-check tw-text-success" aria-hidden="true"></i> {t("paid")}
              </span>
            ) : (
              <span>
                <i className="bwi bwi-error tw-text-muted" aria-hidden="true"></i> {t("unpaid")}
              </span>
            )}
          </TableCell>
        </TableRow>
      ))}
    </>
  );
}

export type BillingHistoryProps = {
  openInvoices: BillingInvoiceResponse[] | null | undefined;
  paidInvoices: BillingInvoiceResponse[] | null | undefined;
  transactions: BillingTransactionResponse[] | null | undefined;
};

/**
 * React port of `app-billing-history` (`billing/shared/billing-history.component.ts`). The
 * Angular component stays for org billing (u21).
 */
export function BillingHistory({ openInvoices, paidInvoices, transactions }: BillingHistoryProps) {
  const { t } = useI18n();
  const locale = useLocale();

  return (
    <>
      <Section>
        <Typography as="h3" variant="h3">
          {t("unpaid")} {t("invoices")}
        </Typography>
        {(!openInvoices || !openInvoices.length) && (
          <Typography as="p" variant="body1">
            {t("noUnpaidInvoices")}
          </Typography>
        )}
        <Table>
          <InvoiceRows invoices={openInvoices ?? []} locale={locale} />
        </Table>
      </Section>
      <Section>
        <Typography as="h3" variant="h3">
          {t("paid")} {t("invoices")}
        </Typography>
        {(!paidInvoices || !paidInvoices.length) && (
          <Typography as="p" variant="body1">
            {t("noPaidInvoices")}
          </Typography>
        )}
        <Table>
          <InvoiceRows invoices={paidInvoices ?? []} locale={locale} />
        </Table>
      </Section>
      <Section>
        <Typography as="h3" variant="h3">
          {t("transactions")}
        </Typography>
        {(!transactions || !transactions.length) && (
          <Typography as="p" variant="body1">
            {t("noTransactions")}
          </Typography>
        )}
        {transactions && transactions.length > 0 && (
          <Table>
            {transactions.map((tx, index) => (
              <TableRow key={`${tx.createdDate}-${index}`}>
                <TableCell>{formatBillingDate(tx.createdDate, "mediumDate", locale)}</TableCell>
                <TableCell>
                  {(tx.type === TransactionType.Charge || tx.type === TransactionType.Credit) && (
                    <span>{t("chargeNoun")}</span>
                  )}
                  {tx.type === TransactionType.Refund && <span>{t("refundNoun")}</span>}
                </TableCell>
                <TableCell>
                  {tx.paymentMethodType ? (
                    <i
                      className={cx("bwi bwi-fw", paymentMethodClasses(tx.paymentMethodType))}
                      aria-hidden="true"
                    ></i>
                  ) : null}{" "}
                  {tx.details}
                </TableCell>
                {/* Angular passes `'' | i18n` as the title when not refunded; kept for parity. */}
                <TableCell
                  className={cx(tx.refunded && "text-strike")}
                  title={t(tx.refunded ? "refunded" : "")}
                >
                  {formatDollars(tx.amount, locale)}
                </TableCell>
              </TableRow>
            ))}
          </Table>
        )}
        <small className="tw-text-muted">* {t("chargesStatement", "BITWARDEN")}</small>
      </Section>
    </>
  );
}

type HistoryState = {
  openInvoices: BillingInvoiceResponse[];
  paidInvoices: BillingInvoiceResponse[];
  transactions: BillingTransactionResponse[];
  hasAdditionalHistory: boolean;
};

/**
 * React port of `BillingHistoryViewComponent`
 * (`billing/individual/billing-history-view.component.ts`), `#/settings/subscription/billing-history`.
 */
export function BillingHistoryViewPage() {
  const { t } = useI18n();
  const platform = useService(PlatformUtilsService);
  const billingApi = useService(AccountBillingApiServiceAbstraction);
  const navigate = useNavigate();

  const [history, setHistory] = useState<HistoryState>({
    openInvoices: [],
    paidInvoices: [],
    transactions: [],
    hasAdditionalHistory: false,
  });
  // `ngOnInit` starts loading before the first render, so the spinner shows from the start.
  const [loading, setLoading] = useState(() => !platform.isSelfHost());
  const [firstLoaded, setFirstLoaded] = useState(false);
  // The class fields Angular reads synchronously: the re-entrancy guard and the paging cursors.
  const loadingRef = useRef(false);
  const historyRef = useRef(history);
  const mounted = useRef(true);

  const load = async (): Promise<void> => {
    if (loadingRef.current) {
      return;
    }
    loadingRef.current = true;
    setLoading(true);
    const current = historyRef.current;

    const openInvoicesPromise = billingApi.getBillingInvoices(
      "open",
      current.openInvoices.length > 0
        ? current.openInvoices[current.openInvoices.length - 1].id
        : null,
    );
    const paidInvoicesPromise = billingApi.getBillingInvoices(
      "paid",
      current.paidInvoices.length > 0
        ? current.paidInvoices[current.paidInvoices.length - 1].id
        : null,
    );
    const transactionsPromise = billingApi.getBillingTransactions(
      current.transactions.length > 0
        ? current.transactions[current.transactions.length - 1].createdDate
        : null,
    );

    // As in Angular, a rejected request leaves `loading` stuck on, which blocks further loads.
    const openInvoices = await openInvoicesPromise;
    const paidInvoices = await paidInvoicesPromise;
    const transactions = await transactionsPromise;

    const next: HistoryState = {
      openInvoices: [...current.openInvoices, ...openInvoices],
      paidInvoices: [...current.paidInvoices, ...paidInvoices],
      transactions: [...current.transactions, ...transactions],
      hasAdditionalHistory:
        openInvoices.length >= PAGE_SIZE ||
        paidInvoices.length >= PAGE_SIZE ||
        transactions.length >= PAGE_SIZE,
    };
    historyRef.current = next;
    loadingRef.current = false;
    if (mounted.current) {
      setHistory(next);
      setLoading(false);
    }
  };

  useEffect(() => {
    mounted.current = true;
    if (platform.isSelfHost()) {
      void navigate(["/settings/subscription"]);
      return;
    }
    void load().then(() => {
      if (mounted.current) setFirstLoaded(true);
    });
    return () => {
      mounted.current = false;
    };
    // Runs once, like `ngOnInit`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <div className="tw-flex tw-justify-between tw-mb-2 tw-pb-2 tw-mt-6">
        <Typography as="h2" variant="h2">
          {t("billingHistory")}
        </Typography>
      </div>
      {!firstLoaded && loading && (
        <>
          <i
            className="bwi bwi-spinner bwi-spin tw-text-muted"
            title={t("loading")}
            aria-hidden="true"
          ></i>
          <span className="tw-sr-only">{t("loading")}</span>
        </>
      )}
      {/* `*ngIf="openInvoices || paidInvoices || transactions"` is always true (arrays). */}
      <BillingHistory
        openInvoices={history.openInvoices}
        paidInvoices={history.paidInvoices}
        transactions={history.transactions}
      />
      {history.hasAdditionalHistory && (
        <Button
          type="button"
          buttonType="secondary"
          onClick={(): void => {
            void load();
          }}
        >
          {t("loadMore")}
        </Button>
      )}
    </>
  );
}

/** React port of the organization billing history route. */
export function OrganizationBillingHistoryPage() {
  const { t } = useI18n();
  const { organizationId } = useParams();
  const billingApi = useService(OrganizationBillingApiServiceAbstraction);
  const [history, setHistory] = useState<HistoryState>({
    openInvoices: [],
    paidInvoices: [],
    transactions: [],
    hasAdditionalHistory: false,
  });
  const [loading, setLoading] = useState(true);
  const [firstLoaded, setFirstLoaded] = useState(false);
  const loadingRef = useRef(false);
  const historyRef = useRef(history);
  const mounted = useRef(true);

  const load = async (): Promise<void> => {
    if (loadingRef.current || !organizationId) return;
    loadingRef.current = true;
    setLoading(true);
    const current = historyRef.current;
    const [openInvoices, paidInvoices, transactions] = await Promise.all([
      billingApi.getBillingInvoices(
        organizationId,
        "open",
        current.openInvoices.length
          ? current.openInvoices[current.openInvoices.length - 1].id
          : null,
      ),
      billingApi.getBillingInvoices(
        organizationId,
        "paid",
        current.paidInvoices.length
          ? current.paidInvoices[current.paidInvoices.length - 1].id
          : null,
      ),
      billingApi.getBillingTransactions(
        organizationId,
        current.transactions.length
          ? current.transactions[current.transactions.length - 1].createdDate
          : null,
      ),
    ]);
    const next: HistoryState = {
      openInvoices: [...current.openInvoices, ...openInvoices],
      paidInvoices: [...current.paidInvoices, ...paidInvoices],
      transactions: [...current.transactions, ...transactions],
      // Preserve the existing organization page's behavior. It intentionally differs from the
      // individual history page and is covered as a rollback/parity contract.
      hasAdditionalHistory:
        openInvoices.length <= PAGE_SIZE ||
        paidInvoices.length <= PAGE_SIZE ||
        transactions.length <= PAGE_SIZE,
    };
    historyRef.current = next;
    loadingRef.current = false;
    if (mounted.current) {
      setHistory(next);
      setLoading(false);
    }
  };

  useEffect(() => {
    mounted.current = true;
    void load().then(() => {
      if (mounted.current) setFirstLoaded(true);
    });
    return () => {
      mounted.current = false;
    };
    // The route host is recreated when the organization route changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <WebHeader title={t("billingHistory")} />
      <Container>
        {!firstLoaded && loading && (
          <>
            <i
              className="bwi bwi-spinner bwi-spin tw-text-muted"
              title={t("loading")}
              aria-hidden="true"
            ></i>
            <span className="tw-sr-only">{t("loading")}</span>
          </>
        )}
        <BillingHistory
          openInvoices={history.openInvoices}
          paidInvoices={history.paidInvoices}
          transactions={history.transactions}
        />
        {history.hasAdditionalHistory && (
          <Button
            type="button"
            buttonType="secondary"
            onClick={(): void => {
              void load();
            }}
          >
            {t("loadMore")}
          </Button>
        )}
      </Container>
    </>
  );
}
