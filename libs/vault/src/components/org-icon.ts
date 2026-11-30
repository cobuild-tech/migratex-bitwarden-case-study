import { ProductTierType } from "@bitwarden/common/billing/enums";
import type { BitwardenIcon } from "@bitwarden/components/shared/icon";

export function getOrgIconForTier(tier: ProductTierType): BitwardenIcon {
  switch (tier) {
    case ProductTierType.Free:
    case ProductTierType.Families:
      return "bwi-family";
    case ProductTierType.Teams:
    case ProductTierType.TeamsStarter:
    case ProductTierType.Enterprise:
      return "bwi-business";
    default:
      return "bwi-business";
  }
}

export type OrgIconSize = "default" | "small" | "large";
