import { useEffect, useRef, useState } from "react";

import { CreditCardIcon } from "@bitwarden/assets/svg";
import { BillingApiServiceAbstraction } from "@bitwarden/common/billing/abstractions";
import { InvoiceResponse } from "@bitwarden/common/billing/models/response/invoices.response";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import {
  Container,
  Link,
  StatusLockup,
  Svg,
  Table,
  TableCell,
  TableRow,
  Typography,
} from "@bitwarden/react-components";
import { useI18n, useParams, useService } from "@bitwarden/react-core";
import { BillingNotificationService } from "@bitwarden/web-vault/app/billing/services/billing-notification.service";
import {
  formatBillingDate,
  formatDollars,
} from "@bitwarden/web-vault/react/billing/billing-format";
import { useLocale } from "@bitwarden/web-vault/react/billing/billing-history";
import { Spinner } from "@bitwarden/web-vault/react/billing/self-hosted-subscription";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

import { titleCase } from "../subscription/provider-subscription.react";

/** `InvoicesComponent.expandInvoiceStatus`; other statuses return undefined (no status cell). */
export function expandInvoiceStatus(
  invoice: InvoiceResponse,
  now = new Date(),
): "open" | "unpaid" | "paid" | "uncollectible" | undefined {
  switch (invoice.status) {
    case "open":
      return new Date(invoice.dueDate) < now ? "unpaid" : "open";
    case "paid":
    case "uncollectible":
      return invoice.status;
  }
  return undefined;
}

/** React port of `ProviderBillingHistoryComponent` + `InvoicesComponent` + `NoInvoicesComponent`. */
export function ProviderBillingHistoryPage() {
  const { t } = useI18n();
  const { providerId = "" } = useParams();
  const billingApi = useService(BillingApiServiceAbstraction);
  const notifications = useService(BillingNotificationService);
  const fileDownload = useService(FileDownloadService);
  const locale = useLocale();
  const [invoices, setInvoices] = useState<InvoiceResponse[]>([]);
  const [loading, setLoading] = useState(true);

  // `InvoicesComponent.ngOnInit` loads once; a later provider id only changes the CSV export.
  const initial = useRef({ billingApi, notifications, providerId });
  useEffect(() => {
    let current = true;
    const { billingApi: api, notifications: notify, providerId: id } = initial.current;
    void (async () => {
      let response;
      try {
        response = await api.getProviderInvoices(id);
      } catch (error) {
        notify.handleError(error);
      }
      // Quirk kept: on error Angular reads `undefined.invoices`, the init rejects and the spinner
      // stays next to the empty state.
      if (!current || response == null) return;
      setInvoices(response.invoices);
      setLoading(false);
    })();
    return () => {
      current = false;
    };
  }, []);

  const runExport = async (invoice: InvoiceResponse) => {
    let blobData: string | undefined;
    try {
      blobData = await billingApi.getProviderClientInvoiceReport(providerId, invoice.id);
    } catch (error) {
      notifications.handleError(error);
    }
    const date = formatBillingDate(invoice.date, "yyyyMMdd", locale);
    // Quirk kept: a failed report still downloads with undefined data.
    fileDownload.download({
      fileName: `bitwarden_provider-billing-history_${date}_${invoice.number}`,
      blobData: blobData as string,
      blobOptions: { type: "text/csv" },
    });
  };

  const statusCell = (status: ReturnType<typeof expandInvoiceStatus>) => {
    switch (status) {
      case "open":
        return <span>{titleCase(t("open"))}</span>;
      case "unpaid":
        return (
          <span>
            <i className="bwi bwi-error tw-text-muted" aria-hidden="true"></i>{" "}
            {titleCase(t("unpaid"))}
          </span>
        );
      case "paid":
        return (
          <span>
            <i className="bwi bwi-check tw-text-success" aria-hidden="true"></i>{" "}
            {titleCase(t("paid"))}
          </span>
        );
      case "uncollectible":
        return (
          <span>
            <i className="bwi bwi-error tw-text-muted" aria-hidden="true"></i>{" "}
            {titleCase(t("uncollectible"))}
          </span>
        );
    }
  };

  return (
    <>
      <WebHeader title={t("billingHistory")} />
      <Container>
        <Typography variant="h3" as="h3">
          {t("invoices")}
        </Typography>
        <Typography variant="body1" as="p">
          {t("billingHistoryDescription")}
        </Typography>
        {loading ? (
          <Spinner />
        ) : (
          <Table
            header={
              <tr>
                <th {...{ bitcell: "" }} className="tw-p-3">
                  {t("date")}
                </th>
                <th {...{ bitcell: "" }} className="tw-p-3">
                  {t("invoice")}
                </th>
                <th {...{ bitcell: "" }} className="tw-p-3">
                  {t("total")}
                </th>
                <th {...{ bitcell: "" }} className="tw-p-3">
                  {t("status")}
                </th>
                <th {...{ bitcell: "" }} className="tw-p-3">
                  {t("clientDetails")}
                </th>
              </tr>
            }
          >
            {invoices.map((invoice, index) => {
              const status = expandInvoiceStatus(invoice);
              return (
                <TableRow key={`${invoice.id}-${index}`}>
                  <TableCell>{formatBillingDate(invoice.date, "mediumDate", locale)}</TableCell>
                  <TableCell>
                    <a href={invoice.url} target="_blank" rel="noreferrer" title={t("viewInvoice")}>
                      {invoice.number}
                    </a>
                  </TableCell>
                  <TableCell>{formatDollars(invoice.total, locale)}</TableCell>
                  {status && <TableCell>{statusCell(status)}</TableCell>}
                  <TableCell>
                    <Link as="button" type="button" onClick={() => void runExport(invoice)}>
                      <span className="tw-font-normal">{t("downloadCSV")}</span>
                    </Link>
                  </TableCell>
                </TableRow>
              );
            })}
          </Table>
        )}
        {invoices.length === 0 && (
          <div className="tw-mt-10">
            <StatusLockup
              graphic={<Svg content={CreditCardIcon} />}
              title={t("noInvoicesToList")}
            />
          </div>
        )}
      </Container>
    </>
  );
}
