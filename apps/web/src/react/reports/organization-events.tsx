import {
  ChangeEvent,
  MouseEvent,
  ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { formatDate } from "@angular/common";
import { firstValueFrom, lastValueFrom, map, of, switchMap } from "rxjs";

import { OrganizationUserApiService } from "@bitwarden/admin-console/common";
import { UserNamePipe } from "@bitwarden/angular/pipes/user-name.pipe";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { ProviderService } from "@bitwarden/common/admin-console/abstractions/provider.service";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { OrganizationSubscriptionResponse } from "@bitwarden/common/billing/models/response/organization-subscription.response";
import {
  EventResponse,
  EventSystemUser,
  EventType,
  EventView,
} from "@bitwarden/common/dirt/event-logs";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { DialogService, ToastService } from "@bitwarden/components";
import {
  Badge,
  Button,
  Callout,
  DialogService as ReactDialogService,
  FormField,
  Input,
  Table,
  TableCell,
  TableRow,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useParams, useService } from "@bitwarden/react-core";

import { openEntityEventsDialog } from "../../app/dirt/event-logs/components/entity-events/entity-events.component";
import { placeholderEvents } from "../../app/dirt/event-logs/components/placeholder-events";
import {
  collectLinkableMemberIds,
  isLinkableMember,
  ResolvedMember,
  resolveSendAccessMember,
} from "../../app/dirt/event-logs/components/send-access-member";
import {
  EventOptions,
  EventService,
  MEMBER_EVENTS_HREF_PREFIX,
  SEND_EVENTS_HREF_PREFIX,
} from "../../app/dirt/event-logs/services/event.service";
import { EventExportService } from "../../app/tools/event-export";
import { WebHeader } from "../web-header";
import {
  ChangePlanDialogResultType,
  openReactChangePlanDialog,
} from "../billing/change-plan-dialog";

const EVENT_SYSTEM_USER_TO_TRANSLATION: Record<EventSystemUser, string | null> = {
  [EventSystemUser.SCIM]: null,
  [EventSystemUser.DomainVerification]: "domainVerification",
  [EventSystemUser.PublicApi]: "publicApi",
  [EventSystemUser.BitwardenPortal]: "system",
};

const shortId = (id: string | null | undefined) => id?.substring(0, 8);

/**
 * Angular binds `[innerHTML]` (sanitized). The message is built by `EventService` from anchors,
 * `<code>` and text; render that subset as React nodes and drop everything else.
 */
export function EventMessage({ html }: { html: string }) {
  if (typeof DOMParser === "undefined") return <>{html}</>;
  const parsed = new DOMParser().parseFromString(html ?? "", "text/html");
  const render = (node: Node, key: string): ReactNode => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const element = node as HTMLElement;
    const tag = element.tagName.toLowerCase();
    if (["script", "style", "template", "iframe", "object"].includes(tag)) return null;
    const children = Array.from(element.childNodes).map((child, i) => render(child, `${key}-${i}`));
    switch (tag) {
      case "code":
        return <code key={key}>{children}</code>;
      case "b":
      case "strong":
        return <strong key={key}>{children}</strong>;
      case "i":
      case "em":
        return <em key={key}>{children}</em>;
      case "a": {
        const href = element.getAttribute("href") ?? "";
        const safe = href.startsWith("#") || /^https?:\/\//i.test(href);
        return (
          <a key={key} href={safe ? href : undefined} title={element.title || undefined}>
            {children}
          </a>
        );
      }
      default:
        return <span key={key}>{children}</span>;
    }
  };
  return <>{Array.from(parsed.body.childNodes).map((n, i) => render(n, `${i}`))}</>;
}

/** Angular `date: "medium"` with the app `LOCALE_ID` (`i18nService.translationLocale`). */
export function formatMedium(value: string | Date, locale: string) {
  try {
    return formatDate(value, "medium", locale);
  } catch {
    return String(value);
  }
}

/** Remount per organization, like Angular re-running its `route.params` pipeline. */
export function OrganizationEventsPage() {
  const { organizationId } = useParams() as { organizationId: string };
  return <OrganizationEvents key={organizationId} organizationId={organizationId} />;
}

/** `EventsComponent.getUserName`. */
export function resolveEventUser(
  r: EventResponse,
  userId: string | null,
  org: Pick<Organization, "providerId" | "providerName">,
  members: Map<string, ResolvedMember>,
  i18n: Pick<I18nService, "t">,
): { name: string; email?: string } | null {
  const sendAccess = resolveSendAccessMember(r, members, i18n as I18nService);
  if (sendAccess != null) return sendAccess;
  if (r.installationId != null) return { name: `Installation: ${r.installationId}` };
  if (userId != null) {
    if (members.has(userId)) return members.get(userId)!;
    if (r.providerId != null && r.providerId === org.providerId) {
      return { name: org.providerName };
    }
  }
  if (r.systemUser != null) {
    const key = EVENT_SYSTEM_USER_TO_TRANSLATION[r.systemUser];
    return { name: key ? i18n.t(key) : EventSystemUser[r.systemUser] };
  }
  if (r.serviceAccountId) {
    return { name: i18n.t("machineAccount") + " " + shortId(r.serviceAccountId) };
  }
  return null;
}

/** Delegated message click target (`onEventMessageClick`): the closest anchor's id link. */
export function eventMessageLink(
  target: EventTarget | null,
): { kind: "send" | "member"; id: string } | null {
  const href = (target as HTMLElement | null)?.closest?.("a")?.getAttribute("href");
  if (href == null) return null;
  if (href.startsWith(SEND_EVENTS_HREF_PREFIX)) {
    return { kind: "send", id: href.slice(SEND_EVENTS_HREF_PREFIX.length) };
  }
  if (href.startsWith(MEMBER_EVENTS_HREF_PREFIX)) {
    return { kind: "member", id: href.slice(MEMBER_EVENTS_HREF_PREFIX.length) };
  }
  return null;
}

/** `EventsComponent.isSendAccessMemberLink`. */
export function isSendAccessMemberLink(e: EventView, members: Map<string, ResolvedMember>) {
  return (
    (e.type === EventType.Send_Accessed_Text || e.type === EventType.Send_Accessed_File) &&
    isLinkableMember(e.actingUserId, members)
  );
}

function OrganizationEvents({ organizationId }: { organizationId: string }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const i18n = useService(I18nService);
  const api = useService(ApiService);
  const accounts = useService(AccountService);
  const organizationsService = useService(OrganizationService);
  const organizationUsers = useService(OrganizationUserApiService);
  const organizationApi = useService(OrganizationApiServiceAbstraction);
  const providers = useService(ProviderService);
  const eventService = useService(EventService);
  const exportService = useService(EventExportService);
  const fileDownload = useService(FileDownloadService);
  const toast = useService(ToastService);
  const dialogs = useService(DialogService);
  const reactDialogs = useService(ReactDialogService);
  const log = useService(LogService);

  const [defaults] = useState(() => eventService.getDefaultDateFilters());
  const [start, setStart] = useState<string>(defaults[0]);
  const [end, setEnd] = useState<string>(defaults[1]);
  const [dirtyDates, setDirtyDates] = useState(true);
  // Angular's `loading` signal is not read by the events template; it is not ported.
  const [loaded, setLoaded] = useState(false);
  const [events, setEvents] = useState<EventView[]>([]);
  const [continuationToken, setContinuationToken] = useState<string | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const subscription = useRef<OrganizationSubscriptionResponse | null>(null);
  const members = useRef(new Map<string, ResolvedMember>());
  const eventsRef = useRef<EventView[]>([]);
  const tokenRef = useRef<string | null>(null);
  const datesRef = useRef({ start, end });
  useEffect(() => {
    datesRef.current = { start, end };
  }, [start, end]);

  // Angular: `!organization?.useEvents` — true until the organization resolves.
  const placeholder = !organization?.useEvents;

  const getUserName = useCallback(
    (r: EventResponse, userId: string | null, org: Organization) =>
      resolveEventUser(r, userId, org, members.current, i18n),
    [i18n],
  );

  const loadAndParse = useCallback(
    async (org: Organization, from: string, to: string, token: string | null) => {
      const response = await api.getEventsOrganization(org.id, from, to, token);
      const linkable = collectLinkableMemberIds(members.current);
      const parsed = await Promise.all(
        response.data.map(async (r) => {
          const userId = r.actingUserId == null ? r.userId : r.actingUserId;
          const options = new EventOptions();
          options.disableLink = !org.canAccessSecretsManager;
          options.linkableMemberIds = linkable;
          options.getOrganizationName = () => org.name;
          const info = await eventService.getEventInfo(r, options);
          const user = getUserName(r, userId, org);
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
    [api, eventService, getUserName, i18n],
  );

  const parseDates = useCallback(
    (org: Organization) => {
      try {
        // Angular disables the date controls for upgrade organizations; disabled controls drop out
        // of `FormGroup.value`, so the dates are undefined and this throws (toast, no request).
        return org.useEvents
          ? eventService.formatDateFilters(datesRef.current.start, datesRef.current.end)
          : eventService.formatDateFilters(undefined as never, undefined as never);
      } catch {
        toast.showToast({
          variant: "error",
          title: i18n.t("errorOccurred"),
          message: i18n.t("invalidDateRange"),
        });
        return null;
      }
    },
    [eventService, i18n, toast],
  );

  const loadEvents = useCallback(
    async (org: Organization, clearExisting: boolean) => {
      const dates = parseDates(org);
      if (dates == null) return;
      const result = await loadAndParse(
        org,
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
    },
    [loadAndParse, parseDates],
  );

  const load = useCallback(
    async (org: Organization) => {
      const pipe = new UserNamePipe();
      const response = await organizationUsers.getAllMiniUserDetails(org.id);
      response.data.forEach((u) => {
        members.current.set(u.userId, {
          name: pipe.transform(u),
          email: u.email,
          organizationUserId: u.id,
        });
      });
      if (org.providerId != null) {
        try {
          const providerUsers = await firstValueFrom(
            accounts.activeAccount$.pipe(
              getUserId,
              switchMap((userId) => providers.get$(org.providerId, userId)),
              map((provider) => provider != null && provider.canManageUsers),
              switchMap((canManage) =>
                canManage ? api.getProviderUsers(org.providerId) : of(null),
              ),
            ),
          );
          providerUsers?.data.forEach((u) => {
            members.current.set(u.userId, {
              name: `${pipe.transform(u)} (${org.providerName})`,
              email: u.email,
            });
          });
        } catch (e) {
          log.warning(e);
        }
      }
      await loadEvents(org, true);
      setLoaded(true);
    },
    [accounts, api, loadEvents, log, organizationUsers, providers],
  );

  useEffect(() => {
    let current = true;
    void (async () => {
      const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
      const org = await firstValueFrom(
        organizationsService.organizations$(userId).pipe(getOrganizationById(organizationId)),
      );
      if (!current || org == null) return;
      setOrganization(org);
      if (!org.useEvents) {
        subscription.current = await organizationApi.getSubscription(organizationId);
      }
      if (current) await load(org);
    })();
    return () => {
      current = false;
    };
  }, [accounts, load, organizationApi, organizationId, organizationsService]);

  const refreshEvents = async () => {
    if (organization) await loadEvents(organization, true);
  };
  const loadMoreEvents = async () => {
    if (organization) await loadEvents(organization, false);
  };
  const exportEvents = async () => {
    if (dirtyDates || organization == null) return;
    const dates = parseDates(organization);
    // Angular returns here with `loading` left true.
    if (dates == null) return;
    try {
      let token = tokenRef.current;
      let all = [...eventsRef.current];
      while (token != null) {
        const result = await loadAndParse(organization, dates[0], dates[1], token);
        token = result.continuationToken;
        all = all.concat(result.events);
      }
      const data = await exportService.getEventExport(all);
      fileDownload.download({
        fileName: exportService.getFileName("org-events", "csv"),
        blobData: data,
        blobOptions: { type: "text/plain" },
      });
    } catch (e) {
      log.error(`Handled exception: ${e}`);
    }
  };

  const openMemberEvents = (platformUserId: string | null | undefined) => {
    const member = platformUserId != null ? members.current.get(platformUserId) : null;
    if (member?.organizationUserId == null) return;
    openEntityEventsDialog(dialogs, {
      data: {
        entity: "user",
        entityId: member.organizationUserId,
        organizationId,
        name: member.name,
        showUser: true,
      },
    });
    void navigate(`/organizations/${organizationId}/members`);
  };
  const onMessageClick = (event: MouseEvent<HTMLElement>) => {
    const link = eventMessageLink(event.target);
    if (link == null) return;
    event.preventDefault();
    if (link.kind === "member") {
      openMemberEvents(link.id);
      return;
    }
    openEntityEventsDialog(dialogs, {
      data: {
        entity: "send",
        entityId: link.id,
        organizationId,
        name: i18n.t("send") + " " + shortId(link.id),
        showUser: true,
      },
    });
  };
  const changePlan = async () => {
    if (organization == null) return;
    const ref = openReactChangePlanDialog(reactDialogs, {
      organizationId,
      subscription: subscription.current!,
      productTierType: organization.productTierType,
    });
    const result = await lastValueFrom(ref.closed);
    if (result === ChangePlanDialogResultType.Closed) return;
    await load(organization);
  };

  const displayed: EventView[] = organization?.useEvents
    ? events
    : (placeholderEvents as unknown as EventView[]);

  return (
    <>
      <WebHeader
        title={t("eventLogs")}
        titleSuffix={
          placeholder ? (
            <Badge variant="primary" className="tw-ml-2 tw-mt-1.5 tw-inline-flex tw-items-center">
              {t("upgrade")}
            </Badge>
          ) : undefined
        }
      />
      <div className="tw-mb-4">
        <div className="tw-mt-4 tw-flex tw-items-start">
          <FormField label={t("from")}>
            <Input
              type="datetime-local"
              placeholder={t("startDate")}
              value={start ?? ""}
              disabled={placeholder}
              onChange={(e: ChangeEvent<HTMLInputElement>) => {
                setStart(e.currentTarget.value);
                setDirtyDates(true);
              }}
            />
          </FormField>
          <span className="tw-mx-2 tw-mt-7 tw-flex tw-h-10 tw-items-center">-</span>
          <FormField label={t("to")}>
            <Input
              type="datetime-local"
              placeholder={t("endDate")}
              value={end ?? ""}
              disabled={placeholder}
              onChange={(e: ChangeEvent<HTMLInputElement>) => {
                setEnd(e.currentTarget.value);
                setDirtyDates(true);
              }}
            />
          </FormField>
          <form className="tw-mt-7" onSubmit={(e) => e.preventDefault()}>
            <Button
              className="tw-mx-3"
              type="button"
              buttonType="primary"
              action={refreshEvents}
              disabled={placeholder}
            >
              {t("update")}
            </Button>
          </form>
          <form className="tw-mt-7" onSubmit={(e) => e.preventDefault()}>
            <Button
              type="button"
              action={exportEvents}
              disabled={dirtyDates || placeholder}
              endIcon="bwi-import"
            >
              {t("exportVerb")}
            </Button>
          </form>
        </div>
      </div>
      {loaded && placeholder && (
        <Callout type="info" title={t("upgradeEventLogTitleMessage")}>
          {t("upgradeEventLogMessage")}
        </Callout>
      )}
      {!loaded ? (
        <>
          <i className="bwi bwi-lg bwi-spin bwi-spinner tw-text-muted" aria-hidden="true" />
          <span className="tw-sr-only">{t("loading")}</span>
        </>
      ) : (
        <>
          {displayed.length === 0 ? (
            <p>{t("noEventsInList")}</p>
          ) : (
            <Table
              data-testid="events-table"
              data={displayed}
              header={
                <tr>
                  <th {...{ bitcell: "" }} className="tw-p-3">
                    {t("timestamp")}
                  </th>
                  <th {...{ bitcell: "" }} className="tw-p-3">
                    {t("client")}
                  </th>
                  <th {...{ bitcell: "" }} className="tw-p-3">
                    {t("member")}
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
                      {i > 4 && placeholder
                        ? "******"
                        : formatMedium(e.date, i18n.translationLocale)}
                    </TableCell>
                    <TableCell>
                      <span title={`${e.appName}, ${e.ip}`}>{e.appName}</span>
                    </TableCell>
                    <TableCell>
                      {isSendAccessMemberLink(e, members.current) ? (
                        <a
                          href="#"
                          title={e.userEmail}
                          onClick={(event) => {
                            event.preventDefault();
                            openMemberEvents(e.actingUserId);
                          }}
                        >
                          {e.userName}
                        </a>
                      ) : (
                        <span title={e.userEmail}>{e.userName}</span>
                      )}
                    </TableCell>
                    <TableCell onClick={onMessageClick}>
                      <EventMessage html={e.message} />
                    </TableCell>
                  </TableRow>
                ))
              }
            </Table>
          )}
          {continuationToken && (
            <Button type="button" buttonType="primary" action={loadMoreEvents}>
              {t("loadMore")}
            </Button>
          )}
        </>
      )}
      {loaded && placeholder && (
        <div className="tw-relative tw--top-72 tw-bg-background tw-bg-opacity-90 tw-pb-5 tw-flex tw-items-center tw-justify-center tw-h-[19rem]">
          <div className="tw-bg-background tw-max-w-xl tw-flex-col tw-justify-center tw-text-center tw-p-5 tw-px-10 tw-rounded tw-border-0 tw-border-b tw-border-secondary-300 tw-border-solid tw-mt-5">
            <i className="bwi bwi-business bwi-2x tw-text-primary-600" aria-hidden="true" />
            <p className="tw-font-medium tw-mt-2">{t("upgradeEventLogTitleMessage")}</p>
            <p>{t("upgradeForFullEventsMessage")}</p>
            <Button
              type="button"
              className="tw-mt-1"
              buttonType="primary"
              onClick={(): void => {
                void changePlan();
              }}
            >
              {t("changeBillingPlan")}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
