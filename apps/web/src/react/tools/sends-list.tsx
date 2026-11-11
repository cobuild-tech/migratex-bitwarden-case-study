import { ReactNode, useEffect, useMemo, useRef, useState } from "react";

import { PremiumBadgeComponent } from "@bitwarden/angular/billing/components/premium-badge";
import { NoSendsIcon } from "@bitwarden/assets/svg";
import { SendView } from "@bitwarden/common/tools/send/models/view/send.view";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { AuthType } from "@bitwarden/common/tools/send/types/auth-type";
import { SendType } from "@bitwarden/common/tools/send/types/send-type";
import {
  Button,
  cx,
  Icon,
  IconButton,
  Link,
  Menu,
  MenuItem,
  MenuTrigger,
  Search,
  SortableHeader,
  Spinner,
  StatusLockup,
  Svg,
  Table,
  TableCell,
  TableDataSource,
  TableRow,
  Tooltip,
  Typography,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { AngularComponentHost } from "../angular-component-host";

const SearchTextDebounceInterval = 200;

/** `th[bitCell]`: the same attribute and classes `TableCell` gives `td`. */
const bitCell = { bitcell: "", className: "tw-p-3 has-[[biticonbutton]]:tw-py-1" };

/**
 * React port of the web `tools-new-send-dropdown`
 * (`apps/web/src/app/tools/send/new-send/new-send-dropdown.component.html`).
 */
export function NewSendDropdown({
  hideIcon = false,
  allowedSendTypes,
  canAccessPremium,
  onCreate,
}: {
  hideIcon?: boolean;
  /** `SendPolicyService.allowedSendTypes$`, without the premium filter, as Angular reads it. */
  allowedSendTypes: SendType[];
  canAccessPremium: boolean;
  onCreate: (type: SendType) => void;
}) {
  const { t } = useI18n();
  const title = t(hideIcon ? "createSendV2" : "create");
  const buttonType = hideIcon ? "secondary" : "primary";
  const startIcon = !hideIcon ? "bwi-plus" : undefined;
  // If the user has no premium, a File Send does nothing; the premium badge handles the flow.
  const createSend = (type: SendType) => {
    if (!canAccessPremium && type === SendType.File) {
      return;
    }
    onCreate(type);
  };

  // A `<span>` stands in for the inline `<tools-new-send-dropdown>` host, which holds the trigger
  // and its `<bit-menu>` as one item of the header's flex row.
  if (allowedSendTypes.length === 1) {
    return (
      <span>
        <Button
          type="button"
          buttonType={buttonType}
          startIcon={startIcon}
          onClick={() => createSend(allowedSendTypes[0])}
        >
          {title}
        </Button>
      </span>
    );
  }
  return (
    <span>
      <MenuTrigger
        menu={
          <Menu>
            <MenuItem
              type="button"
              start={<Icon name="bwi-file-text" />}
              onClick={() => createSend(SendType.Text)}
            >
              {t("sendTypeText")}
            </MenuItem>
            <MenuItem
              type="button"
              start={<Icon name="bwi-file" />}
              onClick={() => createSend(SendType.File)}
            >
              <div className="tw-flex tw-items-center tw-gap-2">
                {t("sendTypeFile")}
                <AngularComponentHost component={PremiumBadgeComponent} />
              </div>
            </MenuItem>
          </Menu>
        }
      >
        <Button type="button" buttonType={buttonType} startIcon={startIcon}>
          {title}
        </Button>
      </MenuTrigger>
    </span>
  );
}

/** React port of `tools-send-search`: a debounced search that syncs with the stored text. */
function SendSearch({
  latestSearchText,
  applyFilter,
}: {
  latestSearchText: string;
  applyFilter: (text: string) => void;
}) {
  const { t } = useI18n();
  const [searchText, setSearchText] = useState(latestSearchText);
  const [syncedText, setSyncedText] = useState(latestSearchText);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // The service's latest search text wins when it is set, as on returning to the page.
  if (latestSearchText !== syncedText) {
    setSyncedText(latestSearchText);
    if (latestSearchText) {
      setSearchText(latestSearchText);
    }
  }
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <Search
      placeholder={t("search")}
      value={searchText}
      onChange={(text) => {
        setSearchText(text);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => applyFilter(text), SearchTextDebounceInterval);
      }}
    />
  );
}

function StatusIcon({
  name,
  tooltip,
}: {
  name: Parameters<typeof Icon>[0]["name"];
  tooltip: string;
}) {
  return (
    <Tooltip content={tooltip}>
      <span onClick={(event) => event.stopPropagation()}>
        <Icon name={name} />
      </span>
    </Tooltip>
  );
}

/** React port of `tools-send-table`. */
function SendTable({
  sends,
  disableSend,
  onEditSend,
  onCopySend,
  onRemovePassword,
  onDeleteSend,
}: {
  sends: SendView[];
  disableSend: boolean;
  onEditSend: (send: SendView) => void;
  onCopySend: (send: SendView) => void;
  onRemovePassword: (send: SendView) => void;
  onDeleteSend: (send: SendView) => void;
}) {
  const { t } = useI18n();
  const locale = useService(I18nService).translationLocale;
  const [dataSource] = useState(() => {
    const source = new TableDataSource<SendView>();
    // `bitSortable="name" default`
    source.sort = { column: "name", direction: "asc" };
    return source;
  });
  useEffect(() => {
    dataSource.setData(sends);
  }, [dataSource, sends]);
  // `date: "medium"`
  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "medium" }),
    [locale],
  );

  return (
    <div className="tw-@container/send-table">
      <Table
        dataSource={dataSource}
        header={
          <tr>
            <SortableHeader {...bitCell} dataSource={dataSource} column="name">
              {t("name")}
            </SortableHeader>
            <SortableHeader
              dataSource={dataSource}
              column="deletionDate"
              {...bitCell}
              className={cx(bitCell.className, "@lg/send-table:tw-table-cell tw-hidden")}
            >
              {t("deletionDate")}
            </SortableHeader>
            <th {...bitCell}>{t("options")}</th>
          </tr>
        }
      >
        {(rows) =>
          rows.map((s) => {
            const protectedLabel = t(
              s.authType === AuthType.Email ? "emailProtected" : "passwordProtected",
            );
            return (
              <TableRow key={s.id}>
                <TableCell onClick={() => onEditSend(s)} className="tw-cursor-pointer">
                  <div className="tw-flex tw-gap-2 tw-items-center">
                    <span aria-hidden="true">
                      {s.type == SendType.File && (
                        <Icon name="bwi-file" className="bwi-lg tw-text-muted" />
                      )}
                      {s.type == SendType.Text && (
                        <Icon name="bwi-file-text" className="bwi-lg tw-text-muted" />
                      )}
                    </span>
                    <Link as="button" type="button">
                      {s.name}
                      {/* Since the icons are not focusable, we append their screen reader messages to the Send name */}
                      {s.authType !== AuthType.None && (
                        <span className="tw-sr-only">, {protectedLabel}</span>
                      )}
                      {s.disabled && (
                        <span className="tw-sr-only">
                          , {t("sendNotCompliantWithYourOrgsPolicy")}
                        </span>
                      )}
                      {s.expired && <span className="tw-sr-only">, {t("expired")}</span>}
                      {s.maxAccessCountReached && (
                        <span className="tw-sr-only">, {t("maxAccessCountReached")}</span>
                      )}
                      {s.pendingDelete && (
                        <span className="tw-sr-only">, {t("pendingDeletion")}</span>
                      )}
                    </Link>
                    {s.authType !== AuthType.None && (
                      <StatusIcon name="bwi-lock" tooltip={protectedLabel} />
                    )}
                    {s.disabled && (
                      <StatusIcon
                        name="bwi-exclamation-triangle"
                        tooltip={t("sendNotCompliantWithYourOrgsPolicy")}
                      />
                    )}
                    {s.expired && <StatusIcon name="bwi-clock" tooltip={t("expired")} />}
                    {s.maxAccessCountReached && (
                      <StatusIcon
                        name="bwi-exclamation-triangle"
                        tooltip={t("maxAccessCountReached")}
                      />
                    )}
                    {s.pendingDelete && (
                      <StatusIcon name="bwi-trash" tooltip={t("pendingDeletion")} />
                    )}
                  </div>
                </TableCell>
                <TableCell
                  onClick={() => onEditSend(s)}
                  className="tw-text-muted tw-cursor-pointer @lg/send-table:tw-table-cell tw-hidden"
                >
                  <Typography
                    as="small"
                    variant="body2"
                    onClick={(event) => event.stopPropagation()}
                  >
                    {s.deletionDate ? dateFormat.format(s.deletionDate) : ""}
                  </Typography>
                </TableCell>
                <TableCell className="tw-w-0 tw-text-right">
                  <MenuTrigger
                    menu={
                      <Menu>
                        <MenuItem type="button" onClick={() => onCopySend(s)}>
                          <Icon name="bwi-clone" fixedWidth /> {t("copySendLink")}
                        </MenuItem>
                        {s.password && !disableSend && (
                          <MenuItem type="button" onClick={() => onRemovePassword(s)}>
                            <Icon name="bwi-close" fixedWidth /> {t("removePassword")}
                          </MenuItem>
                        )}
                        <MenuItem
                          type="button"
                          variant="danger"
                          start={<Icon fixedWidth name="bwi-trash" />}
                          onClick={() => onDeleteSend(s)}
                        >
                          {t("delete")}
                        </MenuItem>
                      </Menu>
                    }
                  >
                    <IconButton
                      type="button"
                      size="small"
                      icon="bwi-ellipsis-v"
                      label={t("options")}
                    />
                  </MenuTrigger>
                </TableCell>
              </TableRow>
            );
          })
        }
      </Table>
    </div>
  );
}

/** React port of `tools-send-list`: search, filters, table and empty states. */
export function SendList({
  sends,
  loading,
  disableSend,
  searchText,
  applyFilter,
  filters,
  emptyButton,
  onEditSend,
  onCopySend,
  onRemovePassword,
  onDeleteSend,
}: {
  sends: SendView[];
  loading: boolean;
  disableSend: boolean;
  searchText: string;
  applyFilter: (text: string) => void;
  filters?: ReactNode;
  emptyButton?: ReactNode;
  onEditSend: (send: SendView) => void;
  onCopySend: (send: SendView) => void;
  onRemovePassword: (send: SendView) => void;
  onDeleteSend: (send: SendView) => void;
}) {
  const { t } = useI18n();
  if (loading) {
    return <Spinner />;
  }
  const showSearchBar = sends.length > 0 || searchText.length > 0;
  const noSearchResults = showSearchBar && sends.length === 0;
  return (
    <>
      {showSearchBar && <SendSearch latestSearchText={searchText} applyFilter={applyFilter} />}
      {filters}
      <SendTable
        sends={sends}
        disableSend={disableSend}
        onEditSend={onEditSend}
        onCopySend={onCopySend}
        onRemovePassword={onRemovePassword}
        onDeleteSend={onDeleteSend}
      />
      {noSearchResults ? (
        <StatusLockup
          graphic={<Svg content={NoSendsIcon} />}
          title={t("sendsTitleNoSearchResults")}
          description={t("sendsBodyNoSearchResults")}
        />
      ) : (
        sends.length === 0 && (
          <StatusLockup
            graphic={<Svg content={NoSendsIcon} />}
            title={t("sendsTitleNoItems")}
            description={t("sendsBodyNoItems")}
            button={emptyButton}
          />
        )
      )}
    </>
  );
}
