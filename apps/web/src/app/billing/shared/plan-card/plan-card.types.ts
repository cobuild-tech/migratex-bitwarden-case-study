import { ProductTierType } from "@bitwarden/common/billing/enums";

export interface PlanCard {
  title: string;
  costPerMember: number;
  isDisabled: boolean;
  isAnnual: boolean;
  isSelected: boolean;
  productTier: ProductTierType;
}
