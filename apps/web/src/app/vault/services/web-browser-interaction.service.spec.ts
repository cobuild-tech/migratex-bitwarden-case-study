import { ExtensionPageUrls } from "@bitwarden/common/vault/enums";
import { VaultMessages } from "@bitwarden/common/vault/enums/vault-messages.enum";
import { TestInjector } from "@bitwarden/web-vault/testing/test-injector";

import { WebBrowserInteractionService } from "./web-browser-interaction.service";

describe("WebBrowserInteractionService", () => {
  let testInjector: TestInjector;

  afterEach(() => {
    testInjector?.destroy();
  });
  let service: WebBrowserInteractionService;
  const postMessage = jest.fn();
  window.postMessage = postMessage;

  const dispatchEvent = (command: string) => {
    window.dispatchEvent(new MessageEvent("message", { data: { command } }));
  };

  beforeEach(() => {
    jest.useFakeTimers();
    testInjector = new TestInjector([WebBrowserInteractionService]);

    postMessage.mockClear();

    service = testInjector.get(WebBrowserInteractionService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe("extensionInstalled$", () => {
    it("posts a message to check for the extension", () => {
      service.extensionInstalled$.subscribe();

      expect(postMessage).toHaveBeenCalledWith({
        command: VaultMessages.checkBwInstalled,
      });
    });

    it("returns false after the timeout", async () => {
      service.extensionInstalled$.subscribe((installed) => {
        expect(installed).toBe(false);
      });

      await jest.advanceTimersByTimeAsync(150);
    });

    it("returns true when the extension is installed", (done) => {
      service.extensionInstalled$.subscribe((installed) => {
        expect(installed).toBe(true);
        done();
      });

      dispatchEvent(VaultMessages.HasBwInstalled);
    });

    it("continues to listen for extension state changes after the first response", async () => {
      const results: boolean[] = [];

      service.extensionInstalled$.subscribe((installed) => {
        results.push(installed);
      });

      // initial timeout, should emit false
      await jest.advanceTimersByTimeAsync(26);
      expect(results[0]).toBe(false);

      await jest.advanceTimersByTimeAsync(2500);
      // then emit `HasBwInstalled`
      dispatchEvent(VaultMessages.HasBwInstalled);
      await jest.advanceTimersByTimeAsync(26);
      expect(results[1]).toBe(true);
    });
  });

  describe("openExtension", () => {
    it("posts a message to open the extension", async () => {
      service.openExtension().catch(() => {});

      expect(postMessage).toHaveBeenCalledWith({
        command: VaultMessages.OpenBrowserExtensionToUrl,
      });

      await jest.advanceTimersByTimeAsync(1500);
    });

    it("posts a message with the passed page", async () => {
      service.openExtension(ExtensionPageUrls.Index).catch(() => {});

      expect(postMessage).toHaveBeenCalledWith({
        command: VaultMessages.OpenBrowserExtensionToUrl,
        url: ExtensionPageUrls.Index,
      });

      await jest.advanceTimersByTimeAsync(1500);
    });

    it("resolves when the extension opens", async () => {
      const openExtensionPromise = service.openExtension().catch(() => {
        fail();
      });

      dispatchEvent(VaultMessages.PopupOpened);

      await openExtensionPromise;
    });

    it("rejects if the extension does not open within the timeout", async () => {
      service.openExtension().catch((error) => {
        expect(error).toBe("Failed to open the extension");
      });

      await jest.advanceTimersByTimeAsync(1500);
    });
  });
});
