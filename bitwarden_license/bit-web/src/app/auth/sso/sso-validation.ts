import { SsoType } from "@bitwarden/common/auth/enums/sso";

/** Framework-neutral counterpart of the Angular SSO-type validator. */
export function validSsoType(value: SsoType): boolean {
  return value !== SsoType.None;
}
