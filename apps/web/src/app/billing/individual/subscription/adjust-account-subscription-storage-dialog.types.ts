import { SubscriptionCadence } from "@bitwarden/common/billing/types/subscription-pricing-tier";

export type RemoveStorage = {
  type: "remove";
  existing: number;
};

export type AddStorage = {
  type: "add";
  price: number;
  provided: number;
  cadence: SubscriptionCadence;
  existing?: number;
};

export type AdjustAccountSubscriptionStorageDialogParams = RemoveStorage | AddStorage;
