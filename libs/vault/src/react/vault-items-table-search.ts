import { useEffect, useMemo, useState } from "react";
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  filter,
  from,
  of,
  switchMap,
} from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getOptionalUserId } from "@bitwarden/common/auth/services/account.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { SearchService } from "@bitwarden/common/vault/abstractions/search.service";
import { SearchTextDebounceInterval } from "@bitwarden/common/vault/services/search.service";
import { CipherViewLike } from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import { useOptionalService, useService } from "@bitwarden/react-core";

/** Ids of the ciphers matching the active term, or `undefined` when no searchable term is active. */
export type CipherSearchMatches = Set<string> | undefined;

/**
 * React counterpart of `cipherSearchMatches`: resolves `SearchService` matches for a live term
 * into a set of cipher ids, so the table's synchronous predicate is a set lookup. The term is
 * debounced on its own; a new row set re-searches at once. Matches are keyed by id so a
 * re-decryption that replaces every cipher object keeps rows matched.
 */
export function useCipherSearchMatches<C extends CipherViewLike>(
  ciphers: readonly C[],
  term: string,
  organizationId: OrganizationId | undefined,
): CipherSearchMatches {
  const searchService = useService(SearchService);
  const accountService = useService(AccountService);
  const logService = useOptionalService(LogService);

  const subjects = useMemo(
    () => ({
      ciphers: new BehaviorSubject<readonly C[]>(ciphers),
      term: new BehaviorSubject<string>(term),
      organizationId: new BehaviorSubject<OrganizationId | undefined>(organizationId),
    }),
    // Seeded once; later values are pushed below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [matches, setMatches] = useState<CipherSearchMatches>(undefined);

  useEffect(() => subjects.ciphers.next(ciphers), [subjects, ciphers]);
  useEffect(() => subjects.term.next(term), [subjects, term]);
  useEffect(() => subjects.organizationId.next(organizationId), [subjects, organizationId]);

  useEffect(() => {
    const userId$ = accountService.activeAccount$.pipe(
      getOptionalUserId,
      filter((userId): userId is UserId => userId != null),
    );
    const subscription = combineLatest([
      subjects.ciphers,
      subjects.term.pipe(debounceTime(SearchTextDebounceInterval), distinctUntilChanged()),
      subjects.organizationId,
      userId$,
    ])
      .pipe(
        switchMap(([rows, searchTerm, organization, userId]) =>
          from(runSearch(searchService, userId, organization ?? null, searchTerm, rows)).pipe(
            catchError((error: unknown) => {
              logService?.error(error);
              return of<CipherSearchMatches>(undefined);
            }),
          ),
        ),
      )
      .subscribe(setMatches);
    return () => subscription.unsubscribe();
  }, [accountService, logService, searchService, subjects]);

  return matches;
}

async function runSearch<C extends CipherViewLike>(
  searchService: SearchService,
  userId: UserId,
  organizationId: OrganizationId | null,
  term: string,
  ciphers: readonly C[],
): Promise<CipherSearchMatches> {
  if (!(await searchService.isSearchable(term))) {
    return undefined;
  }
  const results = await searchService.searchCiphers(userId, organizationId, term, [...ciphers]);
  return new Set(results.map((cipher) => String(cipher.id)));
}
