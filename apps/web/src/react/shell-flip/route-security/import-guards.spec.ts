import { canActivateImportType } from "./import-guards";
import { guardContext } from "./route-security-test-helpers";

describe("canActivateImportType", () => {
  const guard = canActivateImportType("/tools/import");
  const run = (importType?: string) =>
    guard(guardContext("/tools/import/x", { params: importType == null ? {} : { importType } }));

  it("allows a real picker vendor", () => {
    expect(run("dashlane")).toBe(true);
    expect(run("bitwarden")).toBe(true);
  });

  it("redirects an unrecognized id, an Object.prototype name and a missing param", () => {
    expect(run("not-a-vendor")).toBe("/tools/import");
    expect(run("constructor")).toBe("/tools/import");
    expect(run()).toBe("/tools/import");
  });
});
