import { buildPath, requestQueryParams, routerPath, routerPathname } from "./route-request";
import { requestFor } from "./route-security-test-helpers";

describe("route-request", () => {
  describe("routerPath", () => {
    it("reads the path and query from the request URL", () => {
      expect(routerPath(requestFor("https://v.example/vault?a=1"))).toBe("/vault?a=1");
    });

    it("prefers a hash router path when the URL carries one", () => {
      expect(routerPath(requestFor("https://v.example/index.html#/vault?a=1"))).toBe("/vault?a=1");
    });

    it("strips the query for the pathname", () => {
      expect(routerPathname(requestFor("https://v.example/#/vault/x?a=1"))).toBe("/vault/x");
    });
  });

  it("turns repeated query keys into arrays", () => {
    expect(requestQueryParams(requestFor("https://v.example/x?a=1&a=2&b=3"))).toEqual({
      a: ["1", "2"],
      b: "3",
    });
  });

  describe("buildPath", () => {
    it("treats a relative first command as rooted", () => {
      expect(buildPath(["lock"], { queryParams: { promptBiometric: true } })).toBe(
        "/lock?promptBiometric=true",
      );
    });

    it("resolves ../ against the root", () => {
      expect(buildPath(["../reports"])).toBe("/reports");
    });

    it("encodes later commands as single segments", () => {
      expect(buildPath(["/organizations", "a b", "x"])).toBe("/organizations/a%20b/x");
    });

    it("drops null query values and appends a fragment", () => {
      expect(buildPath(["/"], { queryParams: { a: null, b: ["1", "2"] }, fragment: "f" })).toBe(
        "/?b=1&b=2#f",
      );
    });
  });
});
