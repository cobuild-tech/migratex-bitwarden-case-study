import { render, screen } from "@testing-library/react";

import { ServiceLocator } from "./service-locator";
import { ServicesProvider, useOptionalService, useService } from "./services";

abstract class GreetingService {
  abstract greet(): string;
}

function Greeting() {
  return <p data-testid="greeting">{useService(GreetingService).greet()}</p>;
}

describe("useService", () => {
  it("resolves the service from the provided locator", () => {
    const service: GreetingService = { greet: () => "hello" };
    const locator: ServiceLocator = {
      get: <T,>(token: unknown) => (token === GreetingService ? service : undefined) as T,
      getOptional: (): null => null,
    };

    render(
      <ServicesProvider locator={locator}>
        <Greeting />
      </ServicesProvider>,
    );

    expect(screen.getByTestId("greeting")).toHaveTextContent("hello");
  });

  it("throws outside a ServicesProvider", () => {
    jest.spyOn(console, "error").mockImplementation(() => {});

    expect(() => render(<Greeting />)).toThrow(
      "useService must be used inside a ServicesProvider.",
    );
  });
});

function OptionalGreeting() {
  const service = useOptionalService(GreetingService);
  return <p data-testid="greeting">{service ? service.greet() : "none"}</p>;
}

describe("useOptionalService", () => {
  it("returns the service when the locator provides it", () => {
    const service: GreetingService = { greet: () => "hello" };
    const locator: ServiceLocator = {
      get: <T,>() => service as T,
      getOptional: <T,>(token: unknown) => (token === GreetingService ? (service as T) : null),
    };

    render(
      <ServicesProvider locator={locator}>
        <OptionalGreeting />
      </ServicesProvider>,
    );

    expect(screen.getByTestId("greeting")).toHaveTextContent("hello");
  });

  it("returns null when nothing provides the token", () => {
    const locator: ServiceLocator = {
      get: () => {
        throw new Error("not provided");
      },
      getOptional: (): null => null,
    };

    render(
      <ServicesProvider locator={locator}>
        <OptionalGreeting />
      </ServicesProvider>,
    );

    expect(screen.getByTestId("greeting")).toHaveTextContent("none");
  });
});
