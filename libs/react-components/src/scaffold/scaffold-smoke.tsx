import { version } from "react";

/**
 * Scaffold check for the Angular → React migration (unit u01). It proves a TSX component
 * from this lib renders with the shared Tailwind preset. Remove it once real CL
 * components land in u04.
 */
export function ScaffoldSmoke() {
  return (
    <p className="tw-p-4 tw-text-main" data-testid="scaffold-smoke">
      React {version}
    </p>
  );
}
