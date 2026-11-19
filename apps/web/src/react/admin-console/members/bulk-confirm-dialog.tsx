import { useEffect, useMemo, useState } from "react";
import { firstValueFrom, map, switchMap } from "rxjs";

import {
  OrganizationUserApiService,
  OrganizationUserService,
} from "@bitwarden/admin-console/common";
import { OrganizationUserStatusType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { KeyService } from "@bitwarden/key-management";
import {
  EncryptService,
  LegacyCompatKeyService,
  SymmetricCryptoKey,
} from "@bitwarden/legacy-crypto";
import {
  Avatar,
  Button,
  Callout,
  Dialog,
  Link,
  Table,
  TableCell,
  TableHeaderCell,
  TableRow,
  Typography,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { BulkMember } from "./bulk-dialogs";
import { memberName, resolveAvatarId } from "./member-helpers";

/**
 * The abstract members of `BaseBulkConfirmComponent`. The organization dialog builds its own;
 * the provider members page (u27) passes provider implementations so both share this view.
 */
export type BulkConfirmSource = {
  isAccepted: (user: BulkMember) => boolean;
  getPublicKeys: (
    userIds: string[],
  ) => Promise<{ data: { id: string; userId: string; key: string }[] }>;
  getCryptoKey: () => Promise<SymmetricCryptoKey>;
  postConfirmRequest: (
    userIdsWithKeys: { id: string; key: string }[],
  ) => Promise<{ data: { id: string; error: string }[] }>;
};

export type BulkConfirmDialogData =
  | { organization: Organization; users: BulkMember[] }
  | { source: BulkConfirmSource; users: BulkMember[] };

function errorMessage(error: unknown): string {
  return (error as { message?: string } | null | undefined)?.message ?? String(error);
}

function MemberAvatar({ user }: { user: BulkMember }) {
  return (
    <Avatar
      text={memberName(user) ?? undefined}
      id={resolveAvatarId(user)}
      color={user.avatarColor}
    />
  );
}

/** React port of `BulkConfirmDialogComponent` and `BaseBulkConfirmComponent`. */
export function BulkConfirmDialog() {
  const { t } = useI18n();
  const data = useDialogData<BulkConfirmDialogData>();
  const { users } = data;
  const ref = useDialogRef();
  const accountService = useService(AccountService);
  const keyService = useService(KeyService);
  const legacyCompatKeyService = useService(LegacyCompatKeyService);
  const encryptService = useService(EncryptService);
  const organizationUserApiService = useService(OrganizationUserApiService);
  const organizationUserService = useService(OrganizationUserService);

  const organization = "organization" in data ? data.organization : undefined;
  const providedSource = "source" in data ? data.source : undefined;
  const source = useMemo<BulkConfirmSource>(() => {
    if (providedSource != null) {
      return providedSource;
    }
    const org = organization as Organization;
    return {
      isAccepted: (user) => user.status === OrganizationUserStatusType.Accepted,
      getPublicKeys: async (userIds) => {
        const userId = await firstValueFrom(accountService.activeAccount$.pipe(getUserId));
        return await organizationUserApiService.postOrganizationUsersPublicKey(
          org.id,
          userIds,
          userId,
        );
      },
      getCryptoKey: () =>
        firstValueFrom(
          accountService.activeAccount$.pipe(
            getUserId,
            switchMap((userId) => keyService.orgKeys$(userId)),
            map((orgKeys) => {
              const key = orgKeys?.[org.id] ?? undefined;
              if (key == null) {
                throw new Error(`Organization key not found for org ${org.id}`);
              }
              return key;
            }),
          ),
        ),
      postConfirmRequest: async (userIdsWithKeys) =>
        await firstValueFrom(organizationUserService.bulkConfirmUsers(org, userIdsWithKeys)),
    };
  }, [
    accountService,
    keyService,
    organization,
    organizationUserApiService,
    organizationUserService,
    providedSource,
  ]);

  const filteredUsers = useMemo(
    () => users.filter((user) => source.isAccepted(user)),
    [source, users],
  );
  const excludedUsers = useMemo(
    () => users.filter((user) => !source.isAccepted(user)),
    [source, users],
  );
  const [publicKeys, setPublicKeys] = useState(new Map<string, Uint8Array>());
  const [fingerprints, setFingerprints] = useState(new Map<string, string>());
  const [statuses, setStatuses] = useState(new Map<string, string>());
  const [done, setDone] = useState(filteredUsers.length === 0);
  const [loading, setLoading] = useState(filteredUsers.length > 0);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (filteredUsers.length === 0) {
      return;
    }

    let active = true;
    void (async () => {
      try {
        const response = await source.getPublicKeys(filteredUsers.map((user) => user.id));
        const nextPublicKeys = new Map<string, Uint8Array>();
        const nextFingerprints = new Map<string, string>();
        for (const entry of response.data) {
          const publicKey = Utils.fromB64ToArray(entry.key);
          const fingerprint = await legacyCompatKeyService.getFingerprint(entry.userId, publicKey);
          if (fingerprint != null) {
            nextPublicKeys.set(entry.id, publicKey);
            nextFingerprints.set(entry.id, fingerprint.join("-"));
          }
        }
        if (active) {
          setPublicKeys(nextPublicKeys);
          setFingerprints(nextFingerprints);
        }
      } catch (e) {
        if (active) {
          setError(errorMessage(e));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [filteredUsers, legacyCompatKeyService, source]);

  const submit = async () => {
    setLoading(true);
    try {
      const organizationKey = await source.getCryptoKey();
      const userIdsWithKeys: { id: string; key: string }[] = [];
      for (const user of filteredUsers) {
        const publicKey = publicKeys.get(user.id);
        if (publicKey == null) {
          continue;
        }
        const encryptedKey = await encryptService.encapsulateKeyUnsigned(
          organizationKey,
          publicKey,
        );
        if (encryptedKey.encryptedString == null) {
          throw new Error("Key not found.");
        }
        userIdsWithKeys.push({ id: user.id, key: encryptedKey.encryptedString });
      }

      const response = await source.postConfirmRequest(userIdsWithKeys);
      setStatuses(
        new Map(
          response.data.map((entry) => [
            entry.id,
            entry.error !== "" ? entry.error : t("bulkConfirmMessage"),
          ]),
        ),
      );
      setDone(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog
      size="large"
      title={t("confirmUsers")}
      loading={loading}
      footer={
        <>
          {!done && (
            <Button type="button" buttonType="primary" action={submit} disabled={loading}>
              {t("confirm")}
            </Button>
          )}
          <Button buttonType="secondary" type="button" onClick={(): void => void ref.close()}>
            {t("close")}
          </Button>
        </>
      }
    >
      {filteredUsers.length === 0 && (
        <Callout type="danger">{t("noSelectedUsersApplicable")}</Callout>
      )}
      {error && (
        <Callout type="danger" title={t("error")}>
          {error}
        </Callout>
      )}
      {!loading && !done && (
        <>
          <Typography as="p" variant="body1">
            {t("fingerprintEnsureIntegrityVerify")}{" "}
            <Link
              href="https://bitwarden.com/help/fingerprint-phrase/"
              target="_blank"
              rel="noreferrer"
            >
              {t("learnMore")}
            </Link>
          </Typography>
          <Table
            header={
              <tr>
                <TableHeaderCell colSpan={2}>{t("user")}</TableHeaderCell>
                <TableHeaderCell>{t("fingerprint")}</TableHeaderCell>
              </tr>
            }
          >
            {filteredUsers.map((user) => (
              <TableRow key={user.id}>
                <TableCell className="tw-w-5">
                  <MemberAvatar user={user} />
                </TableCell>
                <TableCell>
                  {user.email}
                  {user.name && <p className="tw-text-muted tw-text-sm">{user.name}</p>}
                </TableCell>
                <TableCell>{fingerprints.get(user.id)}</TableCell>
              </TableRow>
            ))}
            {excludedUsers.map((user) => (
              <tr key={user.id} className="tw-align-middle">
                <TableCell className="tw-w-5">
                  <MemberAvatar user={user} />
                </TableCell>
                <TableCell>
                  {user.email}
                  {user.name && <p className="tw-text-muted tw-text-sm">{user.name}</p>}
                </TableCell>
                <TableCell>{t("bulkFilteredMessage")}</TableCell>
              </tr>
            ))}
          </Table>
        </>
      )}
      {!loading && done && (
        <Table
          header={
            <tr>
              <TableHeaderCell colSpan={2}>{t("user")}</TableHeaderCell>
              <TableHeaderCell>{t("status")}</TableHeaderCell>
            </tr>
          }
        >
          {filteredUsers.map((user) => (
            <TableRow key={user.id}>
              <TableCell className="tw-w-5">
                <MemberAvatar user={user} />
              </TableCell>
              <TableCell>
                {user.email}
                {user.name && <p className="tw-text-muted tw-text-sm">{user.name}</p>}
              </TableCell>
              <TableCell>{statuses.get(user.id) ?? t("bulkFilteredMessage")}</TableCell>
            </TableRow>
          ))}
        </Table>
      )}
    </Dialog>
  );
}
