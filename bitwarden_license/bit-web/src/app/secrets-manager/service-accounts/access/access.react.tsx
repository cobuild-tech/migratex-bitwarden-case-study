import { formatDate } from "@angular/common";
import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";
import { firstValueFrom } from "rxjs";

import { NoResults } from "@bitwarden/assets/svg";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import {
  Badge,
  Button,
  Callout,
  Checkbox,
  Dialog,
  DialogService,
  FormField,
  Icon,
  IconButton,
  Input,
  Menu,
  MenuItem,
  MenuTrigger,
  SortableHeader,
  Spinner,
  StatusLockup,
  Svg,
  Table,
  TableCell,
  TableDataSource,
  TableHeaderCell,
  TableRow,
  ToastService,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useParams, useService } from "@bitwarden/react-core";
import { openUserVerificationPrompt } from "@bitwarden/web-vault/app/auth/shared/components/user-verification";

import { formatMediumDate } from "../../shared/medium-date";
import { ServiceAccountView } from "../../models/view/service-account.view";
import { useSmRefresh } from "../../shared/use-sm-refresh.react";
import { AccessTokenView } from "../models/view/access-token.view";
import { ServiceAccountService } from "../service-account.service";
import { AccessService } from "./access.service";

export type AccessTokenCreateData = { serviceAccountView: ServiceAccountView };
export type AccessTokenDetails = {
  subTitle: string;
  expirationDate?: Date | null;
  accessToken: string;
};
type TokenStatus = "expired" | "expiringSoon" | "active";
type AccessTokenRow = AccessTokenView & { status: TokenStatus };
export const getAccessTokenStatus = (token: AccessTokenView, now = new Date()): TokenStatus =>
  token.expireAt == null
    ? "active"
    : token.expireAt < now
      ? "expired"
      : token.expireAt < new Date(now.getTime() + 7 * 86400000)
        ? "expiringSoon"
        : "active";
export const sortAccessTokenExpiration = (a: AccessTokenView, b: AccessTokenView) =>
  a.expireAt == null
    ? b.expireAt == null
      ? 0
      : 1
    : b.expireAt == null
      ? -1
      : a.expireAt.getTime() - b.expireAt.getTime();

export function AccessTokenDetailsDialog() {
  const { t } = useI18n();
  const data = useDialogData<AccessTokenDetails>();
  const ref = useDialogRef<void, AccessTokenDetails>();
  const platform = useService(PlatformUtilsService);
  const toast = useService(ToastService);
  const i18n = useService(I18nService);
  if (!data.subTitle || !data.accessToken) {
    void ref.close();
    throw new Error("The access token dialog was not called with the appropriate values.");
  }
  const formatted =
    data.expirationDate == null
      ? t("never")
      : formatMediumDate(data.expirationDate, i18n.translationLocale);
  const copy = () => {
    platform.copyToClipboard(data.accessToken);
    toast.showToast({ variant: "success", title: null, message: t("accessTokenCreatedAndCopied") });
    void ref.close();
  };
  return (
    <Dialog
      title={t("createAccessToken")}
      subtitle={data.subTitle}
      footer={
        <Button type="button" buttonType="primary" startIcon="bwi-clone" onClick={copy}>
          {t("copyToken")}
        </Button>
      }
    >
      <Callout type="info" title={t("accessTokenCallOutTitle")}>
        {t("downloadAccessToken")}
        <br />
        {t("expiresOnAccessToken")} {formatted}
      </Callout>
      <FormField label={t("accessToken")}>
        <textarea className="tw-w-full" readOnly rows={4} value={data.accessToken} />
      </FormField>
      {t("expiresOnAccessToken")} {formatted}
    </Dialog>
  );
}

export function AccessTokenCreateDialog() {
  const { t } = useI18n();
  const data = useDialogData<AccessTokenCreateData>();
  const ref = useDialogRef<void, AccessTokenCreateData>();
  const access = useService(AccessService);
  const dialogs = useService(DialogService);
  const i18n = useService(I18nService);
  const [name, setName] = useState("");
  const [expiration, setExpiration] = useState("never");
  // `[min]="currentDate | date: 'YYYY-MM-ddThh:mm'"`, with the pipe's week-year/12-hour quirk.
  // Dev builds reject the week-year pattern (NG02300) and Angular then leaves `min` unset;
  // production skips that check and renders the value.
  const [minDateTime] = useState(() => {
    try {
      return formatDate(new Date(), "YYYY-MM-ddThh:mm", i18n.translationLocale || "en-US");
    } catch {
      return undefined;
    }
  });
  const [custom, setCustom] = useState("");
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  if (!data.serviceAccountView) {
    void ref.close();
    throw new Error(
      "The access token create dialog was not called with the appropriate operation values.",
    );
  }
  const expirationDate =
    expiration === "never"
      ? null
      : expiration === "custom"
        ? new Date(custom)
        : new Date(Date.now() + Number(expiration) * 86400000);
  const invalid =
    !name.length ||
    name.trim() !== name ||
    name.length > 80 ||
    (expiration === "custom" && (!custom || expirationDate! <= new Date()));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (invalid) return;
    setSubmitting(true);
    try {
      const view = new AccessTokenView();
      view.name = name;
      // Angular sends `expireAt: null` for "never" (FormControl(null)); keep it in the payload.
      view.expireAt = expirationDate ?? (null as unknown as Date);
      const token = await access.createAccessToken(
        data.serviceAccountView.organizationId,
        data.serviceAccountView.id,
        view,
      );
      dialogs.open<void, AccessTokenDetails>(AccessTokenDetailsDialog, {
        data: { subTitle: data.serviceAccountView.name, expirationDate, accessToken: token },
      });
      await ref.close();
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <form noValidate onSubmit={(e) => void submit(e)}>
      <Dialog
        title={t("createAccessToken")}
        subtitle={data.serviceAccountView.name}
        footer={
          <>
            <Button
              className="tw-normal-case"
              type="submit"
              buttonType="primary"
              loading={submitting}
            >
              {t("createAccessToken")}
            </Button>
            <Button type="button" buttonType="secondary" onClick={(): void => void ref.close()}>
              {t("cancel")}
            </Button>
          </>
        }
      >
        <FormField
          label={t("name")}
          required
          control={touched && (!name.length || name.trim() !== name) ? invalidControl : undefined}
        >
          <Input
            autoFocus
            value={name}
            maxLength={80}
            onChange={(e: ChangeEvent<HTMLInputElement>) => setName(e.target.value)}
          />
        </FormField>
        {/* `expiration-options`: a native `<select bitInput>` with `Validators.required`. */}
        <FormField label={t("expires")} required>
          <Input
            as="select"
            value={expiration}
            onChange={(e: ChangeEvent<HTMLSelectElement>) => setExpiration(e.target.value)}
          >
            <option value="never">{t("never")}</option>
            {[7, 30, 60].map((day) => (
              <option key={day} value={day}>
                {t("days", day)}
              </option>
            ))}
            <option value="custom">{t("custom")}</option>
          </Input>
        </FormField>
        {expiration === "custom" && (
          <FormField
            label={t("expirationDate")}
            required
            control={touched && invalid ? invalidControl : undefined}
          >
            <Input
              type="datetime-local"
              min={minDateTime}
              value={custom}
              onChange={(e: ChangeEvent<HTMLInputElement>) => setCustom(e.target.value)}
            />
          </FormField>
        )}
      </Dialog>
    </form>
  );
}

type AccessListProps = {
  tokens?: AccessTokenView[];
  onCreate: () => void;
  onRevoke: (tokens: AccessTokenView[]) => void;
};
export function AccessList({ tokens, onCreate, onRevoke }: AccessListProps) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const source = useMemo(() => {
    const result = new TableDataSource<AccessTokenRow>();
    result.sort = { column: "name", direction: "asc" };
    return result;
  }, []);
  useEffect(() => {
    source.setData(
      (tokens ?? []).map((token) => ({ ...token, status: getAccessTokenStatus(token) })),
    );
    setSelected(new Set());
  }, [source, tokens]);
  if (!tokens)
    return (
      <div className="tw-items-center tw-justify-center tw-pt-64 tw-text-center">
        <Spinner />
      </div>
    );
  if (!tokens.length)
    return (
      <StatusLockup
        graphic={<Svg content={NoResults} />}
        title={t("accessTokensNoItemsTitle")}
        description={t("accessTokensNoItemsDesc")}
        button={
          <Button type="button" buttonType="secondary" startIcon="bwi-plus" onClick={onCreate}>
            {t("createAccessToken")}
          </Button>
        }
      />
    );
  const all = selected.size === source.filteredData.length;
  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <Table
      dataSource={source}
      header={
        <tr>
          <TableHeaderCell className="tw-w-0">
            <Checkbox
              checked={all}
              indeterminate={selected.size > 0 && !all}
              aria-label={t("selectAll")}
              onChange={() =>
                setSelected(all ? new Set() : new Set(source.filteredData.map((token) => token.id)))
              }
            />
          </TableHeaderCell>
          <SortableHeader dataSource={source} column="name">
            {t("name")}
          </SortableHeader>
          <SortableHeader
            dataSource={source}
            column="status"
            sortFn={(a, b) =>
              ({ active: 0, expiringSoon: 1, expired: 2 })[getAccessTokenStatus(a)] -
              { active: 0, expiringSoon: 1, expired: 2 }[getAccessTokenStatus(b)]
            }
          >
            {t("status")}
          </SortableHeader>
          <SortableHeader
            dataSource={source}
            column="expireAt"
            sortFn={(a: AccessTokenRow, b: AccessTokenRow) => sortAccessTokenExpiration(a, b)}
          >
            {t("expires")}
          </SortableHeader>
          <SortableHeader dataSource={source} column="revisionDate">
            {t("lastEdited")}
          </SortableHeader>
          <TableHeaderCell className="tw-w-0">
            <MenuTrigger
              menu={
                <Menu>
                  <MenuItem
                    type="button"
                    variant="danger"
                    start={<Icon fixedWidth name="bwi-minus-circle" />}
                    onClick={() => onRevoke(tokens.filter((token) => selected.has(token.id)))}
                  >
                    {t("revokeAccessTokens")}
                  </MenuItem>
                </Menu>
              }
            >
              <IconButton type="button" icon="bwi-ellipsis-v" label={t("options")} />
            </MenuTrigger>
          </TableHeaderCell>
        </tr>
      }
    >
      {(rows) =>
        rows.map((token) => {
          const status = getAccessTokenStatus(token);
          return (
            <TableRow key={token.id}>
              <TableCell>
                <Checkbox checked={selected.has(token.id)} onChange={() => toggle(token.id)} />
              </TableCell>
              <TableCell>{token.name}</TableCell>
              <TableCell>
                <Badge
                  variant={
                    status === "active" ? "success" : status === "expired" ? "danger" : "warning"
                  }
                  size="small"
                >
                  {t(status === "active" ? "tokenActive" : status)}
                </Badge>
              </TableCell>
              <TableCell>
                {token.expireAt == null
                  ? t("never")
                  : formatMediumDate(token.expireAt, i18n.translationLocale)}
              </TableCell>
              <TableCell>{formatMediumDate(token.revisionDate, i18n.translationLocale)}</TableCell>
              <TableCell>
                <MenuTrigger
                  menu={
                    <Menu>
                      <MenuItem
                        type="button"
                        variant="danger"
                        start={<Icon fixedWidth name="bwi-minus-circle" />}
                        onClick={() => onRevoke([token])}
                      >
                        {t("revokeAccessToken")}
                      </MenuItem>
                    </Menu>
                  }
                >
                  <IconButton type="button" icon="bwi-ellipsis-v" label={t("options")} />
                </MenuTrigger>
              </TableCell>
            </TableRow>
          );
        })
      }
    </Table>
  );
}

export function AccessTokensPage() {
  const { t } = useI18n();
  const { organizationId, serviceAccountId } = useParams();
  const access = useService(AccessService);
  const accounts = useService(ServiceAccountService);
  const dialogs = useService(DialogService);
  const angularDialogs = useService(AngularDialogService);
  const toast = useService(ToastService);
  const refresh = useSmRefresh(
    useMemo(() => [access.accessToken$, accounts.serviceAccount$], [access, accounts]),
  );
  const [tokens, setTokens] = useState<AccessTokenView[]>();
  const [account, setAccount] = useState<ServiceAccountView>();
  useEffect(() => {
    let current = true;
    if (organizationId && serviceAccountId)
      void Promise.all([
        access.getAccessTokens(organizationId, serviceAccountId),
        accounts.getByServiceAccountId(serviceAccountId, organizationId),
      ]).then(([loadedTokens, loadedAccount]) => {
        if (current) {
          setTokens(loadedTokens);
          setAccount(loadedAccount);
        }
      });
    return () => {
      current = false;
    };
  }, [access, accounts, organizationId, refresh, serviceAccountId]);
  const create = () =>
    account &&
    dialogs.open<void, AccessTokenCreateData>(AccessTokenCreateDialog, {
      data: { serviceAccountView: account },
    });
  const revoke = async (items: AccessTokenView[]) => {
    if (!items.length) {
      toast.showToast({ variant: "error", title: null, message: t("noAccessTokenSelected") });
      return;
    }
    const verification = openUserVerificationPrompt(angularDialogs, {
      data: {
        confirmDescription: "revokeAccessTokenDesc",
        confirmButtonText: "revokeAccessToken",
        modalTitle: "revokeAccessToken",
      },
    });
    if (!verification || !(await firstValueFrom(verification.closed))) return;
    await access.revokeAccessTokens(
      serviceAccountId!,
      items.map((item) => item.id),
    );
    toast.showToast({ variant: "success", title: null, message: t("accessTokenRevoked") });
  };
  return <AccessList tokens={tokens} onCreate={create} onRevoke={(items) => void revoke(items)} />;
}

const invalidControl = {
  status: "INVALID" as const,
  touched: true,
  dirty: true,
  errors: { required: true },
  required: true,
  requiredTrue: false,
  markAsUntouched: (): void => {},
};
