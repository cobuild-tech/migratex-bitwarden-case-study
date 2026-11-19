import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatDate } from "@angular/common";

import { EventResponse, EventView } from "@bitwarden/common/dirt/event-logs";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import {
  Button,
  FormField,
  Input,
  Table,
  TableCell,
  TableRow,
  ToastService,
} from "@bitwarden/react-components";
import { useI18n, useParams, useService } from "@bitwarden/react-core";
import { EventMessage } from "@bitwarden/web-vault/react/reports/organization-events";
import {
  EventOptions,
  EventService,
} from "@bitwarden/web-vault/app/dirt/event-logs/services/event.service";
import { EventExportService } from "@bitwarden/web-vault/app/tools/event-export";

import { ServiceAccountEventLogApiService } from "./service-account-event-log-api.service";

/** React event-log tab for one machine account, including pagination and CSV export. */
export function ServiceAccountEventsPage() {
  const { t } = useI18n();
  const { serviceAccountId } = useParams();
  const api = useService(ServiceAccountEventLogApiService);
  const eventsService = useService(EventService);
  const exporter = useService(EventExportService);
  const downloads = useService(FileDownloadService);
  const i18n = useService(I18nService);
  const toast = useService(ToastService);
  const log = useService(LogService);
  const [defaults] = useState(() => eventsService.getDefaultDateFilters());
  const [start, setStart] = useState(defaults[0]);
  const [end, setEnd] = useState(defaults[1]);
  const [dirty, setDirty] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [events, setEvents] = useState<EventView[]>([]);
  const [token, setToken] = useState<string | null>(null);
  const eventsRef = useRef<EventView[]>([]);
  const tokenRef = useRef<string | null>(null);
  const dates = useRef({ start, end });
  useEffect(() => {
    dates.current = { start, end };
  }, [end, start]);
  const parseDates = useCallback(() => {
    try {
      return eventsService.formatDateFilters(dates.current.start, dates.current.end);
    } catch {
      toast.showToast({
        variant: "error",
        title: t("errorOccurred"),
        message: t("invalidDateRange"),
      });
      return null;
    }
  }, [eventsService, t, toast]);
  const loadAndParse = useCallback(
    async (continuation: string | null) => {
      const range = parseDates();
      if (!range) return null;
      const response = await api.getEvents(serviceAccountId!, range[0], range[1], continuation!);
      const parsed = await Promise.all(
        response.data.map(async (event: EventResponse) => {
          const info = await eventsService.getEventInfo(event, new EventOptions());
          return new EventView({
            message: info.message,
            humanReadableMessage: info.humanReadableMessage,
            appIcon: info.appIcon,
            appName: info.appName,
            userId: event.actingUserId ?? event.userId,
            actingUserId: event.actingUserId,
            userName: `${t("machineAccount")} ${serviceAccountId}`,
            userEmail: "",
            date: event.date,
            ip: event.ipAddress,
            type: event.type,
            installationId: event.installationId,
            systemUser: event.systemUser,
            serviceAccountId: event.serviceAccountId,
          });
        }),
      );
      return { events: parsed, continuationToken: response.continuationToken };
    },
    [api, eventsService, parseDates, serviceAccountId, t],
  );
  const load = useCallback(
    async (clear: boolean) => {
      const result = await loadAndParse(clear ? null : tokenRef.current);
      if (!result) return;
      tokenRef.current = result.continuationToken;
      setToken(result.continuationToken);
      const next = clear ? result.events : [...eventsRef.current, ...result.events];
      eventsRef.current = next;
      setEvents(next);
      setDirty(false);
      setLoaded(true);
    },
    [loadAndParse],
  );
  useEffect(() => {
    void load(true);
  }, [load]);
  const exportEvents = async () => {
    if (dirty) return;
    const range = parseDates();
    if (!range) return;
    try {
      let continuation = tokenRef.current;
      let all = [...eventsRef.current];
      while (continuation) {
        const result = await loadAndParse(continuation);
        if (!result) return;
        continuation = result.continuationToken;
        all = all.concat(result.events);
      }
      downloads.download({
        fileName: exporter.getFileName("machine-account-events", "csv"),
        blobData: await exporter.getEventExport(all),
        blobOptions: { type: "text/plain" },
      });
    } catch (error) {
      log.error(`Handled exception: ${error}`);
    }
  };
  const date = useMemo(
    () => (value: string | Date) => formatDate(value, "medium", i18n.translationLocale),
    [i18n.translationLocale],
  );
  return (
    <>
      <div className="tw-mb-4">
        <div className="tw-mt-4 tw-flex tw-items-start">
          <FormField label={t("from")}>
            <Input
              type="datetime-local"
              value={start}
              onChange={(e: ChangeEvent<HTMLInputElement>) => {
                setStart(e.target.value);
                setDirty(true);
              }}
            />
          </FormField>
          <span className="tw-mx-2 tw-mt-7 tw-flex tw-h-10 tw-items-center">-</span>
          <FormField label={t("to")}>
            <Input
              type="datetime-local"
              value={end}
              onChange={(e: ChangeEvent<HTMLInputElement>) => {
                setEnd(e.target.value);
                setDirty(true);
              }}
            />
          </FormField>
          <div className="tw-mt-7">
            <Button
              className="tw-mx-3"
              type="button"
              buttonType="primary"
              action={() => load(true)}
            >
              {t("update")}
            </Button>
            <Button type="button" action={exportEvents} disabled={dirty} endIcon="bwi-sign-in">
              {t("exportVerb")}
            </Button>
          </div>
        </div>
      </div>
      {!loaded ? (
        <>
          <i className="bwi bwi-lg bwi-spin bwi-spinner tw-text-muted" />
          <span className="tw-sr-only">{t("loading")}</span>
        </>
      ) : events.length === 0 ? (
        <p>{t("noEventsInList")}</p>
      ) : (
        <Table
          data-testid="events-table"
          data={events}
          header={
            <tr>
              <th className="tw-p-3">{t("timestamp")}</th>
              <th className="tw-p-3">{t("client")}</th>
              <th className="tw-p-3">{t("event")}</th>
            </tr>
          }
        >
          {(rows) =>
            rows.map((event, index) => (
              <TableRow key={`${event.date}-${index}`} alignContent="top">
                <TableCell className="tw-whitespace-nowrap">{date(event.date)}</TableCell>
                <TableCell>
                  <span title={`${event.appName}, ${event.ip}`}>{event.appName}</span>
                </TableCell>
                <TableCell>
                  <EventMessage html={event.message} />
                </TableCell>
              </TableRow>
            ))
          }
        </Table>
      )}
      {token && (
        <Button type="button" buttonType="primary" action={() => load(false)}>
          {t("loadMore")}
        </Button>
      )}
    </>
  );
}
