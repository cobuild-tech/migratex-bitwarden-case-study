import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom, lastValueFrom, switchMap } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { CipherId, UserId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { CipherRepromptType } from "@bitwarden/common/vault/enums/cipher-reprompt-type";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { LogService } from "@bitwarden/logging";
import { useObservable, useOptionalService, useService } from "@bitwarden/react-core";
import { CipherFormConfigService } from "@bitwarden/vault/cipher-form/abstractions/cipher-form-config.service";
import { VaultItemDialogResult } from "@bitwarden/vault/react/vault-item-dialog-data";

import { AdminConsoleCipherFormConfigService } from "../../app/vault/org-vault/services/admin-console-cipher-form-config.service";
import { useWebVaultDialogs } from "../vault/web-vault-item-dialog";

export type CipherReportFilter = number | string;
export type CipherReportAnalyzer<T extends CipherView> = (ciphers: CipherView[]) => Promise<T[]>;
/**
 * Re-evaluates one saved cipher, mirroring `determinedUpdatedCipherReportStatus`. Returns the
 * updated report row, or null when the cipher no longer meets the report criteria.
 */
export type CipherReportUpdater<T extends CipherView> = (
  updated: CipherView,
  current: T[],
) => Promise<T | null>;

export type CipherReportController<T extends CipherView> = {
  status: "idle" | "loading" | "ready" | "error";
  /** True once a load has completed; mirrors Angular `hasLoaded` so reloads keep rows visible. */
  hasLoaded: boolean;
  rows: T[];
  allRows: T[];
  organizations: Organization[];
  filters: CipherReportFilter[];
  selectedFilter: CipherReportFilter;
  setSelectedFilter: (filter: CipherReportFilter) => void;
  getFilterName: (filter: CipherReportFilter) => string;
  getFilterCount: (filter: CipherReportFilter) => number;
  showFilter: boolean;
  useToggleGroup: boolean;
  vaultMessageKey: "vault" | "vaults";
  load: () => Promise<void>;
  canManageCipher: (cipher: T) => boolean;
  selectCipher: (cipher: T) => Promise<void>;
};

export function useCipherReport<T extends CipherView>({
  analyze,
  autoLoad = true,
  organization,
  canManageCipher = () => true,
  updateCipher,
  recalculate,
  loadCiphers,
}: {
  /** Organization reports read ciphers from the organization API instead of the user vault. */
  loadCiphers?: (userId: UserId) => Promise<CipherView[]>;
  /**
   * For reports whose rows depend on each other (reused passwords): rebuild every row from the
   * edited cipher instead of updating one row.
   */
  recalculate?: (result: VaultItemDialogResult, cipher: CipherView) => Promise<T[]>;
  analyze: CipherReportAnalyzer<T>;
  updateCipher?: CipherReportUpdater<T>;
  autoLoad?: boolean;
  organization?: Organization;
  canManageCipher?: (cipher: T) => boolean;
}): CipherReportController<T> {
  const accounts = useService(AccountService);
  const ciphers = useService(CipherService);
  const organizationsService = useService(OrganizationService);
  const sync = useService(SyncService);
  const formConfig = useService(CipherFormConfigService);
  const adminFormConfig = useOptionalService(AdminConsoleCipherFormConfigService);
  const { item: itemDialog, reprompt } = useWebVaultDialogs();
  const log = useService(LogService);
  const [status, setStatus] = useState<CipherReportController<T>["status"]>(
    autoLoad ? "loading" : "idle",
  );
  const [hasLoaded, setHasLoaded] = useState(false);
  const [allRows, setAllRows] = useState<T[]>([]);
  const allRowsRef = useRef<T[]>([]);
  const [selectedFilter, setSelectedFilter] = useState<CipherReportFilter>(0);
  const selectedFilterRef = useRef<CipherReportFilter>(0);
  const mounted = useRef(true);
  const organizations$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => organizationsService.organizations$(userId)),
      ),
    [accounts, organizationsService],
  );
  const organizations = useObservable(organizations$, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const applyFilter = useCallback((filter: CipherReportFilter) => {
    selectedFilterRef.current = filter;
    setSelectedFilter(filter);
  }, []);
  const filterRows = useCallback((rows: T[], filter: CipherReportFilter) => {
    if (filter === 1) {
      return rows.filter((cipher) => !cipher.organizationId);
    }
    if (typeof filter === "string") {
      return rows.filter((cipher) => cipher.organizationId === filter);
    }
    return rows;
  }, []);
  const rows = useMemo(
    () => filterRows(allRows, selectedFilter),
    [allRows, filterRows, selectedFilter],
  );
  const runLoad = useCallback(
    async (fullSync: boolean) => {
      setStatus("loading");
      try {
        if (fullSync) {
          await sync.fullSync(false);
        }
        const userId = await firstValueFrom(accounts.activeAccount$.pipe(getUserId));
        const decrypted = loadCiphers
          ? await loadCiphers(userId)
          : await ciphers.getAllDecrypted(userId);
        const results = await analyze(decrypted);
        if (!mounted.current) {
          return;
        }
        // Angular keeps the selected filter across loads: its reset branch keys off a status
        // field nothing sets, so it never runs.
        allRowsRef.current = results;
        setAllRows(results);
        setHasLoaded(true);
        setStatus("ready");
      } catch (error) {
        log.error("[CipherReport] load failure", error);
        if (mounted.current) {
          setStatus("error");
        }
      }
    },
    [accounts, analyze, ciphers, loadCiphers, log, sync],
  );
  const load = useCallback(() => runLoad(true), [runLoad]);

  useEffect(() => {
    if (autoLoad) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load synchronizes Angular services.
      void runLoad(true);
    }
  }, [autoLoad, runLoad]);

  // Mirrors CipherReportComponent.refresh(): update only the edited row in place, without a
  // loading state or a re-analysis of the whole vault.
  const refresh = useCallback(
    async (result: VaultItemDialogResult, cipher: T) => {
      try {
        let next = allRowsRef.current;
        if (recalculate && result === VaultItemDialogResult.Deleted) {
          next = await recalculate(result, cipher);
        } else if (result === VaultItemDialogResult.Deleted) {
          next = next.filter((row) => row.id !== cipher.id);
        } else {
          const userId = await firstValueFrom(accounts.activeAccount$.pipe(getUserId));
          let encrypted = await ciphers.get(cipher.id, userId);
          if (organization) {
            // Angular `refresh()` re-reads through the admin console path when it is active.
            encrypted =
              (await adminFormConfig!.getCipher(cipher.id as CipherId, organization)) ?? encrypted;
          }
          const updated = await ciphers.decrypt(encrypted, userId);
          if (recalculate) {
            next = await recalculate(result, updated);
          } else {
            const row = updateCipher
              ? await updateCipher(updated, next)
              : ((await analyze([updated]))[0] ?? null);
            const index = next.findIndex((existing) => existing.id === updated.id);
            if (index === -1) {
              log.warning("[CipherReport] Saved cipher not found in report list");
            } else {
              next = [...next];
              if (row == null) {
                next.splice(index, 1);
              } else {
                next[index] = row;
              }
            }
          }
        }
        if (!mounted.current) {
          return;
        }
        allRowsRef.current = next;
        setAllRows(next);
      } catch (error) {
        log.error("[CipherReport] refresh failure", error);
      }
    },
    [accounts, adminFormConfig, analyze, ciphers, log, organization, recalculate, updateCipher],
  );

  const selectCipher = useCallback(
    async (cipher: T) => {
      if (!canManageCipher(cipher)) {
        return;
      }
      if (cipher.reprompt !== CipherRepromptType.None && !(await reprompt.showPasswordPrompt())) {
        return;
      }
      const config = organization
        ? await adminFormConfig!.buildConfig("edit", cipher.id as CipherId, cipher.type)
        : await formConfig.buildConfig("edit", cipher.id as CipherId, cipher.type);
      const ref = itemDialog.open({
        mode: "view",
        formConfig: config,
        isAdminConsoleAction: organization != null,
      });
      const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
      if (result === VaultItemDialogResult.Saved || result === VaultItemDialogResult.Deleted) {
        await refresh(result, cipher);
      }
    },
    [adminFormConfig, canManageCipher, formConfig, itemDialog, organization, refresh, reprompt],
  );

  const filters = useMemo<CipherReportFilter[]>(() => {
    const values: CipherReportFilter[] = [0];
    if (allRows.some((cipher) => cipher.organizationId == null)) {
      values.push(1);
    }
    allRows.forEach((cipher) => {
      if (cipher.organizationId != null && !values.includes(cipher.organizationId)) {
        values.push(cipher.organizationId);
      }
    });
    return values;
  }, [allRows]);
  const getFilterName = useCallback(
    (filter: CipherReportFilter) => {
      if (filter === 0) {
        return "all";
      }
      if (filter === 1) {
        return "me";
      }
      return organizations.find((organization) => organization.id === filter)?.name ?? "";
    },
    [organizations],
  );
  const getFilterCount = useCallback(
    (filter: CipherReportFilter) => filterRows(allRows, filter).length,
    [allRows, filterRows],
  );

  return {
    status,
    hasLoaded,
    rows,
    allRows,
    organizations,
    filters,
    selectedFilter,
    setSelectedFilter: applyFilter,
    getFilterName,
    getFilterCount,
    showFilter: filters.length > 2,
    useToggleGroup: filters.length <= 5,
    vaultMessageKey: filters.length > 2 ? "vaults" : "vault",
    load,
    canManageCipher,
    selectCipher,
  };
}
