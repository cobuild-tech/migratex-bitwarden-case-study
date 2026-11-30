export interface SecretsManagerSubscriptionOptions {
  interval: "year" | "month";

  /**
   * The current number of seats the organization subscribes to.
   */
  seatCount: number;

  /**
   * Optional auto-scaling limit for the number of seats the organization can subscribe to.
   * Undefined when the organization has no autoscale limit; consumers check for null.
   */
  maxAutoscaleSeats: number | undefined;

  /**
   * The price per seat for the subscription.
   */
  seatPrice: number;

  /**
   * The number of service accounts that are included in the base subscription.
   */
  baseServiceAccountCount: number;

  /**
   * The number of permanent service accounts retained from a pricing migration.
   * These are free and excluded from the billable additional count.
   */
  graceServiceAccounts: number;

  /**
   * The current number of additional service accounts the organization subscribes to.
   */
  additionalServiceAccounts: number;

  /**
   * Optional auto-scaling limit for the number of additional service accounts the organization can subscribe to.
   * Undefined when there is no limit; consumers check for null.
   */
  maxAutoscaleServiceAccounts: number | undefined;

  /**
   * The price per additional service account for the subscription.
   */
  additionalServiceAccountPrice: number;
}
