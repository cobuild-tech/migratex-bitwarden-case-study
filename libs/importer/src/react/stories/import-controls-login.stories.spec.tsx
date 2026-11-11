/* eslint-disable @typescript-eslint/no-explicit-any -- loose stubs, as in the Angular stories */
import { render } from "@testing-library/react";
import { ReactNode } from "react";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ServicesProvider } from "@bitwarden/react-core";

import { KeeperInlineScreen } from "../../components/import-controls/direct/keeper/keeper-inline-auth-ui";
import { LastPassInlineScreen } from "../../components/import-controls/direct/lastpass/lastpass-inline-auth-ui";
import { KeeperLogin, LastPassLogin } from "../direct/direct-import-view";

import * as keeperStories from "./import-controls-keeper-login.stories";
import * as lastPassStories from "./import-controls-lastpass-login.stories";
import { storyI18n, storyLocator } from "./story-kit";

/** Ports of `import-controls-{keeper,lastpass}-login.stories.spec.ts`: every stage has a story,
 *  and each story's i18n table covers every key the React card resolves. */

const KEEPER_STAGE_KINDS: Record<KeeperInlineScreen["kind"], true> = {
  idle: true,
  selectApproval: true,
  approvalCode: true,
  selectTwoFactor: true,
  twoFactorCode: true,
  selectDuo: true,
  duoPush: true,
  selectDna: true,
  dnaPush: true,
  ssoToken: true,
  password: true,
};

const LASTPASS_STAGE_KINDS: Record<LastPassInlineScreen["kind"], true> = {
  idle: true,
  password: true,
  code: true,
  sso: true,
};

type StoryModule = Record<string, any>;
const namesOf = (module: StoryModule) =>
  Object.keys(module).filter((name) => /^[A-Z]/.test(name) && module[name]?.args?.stage);

function renderStage(
  module: StoryModule,
  name: string,
  Component: (props: { ui: any; stage: any; busy: boolean }) => ReactNode,
): { text: string; missed: string[] } {
  const missed: string[] = [];
  const i18n = storyI18n(module.messages, (key) => missed.push(key));
  const { container } = render(
    <ServicesProvider locator={storyLocator(new Map([[I18nService, i18n]]), null)}>
      <Component ui={module.uiStub} stage={module[name].args.stage} busy={false} />
    </ServicesProvider>,
  );
  return { text: container.textContent!.trim(), missed };
}

describe("import-controls-keeper-login.stories (React) i18n coverage", () => {
  const storyNames = namesOf(keeperStories);

  it("has a story for every stage the card can show", () => {
    const shown = new Set(
      storyNames.map((name) => (keeperStories as StoryModule)[name].args.stage.kind),
    );
    const missing = Object.keys(KEEPER_STAGE_KINDS).filter((k) => k !== "idle" && !shown.has(k));
    expect(missing).toEqual([]);
  });

  it("has a story for every approval screen variant", () => {
    const variants = new Set(
      storyNames
        .map((name) => (keeperStories as StoryModule)[name].args.stage)
        .filter((stage) => stage.kind === "approvalCode")
        .map((stage) => stage.variant),
    );
    expect([...variants].sort()).toEqual(["admin", "email", "push"]);
  });

  it.each(storyNames)("%s renders without a missing i18n key", (name) => {
    const { text, missed } = renderStage(keeperStories, name, KeeperLogin);
    expect(text).not.toBe("");
    expect(missed).toEqual([]);
  });
});

describe("import-controls-lastpass-login.stories (React) i18n coverage", () => {
  const storyNames = namesOf(lastPassStories);

  it("has a story for every stage the card can show", () => {
    const shown = new Set(
      storyNames.map((name) => (lastPassStories as StoryModule)[name].args.stage.kind),
    );
    const missing = Object.keys(LASTPASS_STAGE_KINDS).filter((k) => k !== "idle" && !shown.has(k));
    expect(missing).toEqual([]);
  });

  it("has a story for each rejected-value state", () => {
    const stages = storyNames.map((name) => (lastPassStories as StoryModule)[name].args.stage);
    expect(stages.some((s) => s.kind === "password" && s.previousPasswordRejected)).toBe(true);
    expect(stages.some((s) => s.kind === "code" && s.previousCodeRejected)).toBe(true);
  });

  it.each(storyNames)("%s renders without a missing i18n key", (name) => {
    const { text, missed } = renderStage(lastPassStories, name, LastPassLogin);
    expect(text).not.toBe("");
    expect(missed).toEqual([]);
  });
});
