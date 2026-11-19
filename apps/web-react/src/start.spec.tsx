import { screen, waitFor } from "@testing-library/react";

import { startWebReact } from "./start";

const bind = jest.fn();
const startWebServices = jest.fn();

jest.mock("./styles.css", () => ({}), { virtual: true });

jest.mock("@bitwarden/web-vault/react/shell-flip/start-web-services", () => ({
  startWebServices: (...args: unknown[]) => startWebServices(...args),
}));

jest.mock("@bitwarden/web-vault/react/shell-flip/app-shell/app", () => {
  const { Outlet } = jest.requireActual("react-router-dom");
  return { App: () => <Outlet /> };
});

jest.mock("@bitwarden/web-vault/react/shell-flip/route-security", () => ({
  createWebRouteRuntime: jest.fn(() => ({ guards: {} })),
  webRouteDeactivators: {},
}));

jest.mock("@bitwarden/web-vault/react/shell-flip/route-scopes", () => ({ WEB_ROUTE_SCOPES: {} }));

jest.mock("@bitwarden/web-vault/react/shell-flip/router-seams/web-router-ref", () => ({
  WebRouterRef: class WebRouterRef {},
}));

jest.mock("./router/web-route-sources", () => ({
  createWebRouteSources: jest.fn(() => []),
}));

jest.mock("@bitwarden/react-core", () => {
  const actual = jest.requireActual("@bitwarden/react-core");
  return {
    ...actual,
    createWebRouteTable: jest.fn(() => [{ path: "*", element: <p>route page</p> }]),
  };
});

describe("startWebReact", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    document.body.innerHTML = '<div id="root"></div>';
    window.location.hash = "#/anything";
    startWebServices.mockResolvedValue({
      services: { get: jest.fn(() => ({ bind })), has: jest.fn(() => true) },
    });
  });

  it("refuses to start the commercial flavor without its shell", async () => {
    await expect(startWebReact({ flavor: "bit" })).rejects.toThrow("must pass its shell");
    expect(startWebServices).not.toHaveBeenCalled();
  });

  it("starts the services first, binds the router to them, then renders the app", async () => {
    await startWebReact({ flavor: "oss" });

    expect(startWebServices).toHaveBeenCalledWith({ layers: undefined });
    expect(bind).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByText("route page")).toBeInTheDocument());
  });

  it("layers the commercial providers on the services", async () => {
    const layer = [] as never[];
    await startWebReact({
      flavor: "bit",
      bit: {
        tree: [],
        loaders: {},
        serviceLayers: [layer],
        createRuntime: jest.fn(() => ({ guards: {} })),
        scopes: {},
        deactivators: {},
      },
    });

    expect(startWebServices).toHaveBeenCalledWith({ layers: [layer] });
    await waitFor(() => expect(screen.getByText("route page")).toBeInTheDocument());
  });
});
