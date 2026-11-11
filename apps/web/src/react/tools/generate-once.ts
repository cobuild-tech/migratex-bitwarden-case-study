import { concat, firstValueFrom, NEVER, Observable, of } from "rxjs";

import { Account } from "@bitwarden/common/auth/abstractions/account.service";
import {
  CredentialGeneratorService,
  GeneratedCredential,
  GenerateRequest,
} from "@bitwarden/generator-core";

/**
 * Generates one credential, as Angular does by calling `next()` on a long-lived `on$` subject.
 *
 * `generate$` completes when `on$` completes. `of(request)` completes synchronously, before the
 * settings load, so `firstValueFrom` would reject with `EmptyError`. `on$` therefore stays open
 * until the first credential arrives and `firstValueFrom` unsubscribes. `account$` likewise.
 */
export function generateOnce(
  generator: CredentialGeneratorService,
  request: GenerateRequest,
  account$: Observable<Account>,
): Promise<GeneratedCredential> {
  return firstValueFrom(
    generator.generate$({
      on$: concat(of(request), NEVER),
      account$: concat(account$, NEVER),
    }),
  );
}
