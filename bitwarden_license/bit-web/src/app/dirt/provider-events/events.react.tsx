import { ChangeEvent, useCallback, useEffect, useRef, useState } from "react";
import { firstValueFrom, switchMap } from "rxjs";

import { UserNamePipe } from "@bitwarden/angular/pipes/user-name.pipe";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { ProviderApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/provider/provider-api.service.abstraction";
import { ProviderService } from "@bitwarden/common/admin-console/abstractions/provider.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { EventResponse, EventView } from "@bitwarden/common/dirt/event-logs";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ToastService } from "@bitwarden/components";
import { Button, FormField, Input, Table, TableCell, TableRow } from "@bitwarden/react-components";
import { useI18n, useNavigate, useParams, useService } from "@bitwarden/react-core";
import { EventOptions, EventService } from "@bitwarden/web-vault/app/dirt/event-logs";
import { EventExportService } from "@bitwarden/web-vault/app/tools/event-export";
import { EventMessage, formatMedium } from "@bitwarden/web-vault/react/reports/organization-events";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

type ProviderEventUser = { name: string; email?: string };

/** Provider `EventsComponent.getUserName`. */
export function resolveProviderEventUser(
  r: EventResponse,
  userId: string | null,
  providerUsers: Map<string, ProviderEventUser>,
): ProviderEventUser | string | null {
  if (r.installationId != null) {
    // Angular returns a bare string here; `user.name` is then undefined (quirk kept).
    return `Installation: ${r.installationId}`;
  }
  if (userId != null && providerUsers.has(userId)) return providerUsers.get(userId)!;
  return null;
}

/** Remount per provider, like Angular re-running its `parent.parent.params` subscription. */
export function ProviderEventsPage() {
  const { providerId = "" } = useParams();
  return <ProviderEvents key={providerId} providerId={providerId} />;
}

function ProviderEvents({ providerId }: { providerId: string }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const i18n = useService(I18nService);
  const api = useService(ApiService);
  const providerApi = useService(ProviderApiServiceAbstraction);
  const providers = useService(ProviderService);
  const accounts = useService(AccountService);
  const config = useService(ConfigService);
  const eventService = useService(EventService);
  const exportService = useService(EventExportService);
  const fileDownload = useService(FileDownloadService);
  const toast = useService(ToastService);
  const log = useService(LogService);

  const [defaults] = useState(() => eventService.getDefaultDateFilters());
  const [start, setStart] = useState<string>(defaults[0]);
  const [end, setEnd] = useState<string>(defaults[1]);
  const [dirtyDates, setDirtyDates] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [events, setEvents] = useState<EventView[]>([]);
  const [continuationToken, setContinuationToken] = useState<string | null>(null);
  const providerUsers = useRef(new Map<string, ProviderEventUser>());
  const orgNames = useRef(new Map<string, string>());
  const eventsRef = useRef<EventView[]>([]);
  const tokenRef = useRef<string | null>(null);
  const datesRef = useRef({ start, end });
  useEffect(() => {
    datesRef.current = { start, end };
  }, [start, end]);

  const loadAndParse = useCallback(
    async (from: string, to: string, token: string | null) => {
      const response = await api.getEventsProvider(providerId, from, to, token);
      const parsed = await Promise.all(
        response.data.map(async (r) => {
          const userId = r.actingUserId == null ? r.userId : r.actingUserId;
          const options = new EventOptions();
          // Base `initBase` looks up `organizationId` in the route; providers have none, so
          // `canUseSM` stays false and no member ids are linkable.
          options.disableLink = true;
          options.linkableMemberIds = new Set<string>();
          options.getOrganizationName = (ev) =>
            ev.providerOrganizationId ? orgNames.current.get(ev.providerOrganizationId) : undefined;
          const info = await eventService.getEventInfo(r, options);
          const user = resolveProviderEventUser(
            r,
            userId,
            providerUsers.current,
          ) as ProviderEventUser | null;
          return new EventView({
            message: info.message,
            humanReadableMessage: info.humanReadableMessage,
            appIcon: info.appIcon,
            appName: info.appName,
            userId,
            actingUserId: r.actingUserId,
            userName: user != null ? user.name : i18n.t("unknown"),
            userEmail: user != null ? user.email : "",
            date: r.date,
            ip: r.ipAddress,
            type: r.type,
            installationId: r.installationId,
            systemUser: r.systemUser,
            serviceAccountId: r.serviceAccountId,
          });
        }),
      );
      return { continuationToken: response.continuationToken, events: parsed };
    },
    [api, eventService, i18n, providerId],
  );

  const parseDates = useCallback(() => {
    try {
      return eventService.formatDateFilters(datesRef.current.start, datesRef.current.end);
    } catch {
      toast.showToast({
        variant: "error",
        title: i18n.t("errorOccurred"),
        message: i18n.t("invalidDateRange"),
      });
      return null;
    }
  }, [eventService, i18n, toast]);

  const loadEvents = useCallback(
    async (clearExisting: boolean) => {
      const dates = parseDates();
      if (dates == null) return;
      setLoading(true);
      const result = await loadAndParse(
        dates[0],
        dates[1],
        clearExisting ? null : tokenRef.current,
      );
      tokenRef.current = result.continuationToken;
      setContinuationToken(result.continuationToken);
      const next =
        !clearExisting && eventsRef.current.length > 0
          ? [...eventsRef.current, ...result.events]
          : result.events;
      eventsRef.current = next;
      setEvents(next);
      setDirtyDates(false);
      setLoading(false);
    },
    [loadAndParse, parseDates],
  );

  useEffect(() => {
    let current = true;
    void (async () => {
      const provider = await firstValueFrom(
        accounts.activeAccount$.pipe(
          getUserId,
          switchMap((userId) => providers.get$(providerId, userId)),
        ),
      );
      if (!current) return;
      if (provider == null || !provider.useEvents) {
        void navigate(`/providers/${providerId}`);
        return;
      }
      const pipe = new UserNamePipe();
      const response = await api.getProviderUsers(providerId);
      response.data.forEach((u) => {
        providerUsers.current.set(u.userId, { name: pipe.transform(u), email: u.email });
      });
      // Only needed for client org names in event copy, gated behind VFO1.
      if (await config.getFeatureFlag(FeatureFlag.VFO1Foundation)) {
        const orgs = await providerApi.getProviderOrganizations(providerId);
        orgs.data.forEach((o) => orgNames.current.set(o.id, o.organizationName));
      }
      if (!current) return;
      await loadEvents(true);
      if (current) setLoaded(true);
    })();
    return () => {
      current = false;
    };
  }, [accounts, api, config, loadEvents, navigate, providerApi, providerId, providers]);

  const refreshEvents = () => loadEvents(true);
  const loadMoreEvents = () => loadEvents(false);
  const exportEvents = async () => {
    if (dirtyDates) return;
    setLoading(true);
    const dates = parseDates();
    // Angular returns here with `loading` left true.
    if (dates == null) return;
    try {
      let token = tokenRef.current;
      let all = [...eventsRef.current];
      while (token != null) {
        const result = await loadAndParse(dates[0], dates[1], token);
        token = result.continuationToken;
        all = all.concat(result.events);
      }
      const data = await exportService.getEventExport(all);
      fileDownload.download({
        fileName: exportService.getFileName("provider-events", "csv"),
        blobData: data,
        blobOptions: { type: "text/plain" },
      });
    } catch (e) {
      log.error(`Handled exception: ${e}`);
    }
    setLoading(false);
  };

  return (
    <>
      <WebHeader title={t("eventLogs")} />
      <div className="tw-mb-4">
        <div className="tw-mt-4 tw-flex tw-items-center">
          <FormField label={t("startDate")}>
            <Input
              type="datetime-local"
              placeholder={t("startDate")}
              value={start ?? ""}
              onChange={(e: ChangeEvent<HTMLInputElement>) => {
                setStart(e.currentTarget.value);
                setDirtyDates(true);
              }}
            />
          </FormField>
          <span className="tw-mx-2">-</span>
          <FormField label={t("endDate")}>
            <Input
              type="datetime-local"
              placeholder={t("endDate")}
              value={end ?? ""}
              onChange={(e: ChangeEvent<HTMLInputElement>) => {
                setEnd(e.currentTarget.value);
                setDirtyDates(true);
              }}
            />
          </FormField>
          <form onSubmit={(e) => e.preventDefault()}>
            <Button
              className="tw-mx-3 tw-mt-1"
              type="button"
              buttonType="primary"
              action={refreshEvents}
            >
              {t("refresh")}
            </Button>
          </form>
          <form onSubmit={(e) => e.preventDefault()}>
            <Button
              type="button"
              className="tw-mt-1"
              action={exportEvents}
              disabled={dirtyDates}
              endIcon="bwi-import"
            >
              {t("exportVerb")}
            </Button>
          </form>
        </div>
      </div>
      {!loaded ? (
        <>
          <i className="bwi bwi-lg bwi-spin bwi-spinner tw-text-muted" aria-hidden="true" />
          <span className="tw-sr-only">{t("loading")}</span>
        </>
      ) : (
        <>
          {events.length === 0 ? (
            <p>{t("noEventsInList")}</p>
          ) : (
            <Table
              data-testid="events-table"
              data={events}
              header={
                <tr>
                  <th {...{ bitcell: "" }} className="tw-p-3">
                    {t("timestamp")}
                  </th>
                  <th {...{ bitcell: "" }} className="tw-p-3">
                    {t("device")}
                  </th>
                  <th {...{ bitcell: "" }} className="tw-p-3">
                    {t("user")}
                  </th>
                  <th {...{ bitcell: "" }} className="tw-p-3">
                    {t("event")}
                  </th>
                </tr>
              }
            >
              {(rows) =>
                rows.map((e, i) => (
                  <TableRow key={i} alignContent="top">
                    <TableCell className="tw-whitespace-nowrap">
                      {formatMedium(e.date, i18n.translationLocale)}
                    </TableCell>
                    <TableCell>
                      <i className={`bwi bwi-lg tw-text-muted ${e.appIcon}`} aria-hidden="true" />
                      <span className="tw-sr-only">
                        {e.appName}, {e.ip}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span title={e.userEmail}>{e.userName}</span>
                    </TableCell>
                    <TableCell>
                      <EventMessage html={e.message} />
                    </TableCell>
                  </TableRow>
                ))
              }
            </Table>
          )}
          {continuationToken && (
            <Button type="button" buttonType="primary" action={loadMoreEvents}>
              {loading && (
                <i className="bwi bwi-lg bwi-spin bwi-spinner tw-text-muted" aria-hidden="true" />
              )}
              <span>{t("loadMore")}</span>
            </Button>
          )}
        </>
      )}
    </>
  );
}
