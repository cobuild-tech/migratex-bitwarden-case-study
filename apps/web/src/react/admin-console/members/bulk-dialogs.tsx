import { useEffect, useMemo, useState } from "react";
import { Observable } from "rxjs";

import { InviteLinkMarketing } from "@bitwarden/assets/svg";
import {
  OrganizationUserStatusType,
  ProviderUserStatusType,
} from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import {
  Avatar,
  Button,
  Dialog,
  Link,
  ProgressBar,
  SimpleDialog,
  SortableHeader,
  Svg,
  Table,
  TableCell,
  TableDataSource,
  TableHeaderCell,
  TableRow,
  Typography,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { OrganizationUserView } from "../../../app/admin-console/organizations/core/views/organization-user.view";
import { BulkActionResult } from "../../../app/admin-console/organizations/members/services/member-actions/member-actions.types";

import { memberName, resolveAvatarId } from "./member-helpers";

/** Shape of `BulkUserDetails` (`bulk-status.types.ts`). */
export type BulkMember = {
  id: string;
  userId?: string;
  name?: string;
  email: string;
  status?: OrganizationUserStatusType | ProviderUserStatusType;
  avatarColor?: string;
};

function MemberAvatar({ user, className }: { user: BulkMember; className?: string }) {
  return (
    <Avatar
      text={memberName(user) ?? undefined}
      id={resolveAvatarId(user)}
      color={user.avatarColor}
      className={className}
    />
  );
}

export type BulkProgressDialogData = {
  /** Number of members processed so far (Angular passes a `Signal<number>`). */
  progress$: Observable<number>;
  allCount: number;
};

/** React port of `BulkProgressDialogComponent`; closes itself at 100%. */
export function BulkProgressDialog() {
  const { t } = useI18n();
  const { progress$, allCount } = useDialogData<BulkProgressDialogData>();
  const ref = useDialogRef();
  const progress = useObservable(progress$, 0);
  const percentage = (progress / allCount) * 100;

  useEffect(() => {
    if (percentage >= 100) {
      void ref.close();
    }
  }, [percentage, ref]);

  return (
    <SimpleDialog
      hideIcon
      title={null}
      content={
        <>
          <div className="tw-flex tw-justify-center">
            <div className="tw-mt-1 tw-w-[273px]">
              <ProgressBar hideStartHint value={percentage} />
            </div>
          </div>
          <div className="tw-flex tw-flex-col tw-gap-2 tw-mt-6">
            <h3 className="tw-font-semibold">
              {t("bulkReinviteProgressTitle", progress.toLocaleString(), allCount.toLocaleString())}
            </h3>
            <span className="tw-text-sm">{t("bulkReinviteProgressSubtitle")}</span>
          </div>
        </>
      }
      footer={null}
    />
  );
}

/** `BulkStatusResult`: an empty or missing error means success. */
export type BulkStatusResult = { id: string; error?: string };

export type BulkStatusDialogData = {
  users: BulkMember[];
  filteredUsers: BulkMember[];
  request: Promise<BulkStatusResult[]>;
  successfulMessage: string;
};

type BulkStatusEntry = { user: BulkMember; error: boolean; message: string };

/** `BulkStatusComponent.showBulkStatus`, as a pure function. */
export function bulkStatusEntries(
  data: Omit<BulkStatusDialogData, "request">,
  response: BulkStatusResult[] | null | undefined,
  filteredMessage: string,
): BulkStatusEntry[] {
  const errors = new Map<string, string>();
  for (const r of response ?? []) {
    if (r.error !== undefined && r.error !== "") {
      errors.set(r.id, r.error);
    }
  }
  const filtered = new Set(data.filteredUsers.map((u) => u.id));
  return data.users.map((user) => ({
    user,
    error: errors.has(user.id),
    message: filtered.has(user.id)
      ? (errors.get(user.id) ?? data.successfulMessage)
      : filteredMessage,
  }));
}

/** React port of `BulkStatusComponent`. */
export function BulkStatusDialog() {
  const { t } = useI18n();
  const data = useDialogData<BulkStatusDialogData>();
  const ref = useDialogRef();
  const logService = useService(LogService);
  const [entries, setEntries] = useState<BulkStatusEntry[]>();

  useEffect(() => {
    let active = true;
    data.request.then(
      (response) => {
        if (active) {
          setEntries(bulkStatusEntries(data, response, t("bulkFilteredMessage")));
        }
      },
      // Angular logs and stays on the loading state.
      (e: unknown) => logService.error(e),
    );
    return () => {
      active = false;
    };
  }, [data, logService, t]);

  return (
    <Dialog
      size="large"
      title={t("bulkConfirmStatus")}
      footer={
        <Button buttonType="secondary" type="button" onClick={(): void => void ref.close()}>
          {t("close")}
        </Button>
      }
    >
      {entries == null ? (
        <div className="tw-text-center">
          <i className="bwi bwi-spinner bwi-spin" title={t("loading")} aria-hidden="true"></i>{" "}
          {t("loading")}
        </div>
      ) : (
        <Table
          header={
            <tr>
              <TableHeaderCell colSpan={2}>{t("user")}</TableHeaderCell>
              <TableHeaderCell>{t("status")}</TableHeaderCell>
            </tr>
          }
        >
          {entries.map((item) => (
            <TableRow key={item.user.id}>
              <TableCell {...{ width: 30 }}>
                <MemberAvatar user={item.user} />
              </TableCell>
              <TableCell>
                {item.user.email}
                {item.user.name && (
                  <small className="tw-text-muted tw-block">{item.user.name}</small>
                )}
              </TableCell>
              <TableCell className={item.error ? "tw-text-danger" : undefined}>
                {item.message}
              </TableCell>
            </TableRow>
          ))}
        </Table>
      )}
    </Dialog>
  );
}

export type BulkReinviteFailureDialogData = {
  result: BulkActionResult;
  users: OrganizationUserView[];
  organization: Organization;
};

/** React port of `BulkReinviteFailureDialogComponent`; closes with the members to resend to. */
export function BulkReinviteFailureDialog() {
  const { t } = useI18n();
  const data = useDialogData<BulkReinviteFailureDialogData>();
  const ref = useDialogRef<OrganizationUserView[]>();
  const failed = useMemo(
    () =>
      data.result.failed.map((failedUser) => {
        const user = data.users.find((u) => u.id === failedUser.id);
        if (user == null) {
          throw new Error("Member not found");
        }
        return user;
      }),
    [data],
  );
  const dataSource = useMemo(() => {
    const source = new TableDataSource<OrganizationUserView>();
    source.setData(failed);
    return source;
  }, [failed]);
  const failCount = failed.length;
  const totalCount = (data.users.length ?? 0).toLocaleString();

  return (
    <Dialog
      size="large"
      titleContent={
        failCount > 1 ? t("bulkReinviteFailuresTitle", failCount) : t("bulkReinviteFailureTitle")
      }
      footer={
        <>
          <Button buttonType="primary" type="button" onClick={(): void => void ref.close(failed)}>
            {t("bulkResendInvitations")}
          </Button>
          <Button buttonType="secondary" type="button" onClick={(): void => void ref.close([])}>
            {t("cancel")}
          </Button>
        </>
      }
    >
      {t("bulkReinviteFailureDescription", failCount, totalCount)}{" "}
      <Link href="https://bitwarden.com/contact/" target="_blank" rel="noopener noreferrer">
        {t("contactSupportShort").toLowerCase()}
        <i className="bwi bwi-external-link" aria-hidden="true"></i>
      </Link>
      <div className="tw-max-h-[304px] tw-overflow-auto tw-mt-4">
        <Table
          dataSource={dataSource}
          header={
            <tr>
              <SortableHeader dataSource={dataSource} column="name" {...{ bitcell: "" }}>
                {t("name")}
              </SortableHeader>
            </tr>
          }
        >
          {(rows) =>
            rows.map((u) => (
              <TableRow key={u.id} className="tw-h-16">
                <TableCell>
                  <div className="tw-flex tw-items-center">
                    <MemberAvatar user={u} className="tw-mr-3" />
                    <div className="tw-flex tw-flex-col">
                      <div className="tw-flex tw-flex-row tw-gap-2">
                        <Link as="button" type="button">
                          {u.name ?? u.email}
                        </Link>
                      </div>
                      {u.name && <div className="tw-text-sm tw-text-muted">{u.email}</div>}
                    </div>
                  </div>
                </TableCell>
              </TableRow>
            ))
          }
        </Table>
      </div>
    </Dialog>
  );
}

export const InviteLinkCalloutDialogResult = Object.freeze({
  Skip: "skip",
  ShowMeHow: "showMeHow",
} as const);
export type InviteLinkCalloutDialogResult =
  (typeof InviteLinkCalloutDialogResult)[keyof typeof InviteLinkCalloutDialogResult];

/** React port of `InviteLinkCalloutDialogComponent`; open with `disableClose: true`. */
export function InviteLinkCalloutDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<InviteLinkCalloutDialogResult>();
  return (
    <Dialog
      size="large"
      footer={
        <div className="tw-w-full tw-flex tw-justify-center tw-gap-4 tw-pb-3">
          <Button
            id="invite-link-callout-dialog_button_skip"
            buttonType="secondary"
            type="button"
            onClick={(): void => void ref.close(InviteLinkCalloutDialogResult.Skip)}
          >
            {t("skip")}
          </Button>
          <Button
            id="invite-link-callout-dialog_button_show-me-how"
            buttonType="primary"
            type="button"
            onClick={(): void => void ref.close(InviteLinkCalloutDialogResult.ShowMeHow)}
          >
            {t("showMeHow")}
          </Button>
        </div>
      }
    >
      <div className="tw-pb-0">
        <Svg
          content={InviteLinkMarketing}
          ariaLabel={t("inviteLinkCalloutImageAlt")}
          className="tw-mx-2"
        />
        <div className="tw-px-12 tw-pt-6 tw-text-center">
          <div className="tw-px-12">
            <h2 className="tw-mb-4">{t("inviteLinkCalloutHeading")}</h2>
            <p className="tw-mb-4 tw-text-fg-body-subtle">{t("inviteLinkCalloutBody")}</p>
            {/* TODO(guided-tour removal): remove with the rest of the guided tour. */}
            <Typography
              as="p"
              variant="body2"
              className="tw-mb-0 tw-flex tw-items-center tw-justify-center tw-gap-2 tw-text-fg-body-subtle"
            >
              <i className="bwi bwi-info-circle" aria-hidden="true"></i>
              {t("inviteLinkCalloutTourPreviewNotice")}
            </Typography>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
