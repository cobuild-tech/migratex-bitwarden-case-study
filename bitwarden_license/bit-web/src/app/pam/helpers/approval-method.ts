import { AccessCondition, isHumanApproval, isIpAllowlist } from "../abstractions/access-rule";

type Translate = (key: string) => string;

/** React-friendly equivalent of the `approvalMethod` Angular pipe. */
export function approvalMethod(conditions: AccessCondition[], translate: Translate): string {
  return approvalMethodLabelKeys(conditions)
    .map((key) => translate(key))
    .join(", ");
}

/** The i18n keys describing how a rule grants access, in display order. */
export function approvalMethodLabelKeys(conditions: AccessCondition[]): string[] {
  const keys: string[] = [];
  if (conditions.some(isHumanApproval)) {
    keys.push("pamAccessRuleConditionRequiresApproval");
  }
  if (conditions.some(isIpAllowlist)) {
    keys.push("pamAccessRuleConditionIpRestricted");
  }
  return keys.length > 0 ? keys : ["pamAccessRuleConditionAutoApproved"];
}
