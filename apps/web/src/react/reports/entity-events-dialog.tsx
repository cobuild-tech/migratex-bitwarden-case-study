import {
  ChangeEvent,
  MouseEvent,
  ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { firstValueFrom } from "rxjs";

import { OrganizationUserApiService } from "@bitwarden/admin-console/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { EventResponse, EventView } from "@bitwarden/common/dirt/event-logs";
import { EventLogApiService } from "@bitwarden/common/dirt/event-logs/services/event-log-api.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import {
  Button,
  Dialog,
  DialogConfig,
  DialogService,
  FormField,
  Icon,
  Input,
  ToastService,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useService } from "@bitwarden/react-core";

import {
  EventOptions,
  EventService,
  MEMBER_EVENTS_HREF_PREFIX,
  SEND_EVENTS_HREF_PREFIX,
} from "../../app/dirt/event-logs/services/event.service";
import {
  collectLinkableMemberIds,
  ResolvedMember,
  resolveSendAccessMember,
} from "../../app/dirt/event-logs/components/send-access-member";

export interface EntityEventsDialogData {
  entity: "user" | "cipher" | "secret" | "project" | "service-account" | "send";
  entityId: string;
  organizationId?: string;
  providerId?: string;
  showUser?: boolean;
  name?: string;
}

function EventHtml({ html, onClick }: { html: string; onClick: (event: MouseEvent) => void }) {
  const content = useMemo(() => {
    if (typeof DOMParser === "undefined") return html;
    const parsed = new DOMParser().parseFromString(html ?? "", "text/html");
    const render = (node: Node, key: string): ReactNode => {
      if (node.nodeType === Node.TEXT_NODE) return node.textContent;
      if (node.nodeType !== Node.ELEMENT_NODE) return null;
      const element = node as HTMLElement;
      const tag = element.tagName.toLowerCase();
      if (["script", "style", "template", "iframe", "object"].includes(tag)) return null;
      const children = Array.from(element.childNodes).map((child, index) =>
        render(child, `${key}-${index}`),
      );
      if (tag === "code") return <code key={key}>{children}</code>;
      if (tag === "strong" || tag === "b") return <strong key={key}>{children}</strong>;
      if (tag === "em" || tag === "i") return <em key={key}>{children}</em>;
      if (tag === "a") {
        const href = element.getAttribute("href") ?? "";
        return (
          <a key={key} href={href.startsWith("#") || /^https?:\/\//i.test(href) ? href : undefined}>
            {children}
          </a>
        );
      }
      return <span key={key}>{children}</span>;
    };
    return Array.from(parsed.body.childNodes).map((node, index) => render(node, `${index}`));
  }, [html]);
  return <span onClick={onClick}>{content}</span>;
}

function mediumDate(value: Date | string, locale: string) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "medium" }).format(date);
}

/** React port of the shared entity-event dialog used by vault, admin and Secrets Manager pages. */
export function EntityEventsDialog() {
  const initial = useDialogData<EntityEventsDialogData>();
  const ref = useDialogRef<void>();
  const { t } = useI18n();
  const navigate = useNavigate();
  const api = useService(ApiService);
  const eventLogApi = useService(EventLogApiService);
  const eventsService = useService(EventService);
  const organizations = useService(OrganizationService);
  const accounts = useService(AccountService);
  const organizationUsers = useService(OrganizationUserApiService);
  const i18n = useService(I18nService);
  const log = useService(LogService);
  const validation = useService(ValidationService);
  const toast = useService(ToastService);
  const defaults = useMemo(() => eventsService.getDefaultDateFilters(), [eventsService]);
  const [start, setStart] = useState(defaults[0]);
  const [end, setEnd] = useState(defaults[1]);
  const [target, setTarget] = useState(() => ({
    entity: initial.entity,
    entityId: initial.entityId,
    name: initial.name,
    providerId: initial.providerId,
  }));
  const [rows, setRows] = useState<EventView[]>([]);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const memberByUserId = useRef(new Map<string, ResolvedMember>());
  const organizationName = useRef<string | undefined>(undefined);

  useEffect(() => {
    return () => {
      void navigate([], { queryParams: { viewEvents: null }, queryParamsHandling: "merge" });
    };
  }, [navigate]);

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        if (initial.organizationId) {
          const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
          const organization = await firstValueFrom(
            organizations.organizations$(userId).pipe(getOrganizationById(initial.organizationId)),
          );
          organizationName.current = organization?.name;
        }
        if (initial.showUser && initial.organizationId) {
          const response = await organizationUsers.getAllMiniUserDetails(initial.organizationId);
          response.data.forEach((user) => {
            const name = [user.name, user.email].find(Boolean) ?? t("unknown");
            memberByUserId.current.set(user.userId, {
              name,
              email: user.email,
              organizationUserId: user.id,
            });
          });
        }
      } catch (error) {
        log.error(error);
        validation.showError(error);
      }
      if (current) setLoading(false);
    })();
    return () => {
      current = false;
    };
  }, [
    accounts,
    initial.organizationId,
    initial.showUser,
    log,
    organizationUsers,
    organizations,
    t,
    validation,
  ]);

  const load = useCallback(
    async (append: boolean) => {
      let dates: string[];
      try {
        dates = eventsService.formatDateFilters(start, end);
      } catch {
        toast.showToast({
          variant: "error",
          title: t("errorOccurred"),
          message: t("invalidDateRange"),
        });
        return;
      }
      setLoading(true);
      try {
        const continuation = append ? token : null;
        const orgId = initial.organizationId;
        const response =
          target.entity === "user"
            ? target.providerId
              ? await api.getEventsProviderUser(
                  target.providerId,
                  target.entityId,
                  dates[0],
                  dates[1],
                  continuation,
                )
              : await api.getEventsOrganizationUser(
                  orgId,
                  target.entityId,
                  dates[0],
                  dates[1],
                  continuation,
                )
            : target.entity === "send"
              ? await eventLogApi.getEventsSend(
                  orgId,
                  target.entityId,
                  dates[0],
                  dates[1],
                  continuation,
                )
              : target.entity === "secret"
                ? await api.getEventsSecret(
                    orgId,
                    target.entityId,
                    dates[0],
                    dates[1],
                    continuation,
                  )
                : target.entity === "service-account"
                  ? await api.getEventsServiceAccount(
                      orgId,
                      target.entityId,
                      dates[0],
                      dates[1],
                      continuation,
                    )
                  : target.entity === "project"
                    ? await api.getEventsProject(
                        orgId,
                        target.entityId,
                        dates[0],
                        dates[1],
                        continuation,
                      )
                    : await api.getEventsCipher(target.entityId, dates[0], dates[1], continuation);
        const options = new EventOptions();
        options.hideSendId = target.entity === "send";
        options.linkableMemberIds = collectLinkableMemberIds(memberByUserId.current);
        options.getOrganizationName = () => organizationName.current;
        const next = await Promise.all(
          response.data.map(async (event: EventResponse) => {
            const userId = event.actingUserId ?? event.userId;
            const info = await eventsService.getEventInfo(event, options);
            const member = initial.showUser
              ? (resolveSendAccessMember(event, memberByUserId.current, i18n) ??
                (userId ? memberByUserId.current.get(userId) : undefined))
              : undefined;
            return new EventView({
              message: info.message,
              humanReadableMessage: info.humanReadableMessage,
              appIcon: info.appIcon,
              appName: info.appName,
              userId,
              actingUserId: event.actingUserId,
              userName: member?.name ?? (initial.showUser ? t("unknown") : null),
              userEmail: member?.email ?? (initial.showUser ? "" : null),
              date: event.date,
              ip: event.ipAddress,
              type: event.type,
              installationId: event.installationId,
              systemUser: event.systemUser,
              serviceAccountId: event.serviceAccountId,
            });
          }),
        );
        setToken(response.continuationToken);
        setRows((current) => (append ? current.concat(next) : next));
      } catch (error) {
        log.error(error);
        validation.showError(error);
      } finally {
        setLoading(false);
      }
    },
    [
      api,
      end,
      eventLogApi,
      eventsService,
      i18n,
      initial.organizationId,
      initial.showUser,
      log,
      start,
      t,
      target,
      toast,
      token,
      validation,
    ],
  );

  useEffect(() => {
    void load(false);
    // Target changes deliberately restart the request with the existing date filter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target.entity, target.entityId, target.providerId]);

  const onMessage = (event: MouseEvent) => {
    const href = (event.target as HTMLElement | null)?.closest?.("a")?.getAttribute("href");
    if (!href) return;
    if (href.startsWith(SEND_EVENTS_HREF_PREFIX)) {
      event.preventDefault();
      const id = href.slice(SEND_EVENTS_HREF_PREFIX.length);
      setRows([]);
      setToken(null);
      setTarget({
        entity: "send",
        entityId: id,
        name: `${t("send")} ${id.slice(0, 8)}`,
        providerId: undefined,
      });
    } else if (href.startsWith(MEMBER_EVENTS_HREF_PREFIX)) {
      const member = memberByUserId.current.get(href.slice(MEMBER_EVENTS_HREF_PREFIX.length));
      if (member?.organizationUserId) {
        event.preventDefault();
        setRows([]);
        setToken(null);
        setTarget({
          entity: "user",
          entityId: member.organizationUserId,
          name: member.name,
          providerId: undefined,
        });
        if (initial.organizationId)
          void navigate(`/organizations/${initial.organizationId}/members`);
      }
    }
  };

  return (
    <Dialog
      size="large"
      loading={loading}
      titleContent={
        <>
          {" "}
          {t("eventLogs")} {target.name && <small className="tw-text-muted">{target.name}</small>}
        </>
      }
      footer={
        <Button type="button" buttonType="secondary" onClick={(): void => void ref.close()}>
          {t("close")}
        </Button>
      }
    >
      <form
        className="tw-flex tw-items-start tw-gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void load(false);
        }}
      >
        <FormField label={t("from")}>
          <Input
            type="datetime-local"
            value={start}
            onChange={(event: ChangeEvent<HTMLInputElement>) => setStart(event.currentTarget.value)}
          />
        </FormField>
        <span className="tw-mt-7">-</span>
        <FormField label={t("to")}>
          <Input
            type="datetime-local"
            value={end}
            onChange={(event: ChangeEvent<HTMLInputElement>) => setEnd(event.currentTarget.value)}
          />
        </FormField>
        <Button className="tw-mt-7" type="submit" buttonType="primary" startIcon="bwi-refresh">
          {t("refresh")}
        </Button>
      </form>
      <hr />
      {!rows.length ? (
        <p>{t("noEventsInList")}</p>
      ) : (
        <table className="tw-w-full">
          <tbody>
            {rows.map((event, index) => (
              <tr key={`${event.date}-${index}`}>
                <td>{mediumDate(event.date, i18n.translationLocale)}</td>
                <td title={`${event.appName}, ${event.ip}`}>
                  <Icon name={event.appIcon as never} fixedWidth />
                </td>
                {initial.showUser && <td title={event.userEmail}>{event.userName}</td>}
                <td>
                  <EventHtml html={event.message} onClick={onMessage} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {token && (
        <Button block type="button" buttonType="secondary" onClick={(): void => void load(true)}>
          {t("loadMore")}
        </Button>
      )}
    </Dialog>
  );
}

export function openEntityEventsDialog(
  dialogs: Pick<DialogService, "open">,
  config: DialogConfig<EntityEventsDialogData>,
) {
  return dialogs.open<void, EntityEventsDialogData>(EntityEventsDialog, config);
}
