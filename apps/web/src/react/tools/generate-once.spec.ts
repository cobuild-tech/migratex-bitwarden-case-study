import { mock } from "jest-mock-extended";
import {
  endWith,
  firstValueFrom,
  ignoreElements,
  map,
  Observable,
  of,
  switchMap,
  takeUntil,
  timer,
} from "rxjs";

import { Account } from "@bitwarden/common/auth/abstractions/account.service";
import {
  CredentialGeneratorService,
  GeneratedCredential,
  GenerateRequest,
} from "@bitwarden/generator-core";

import { generateOnce } from "./generate-once";

const account = { id: "00000000-0000-0000-0000-000000000001" } as Account;

/** Like the real service: async settings, and the stream ends when `on$` completes. */
function asyncGenerator() {
  const generator = mock<CredentialGeneratorService>();
  generator.generate$.mockImplementation(({ on$ }) => {
    const request$ = on$ as Observable<GenerateRequest>;
    return request$.pipe(
      switchMap((request) =>
        timer(1).pipe(map(() => ({ credential: `from ${request.source}` }) as GeneratedCredential)),
      ),
      takeUntil(request$.pipe(ignoreElements(), endWith(true))),
    );
  });
  return generator;
}

describe("generateOnce", () => {
  it("shows the bug it avoids: a completing on$ ends generate$ before any credential", async () => {
    const generator = asyncGenerator();

    await expect(
      firstValueFrom(generator.generate$({ on$: of({ source: "export" } as GenerateRequest), account$: of(account) })),
    ).rejects.toThrow("no elements in sequence");
  });

  it("keeps on$ and account$ open until the first credential arrives", async () => {
    const generator = asyncGenerator();

    const generated = await generateOnce(generator, { source: "export" } as GenerateRequest, of(account));

    expect(generated.credential).toBe("from export");
  });
});
