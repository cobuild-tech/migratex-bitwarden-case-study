import { AuditService } from "@bitwarden/common/abstractions/audit.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { PasswordStrengthServiceAbstraction } from "@bitwarden/common/tools/password-strength";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { BadgeVariant } from "@bitwarden/react-components";

export type ReportAnalysisContext = { organization: boolean };
export type ReusedPasswordResult = CipherView & { reusedCount: number };
export type ExposedPasswordResult = CipherView & { exposedXTimes: number };
export type WeakPasswordScore = {
  label: string;
  badgeVariant: BadgeVariant;
  sortOrder: number;
};
export type WeakPasswordResult = CipherView & {
  score: number;
  reportValue: WeakPasswordScore;
  scoreKey: number;
};
export type InactiveTwoFactorResult = CipherView & { instructionsUrl?: string };

function withReportData<T extends object>(cipher: CipherView, data: T): CipherView & T {
  return Object.assign(Object.create(Object.getPrototypeOf(cipher)) as CipherView, cipher, data);
}

function eligiblePasswordCipher(cipher: CipherView, context: ReportAnalysisContext) {
  return (
    cipher.type === CipherType.Login &&
    cipher.login?.password != null &&
    cipher.login.password !== "" &&
    !cipher.isDeleted &&
    (context.organization || cipher.edit) &&
    cipher.viewPassword
  );
}

export function findReusedPasswords(
  ciphers: CipherView[],
  context: ReportAnalysisContext,
): ReusedPasswordResult[] {
  const eligible = ciphers.filter((cipher) => eligiblePasswordCipher(cipher, context));
  const uses = new Map<string, number>();
  eligible.forEach((cipher) =>
    uses.set(cipher.login.password!, (uses.get(cipher.login.password!) ?? 0) + 1),
  );
  return eligible
    .filter((cipher) => (uses.get(cipher.login.password!) ?? 0) > 1)
    .map((cipher) => withReportData(cipher, { reusedCount: uses.get(cipher.login.password!)! }));
}

function scoreKey(score: number): WeakPasswordScore {
  switch (score) {
    case 4:
      return { label: "strong", badgeVariant: "success", sortOrder: 1 };
    case 3:
      return { label: "good", badgeVariant: "primary", sortOrder: 2 };
    case 2:
      return { label: "weak", badgeVariant: "warning", sortOrder: 3 };
    default:
      return { label: "veryWeak", badgeVariant: "danger", sortOrder: 4 };
  }
}

export function findWeakPasswords(
  ciphers: CipherView[],
  context: ReportAnalysisContext,
  passwordStrength: PasswordStrengthServiceAbstraction,
): WeakPasswordResult[] {
  return ciphers.flatMap((cipher) => {
    if (!eligiblePasswordCipher(cipher, context)) {
      return [];
    }
    const username = cipher.login.username;
    let userInput: string[] = [];
    if (!Utils.isNullOrWhitespace(username)) {
      const normalized = username!.includes("@")
        ? username!.substring(0, username!.indexOf("@"))
        : username!;
      userInput = normalized
        .trim()
        .toLowerCase()
        .split(/[^A-Za-z0-9]/)
        .filter((value) => value.length >= 3);
    }
    const result = passwordStrength.getPasswordStrength(
      cipher.login.password!,
      null,
      userInput.length > 0 ? userInput : null,
    );
    if (result.score == null || result.score > 2) {
      return [];
    }
    const reportValue = scoreKey(result.score);
    return [
      withReportData(cipher, {
        score: result.score,
        reportValue,
        scoreKey: reportValue.sortOrder,
      }),
    ];
  });
}

export async function findExposedPasswords(
  ciphers: CipherView[],
  context: ReportAnalysisContext,
  audit: AuditService,
): Promise<ExposedPasswordResult[]> {
  const results = await Promise.all(
    ciphers
      .filter((cipher) => eligiblePasswordCipher(cipher, context))
      .map(async (cipher) => {
        const exposedXTimes = await audit.passwordLeaked(cipher.login.password!);
        return exposedXTimes > 0 ? withReportData(cipher, { exposedXTimes }) : null;
      }),
  );
  return results
    .filter((cipher): cipher is ExposedPasswordResult => cipher != null)
    .sort((left, right) => right.exposedXTimes - left.exposedXTimes);
}

export function findUnsecuredWebsites(
  ciphers: CipherView[],
  context: ReportAnalysisContext,
): CipherView[] {
  return ciphers.filter(
    (cipher) =>
      cipher.type === CipherType.Login &&
      cipher.login.hasUris &&
      !cipher.isDeleted &&
      (context.organization || cipher.edit) &&
      cipher.login.uris.some((uri) => uri.uri?.startsWith("http://")),
  );
}

export async function loadTwoFactorDirectory(
  request: typeof fetch = fetch,
): Promise<Map<string, string>> {
  const response = await request("https://api.2fa.directory/v3/totp.json");
  if (response.status !== 200) {
    throw new Error("Unable to load the two-factor directory");
  }
  const services = new Map<string, string>();
  const entries = (await response.json()) as [
    string,
    {
      domain?: string;
      documentation?: string;
      "additional-domains"?: string[];
    },
  ][];
  entries.forEach(([, service]) => {
    if (service.domain == null || service.documentation == null) {
      return;
    }
    service["additional-domains"]?.forEach((domain) =>
      services.set(domain, service.documentation!),
    );
    services.set(service.domain, service.documentation);
  });
  return services;
}

export function findInactiveTwoFactor(
  ciphers: CipherView[],
  context: ReportAnalysisContext,
  services: Map<string, string>,
): InactiveTwoFactorResult[] {
  return ciphers.flatMap((cipher) => {
    if (
      cipher.type !== CipherType.Login ||
      (cipher.login.totp != null && cipher.login.totp !== "") ||
      !cipher.login.hasUris ||
      cipher.isDeleted ||
      (!context.organization && !cipher.edit) ||
      !cipher.viewPassword
    ) {
      return [];
    }
    for (const entry of cipher.login.uris) {
      if (!entry.uri) {
        continue;
      }
      const uri = entry.uri.replace("www.", "");
      const host = Utils.getHost(uri);
      const domain = Utils.getDomain(uri);
      // Angular flags any directory hit, even one with empty documentation (no chip then).
      const key =
        host && services.has(host) ? host : domain && services.has(domain) ? domain : null;
      if (key != null) {
        return [withReportData(cipher, { instructionsUrl: services.get(key) })];
      }
    }
    return [];
  });
}
