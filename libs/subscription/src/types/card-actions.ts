export const SubscriptionCardActions = {
  ContactSupport: "contact-support",
  ManageInvoices: "manage-invoices",
  ReinstateSubscription: "reinstate-subscription",
  Resubscribe: "resubscribe",
  UpdatePayment: "update-payment",
  UpgradePlan: "upgrade-plan",
} as const;

export type SubscriptionCardAction =
  (typeof SubscriptionCardActions)[keyof typeof SubscriptionCardActions];

export const AdditionalOptionsCardActions = {
  DownloadLicense: "download-license",
  CancelSubscription: "cancel-subscription",
} as const;

export type AdditionalOptionsCardAction =
  (typeof AdditionalOptionsCardActions)[keyof typeof AdditionalOptionsCardActions];

export const StorageCardActions = {
  AddStorage: "add-storage",
  RemoveStorage: "remove-storage",
} as const;

export type StorageCardAction = (typeof StorageCardActions)[keyof typeof StorageCardActions];
