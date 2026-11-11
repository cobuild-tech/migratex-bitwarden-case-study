import { ComponentType, useEffect, useState } from "react";
import { firstValueFrom } from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { CipherViewLikeUtils } from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import { LogService } from "@bitwarden/logging";
import { useParams, useService } from "@bitwarden/react-core";

/**
 * Organization context for the admin-console cipher reports, mirroring the setup each Angular
 * `organizations/*-report.component.ts` performs in `ngOnInit` before `super.ngOnInit()`.
 */
export type OrganizationReportScope = {
  /** Undefined when the lookup came back empty or setup failed; Angular then loads nothing. */
  organization: Organization | undefined;
  loadCiphers: () => Promise<CipherView[]>;
  canManageCipher: (cipher: CipherView) => boolean;
};

/** Angular `canManageCipher` from the organization report components. */
export function canManageOrganizationCipher(
  cipher: CipherView,
  organization: Organization,
  sharedCollectionIds: ReadonlySet<string>,
  manageableCipherIds: ReadonlySet<string>,
): boolean {
  if (
    CipherViewLikeUtils.isUnassigned(cipher) ||
    !cipher.collectionIds?.some((id) => sharedCollectionIds.has(id))
  ) {
    return false;
  }
  if (organization.allowAdminAccessToAllCollectionItems) {
    return true;
  }
  return manageableCipherIds.has(cipher.id);
}

const EMPTY_SCOPE: OrganizationReportScope = {
  organization: undefined,
  loadCiphers: async () => [],
  canManageCipher: () => false,
};

function useOrganizationReportScope(logTag: string) {
  const { organizationId } = useParams();
  const accounts = useService(AccountService);
  const organizations = useService(OrganizationService);
  const ciphers = useService(CipherService);
  const collections = useService(CollectionService);
  const log = useService(LogService);
  const [scope, setScope] = useState<OrganizationReportScope | null>(null);

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        log.info(`[${logTag}] org setup start`);
        const userId = await firstValueFrom(accounts.activeAccount$.pipe(getUserId));
        const organization = await firstValueFrom(
          organizations.organizations$(userId).pipe(getOrganizationById(organizationId as string)),
        );
        if (organization == null) {
          // Angular continues with `organization` undefined and `getAllCiphers()` returns [].
          log.info(`[${logTag}] organization context loaded found=false`);
          if (current) setScope(EMPTY_SCOPE);
          return;
        }
        const manageable = await ciphers.getAll(userId);
        const manageableCipherIds = new Set<string>(manageable.map((c) => c.id));
        const decrypted = await firstValueFrom(collections.decryptedCollections$(userId));
        const sharedCollectionIds = new Set<string>(
          decrypted
            .filter((c) => !c.isDefaultCollection && c.organizationId === organization.id)
            .map((c) => c.id as string),
        );
        log.info(
          `[${logTag}] org setup complete manageable=${manageableCipherIds.size} shared=${sharedCollectionIds.size}`,
        );
        if (!current) return;
        setScope({
          organization,
          loadCiphers: () => ciphers.getAllFromApiForOrganization(organization.id, true),
          canManageCipher: (cipher) =>
            canManageOrganizationCipher(
              cipher,
              organization,
              sharedCollectionIds,
              manageableCipherIds,
            ),
        });
      } catch (error) {
        log.error(`[${logTag}] org setup failure`, error);
        // Angular logs and never loads; the page stays on its empty pre-load state.
        if (current) setScope(EMPTY_SCOPE);
      }
    })();
    return () => {
      current = false;
    };
  }, [accounts, ciphers, collections, log, logTag, organizationId, organizations]);

  return scope;
}

/** Resolves the organization scope, then renders the shared personal report in admin mode. */
export function organizationReport(
  Page: ComponentType<{ scope?: OrganizationReportScope; pending?: boolean }>,
  logTag: string,
) {
  function OrganizationReportPage() {
    const scope = useOrganizationReportScope(logTag);
    if (scope == null) {
      return <Page pending />;
    }
    return <Page key={scope.organization?.id ?? "missing"} scope={scope} />;
  }
  OrganizationReportPage.displayName = `Organization(${Page.displayName ?? Page.name})`;
  return OrganizationReportPage;
}
