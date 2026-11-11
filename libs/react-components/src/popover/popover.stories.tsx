import type { Meta, StoryObj } from "@storybook/react-vite";
import { createElement, useState } from "react";
import { getByRole, userEvent } from "storybook/test";

import { Button } from "../button/button";
import { Icon } from "../icon/icon";
import { Link } from "../link/link";

import { PopoverPositionIdentifier } from "./default-positions";
import { Popover, PopoverAnchor, PopoverFooter, PopoverHeader, PopoverTrigger } from "./popover";

type Args = { position?: PopoverPositionIdentifier };

export default {
  title: "Component Library/Popover",
  args: {
    position: "right-start",
  },
} as Meta<Args>;

type Story = StoryObj<Args>;

const clickTrigger: Story["play"] = async (context) => {
  const button = getByRole(context.canvasElement, "button");
  await userEvent.click(button);
};

const DASHBOARD_TITLE = "We've just released a new dashboard";
const DASHBOARD_TEXT =
  "A new and improved dashboard is now live! Enjoy a smoother, more intuitive experience.";

const defaultPopover = <Popover title={DASHBOARD_TITLE}>{DASHBOARD_TEXT}</Popover>;

const mediaHeader = (
  <PopoverHeader
    media={
      <div
        slot="media"
        className="tw-h-[200px] tw-bg-bg-gray tw-flex tw-items-center tw-justify-center"
      >
        <h1>Media Slot</h1>
      </div>
    }
  />
);

const readMoreFooter = (
  <PopoverFooter>
    <div className="tw-flex tw-gap-2">
      <Button type="button" endIcon="bwi-arrow-right" buttonType="secondary">
        Read more
      </Button>
      <Button type="button" endIcon="bwi-arrow-right" buttonType="primary">
        Confirm
      </Button>
    </div>
  </PopoverFooter>
);

/** The help-icon trigger every story uses. */
function HelpTrigger({
  popover,
  position,
  open,
  onOpenChange,
}: {
  popover: React.ReactElement;
  position?: PopoverPositionIdentifier;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  return (
    <PopoverTrigger
      popover={popover}
      position={position}
      host={null}
      open={open}
      onOpenChange={onOpenChange}
    >
      <Link
        as="button"
        type="button"
        aria-label="Open popover"
        title="Open popover"
        startIcon="bwi-question-circle"
      />
    </PopoverTrigger>
  );
}

const triggerStory = (popover: React.ReactElement, height = "tw-h-[400px]"): Story => ({
  render: () => (
    <>
      <div className={`tw-mt-44 ${height}`}>
        <HelpTrigger popover={popover} />
      </div>
      <bit-popover />
    </>
  ),
  play: clickTrigger,
});

export const Default: Story = triggerStory(defaultPopover);

export const WithFooter: Story = triggerStory(
  <Popover title={DASHBOARD_TITLE} footer={readMoreFooter}>
    {DASHBOARD_TEXT}
  </Popover>,
);

export const WithMedia: Story = triggerStory(
  <Popover title={DASHBOARD_TITLE} header={mediaHeader}>
    {DASHBOARD_TEXT}
  </Popover>,
);

export const WithMediaAndFooter: Story = triggerStory(
  <Popover title={DASHBOARD_TITLE} header={mediaHeader} footer={readMoreFooter}>
    {DASHBOARD_TEXT}
  </Popover>,
  "tw-h-[500px]",
);

function StepperDemo() {
  const [step, setStep] = useState(1);
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="tw-mt-44 tw-h-[500px]">
        <HelpTrigger
          open={open}
          onOpenChange={setOpen}
          popover={
            <Popover
              title={DASHBOARD_TITLE}
              // The header's div has no `slot="media"`, so Angular projects nothing into it.
              header={<PopoverHeader />}
              footer={
                <PopoverFooter>
                  <div className="tw-flex tw-items-center tw-justify-between tw-w-full">
                    <span className="tw-text-sm">{`${step} of 5`}</span>
                    <div className="tw-flex tw-items-center tw-gap-2">
                      <Button
                        type="button"
                        buttonType="secondary"
                        disabled={step === 1}
                        onClick={() => setStep((s) => s - 1)}
                      >
                        Back
                      </Button>
                      <Button
                        type="button"
                        buttonType="primary"
                        onClick={() => (step < 5 ? setStep((s) => s + 1) : setOpen(false))}
                      >
                        {step === 5 ? "Finish" : "Next"}
                      </Button>
                    </div>
                  </div>
                </PopoverFooter>
              }
            >
              <p className="tw-mb-2 tw-mt-0">{DASHBOARD_TEXT}</p>
              <ul className="tw-list-none tw-ps-0 tw-mb-2 tw-mt-0">
                <li className="tw-flex tw-items-center tw-gap-2 tw-mb-1">
                  <Icon name="bwi-check" className="tw-text-success-600" />
                  Upper &amp; lower case letters
                </li>
                <li className="tw-flex tw-items-center tw-gap-2 tw-mb-1">
                  <Icon name="bwi-close" className="tw-text-danger-600" />A symbol (#$&amp;)
                </li>
                <li className="tw-flex tw-items-center tw-gap-2">
                  <Icon name="bwi-close" className="tw-text-danger-600" />A longer password
                </li>
              </ul>
              <Link href="#">
                Learn more <Icon name="bwi-arrow-right" />
              </Link>
            </Popover>
          }
        />
      </div>
      <bit-popover />
    </>
  );
}

export const Stepper: Story = {
  render: () => <StepperDemo />,
  play: clickTrigger,
};

const positionStory = (
  position: PopoverPositionIdentifier,
  justify?: "tw-justify-end" | "tw-justify-center",
): Story => ({
  args: { position },
  render: (args) => (
    <>
      <div className="tw-h-[500px] tw-mt-44">
        {justify ? (
          <div className={`tw-flex ${justify}`}>
            <HelpTrigger popover={defaultPopover} position={args.position} />
          </div>
        ) : (
          <HelpTrigger popover={defaultPopover} position={args.position} />
        )}
      </div>
      <bit-popover />
    </>
  ),
  play: clickTrigger,
});

export const RightStart = positionStory("right-start");
export const RightCenter = positionStory("right-center");
export const RightEnd = positionStory("right-end");
export const LeftStart = positionStory("left-start", "tw-justify-end");
export const LeftCenter = positionStory("left-center", "tw-justify-end");
export const LeftEnd = positionStory("left-end", "tw-justify-end");
export const BelowStart = positionStory("below-start", "tw-justify-center");
export const BelowCenter = positionStory("below-center", "tw-justify-center");
export const BelowEnd = positionStory("below-end", "tw-justify-center");
export const AboveStart = positionStory("above-start", "tw-justify-center");
export const AboveCenter = positionStory("above-center", "tw-justify-center");
export const AboveEnd = positionStory("above-end", "tw-justify-center");

const cardClass =
  "tw-border tw-border-solid tw-border-secondary-300 tw-rounded-lg tw-bg-background tw-text-center";

function TourCard({
  open,
  icon,
  title,
  text,
  popover,
}: {
  open: boolean;
  icon: "bwi-plus-circle" | "bwi-search" | "bwi-cog";
  title: string;
  text: string;
  popover: React.ReactElement;
}) {
  return (
    <PopoverAnchor
      popover={popover}
      open={open}
      onOpenChange={() => {}}
      spotlight
      position="below-center"
      host={null}
    >
      <div className={`tw-p-6 ${cardClass}`}>
        <Icon name={icon} className="tw-text-4xl tw-text-primary-600 tw-mb-3" />
        <h3 className="tw-text-base tw-font-semibold tw-mb-2">{title}</h3>
        <p className="tw-text-sm tw-text-muted tw-mb-0">{text}</p>
      </div>
    </PopoverAnchor>
  );
}

function TourStep({
  title,
  body,
  detail,
  next,
  onNext,
  onSkip,
}: {
  title: string;
  body: React.ReactNode;
  detail: string;
  next: string;
  onNext: () => void;
  onSkip: () => void;
}) {
  return (
    <Popover title={title} onClosed={onSkip}>
      <div>{body}</div>
      <p className="tw-mt-2 tw-mb-0">{detail}</p>
      <div className="tw-flex tw-gap-2 tw-mt-4">
        <Button type="button" buttonType="primary" onClick={onNext}>
          {next}
        </Button>
        <Button type="button" buttonType="secondary" onClick={onSkip}>
          Skip Tour
        </Button>
      </div>
    </Popover>
  );
}

function SpotlightTourDemo() {
  const [tourStep, setTourStep] = useState<0 | 1 | 2 | 3>(0);
  const next = () => setTourStep((prev) => (prev < 3 ? ((prev + 1) as 1 | 2 | 3) : 0));
  const skip = () => setTourStep(0);
  return (
    <>
      <div className="tw-h-[600px] tw-mt-32">
        <div className="tw-mb-6">
          <Button type="button" buttonType="primary" onClick={() => setTourStep(1)}>
            Start Tour
          </Button>
        </div>
        <div className="tw-grid tw-grid-cols-3 tw-gap-4">
          <TourCard
            open={tourStep === 1}
            icon="bwi-plus-circle"
            title="Create"
            text="Add new items"
            popover={
              <TourStep
                title="Step 1: Create Items"
                body={
                  <>
                    Click the <strong>Create</strong> button to add new items to your vault.
                  </>
                }
                detail="This is the primary action for adding passwords, notes, and other secure items."
                next="Next"
                onNext={next}
                onSkip={skip}
              />
            }
          />
          <TourCard
            open={tourStep === 2}
            icon="bwi-search"
            title="Search"
            text="Find anything"
            popover={
              <TourStep
                title="Step 2: Search"
                body={
                  <>
                    Use the <strong>Search</strong> feature to quickly find any item in your vault.
                  </>
                }
                detail="Search works across all your items, folders, and collections."
                next="Next"
                onNext={next}
                onSkip={skip}
              />
            }
          />
          <TourCard
            open={tourStep === 3}
            icon="bwi-cog"
            title="Settings"
            text="Configure options"
            popover={
              <TourStep
                title="Step 3: Settings"
                body={
                  <>
                    Access <strong>Settings</strong> to customize your experience and manage your
                    account.
                  </>
                }
                detail="You can update preferences, security options, and more."
                next="Finish Tour"
                onNext={next}
                onSkip={skip}
              />
            }
          />
        </div>
      </div>
      <bit-popover />
      <bit-popover />
      <bit-popover />
    </>
  );
}

export const SpotlightTour: Story = {
  render: () => <SpotlightTourDemo />,
};

function MultipleSpotlightsDemo() {
  const [open1, setOpen1] = useState(false);
  const [open2, setOpen2] = useState(false);
  const card = (
    open: boolean,
    setOpen: (open: boolean) => void,
    icon: React.ComponentProps<typeof Icon>["name"] | "bwi-heart",
    title: string,
    text: string,
    popover: React.ReactElement,
  ) => (
    <PopoverAnchor
      popover={popover}
      open={open}
      onOpenChange={setOpen}
      spotlight
      position="below-center"
      host={null}
    >
      <div className={`tw-p-8 ${cardClass}`}>
        <Icon
          name={icon as React.ComponentProps<typeof Icon>["name"]}
          className="tw-text-4xl tw-text-primary-600 tw-mb-3"
        />
        <h3 className="tw-text-base tw-font-semibold tw-mb-2">{title}</h3>
        <p className="tw-text-sm tw-text-muted tw-mb-0">{text}</p>
      </div>
    </PopoverAnchor>
  );
  return (
    <>
      <div className="tw-h-[600px] tw-mt-32">
        <div className="tw-mb-6 tw-flex tw-gap-2">
          <Button
            type="button"
            buttonType="primary"
            onClick={() => {
              setOpen1(true);
              setOpen2(true);
            }}
          >
            Open Both
          </Button>
          <Button
            type="button"
            buttonType="secondary"
            onClick={() => {
              setOpen1(false);
              setOpen2(false);
            }}
          >
            Close Both
          </Button>
        </div>
        <div className="tw-grid tw-grid-cols-2 tw-gap-8">
          {card(
            open1,
            setOpen1,
            "bwi-heart",
            "Feature 1",
            "First feature card",
            <Popover title="Feature 1">
              <div>This is the first popover with spotlight.</div>
              <p className="tw-mt-2 tw-mb-0">
                All spotlight popovers are automatically grouped, so only one can be open at a time.
              </p>
              <div className="tw-flex tw-gap-2 tw-mt-4">
                <Button type="button" buttonType="secondary" onClick={() => setOpen1(false)}>
                  Close
                </Button>
              </div>
            </Popover>,
          )}
          {card(
            open2,
            setOpen2,
            "bwi-star",
            "Feature 2",
            "Second feature card",
            <Popover title="Feature 2">
              <div>This is the second popover with spotlight.</div>
              <p className="tw-mt-2 tw-mb-0">
                When you opened both, Feature 1 automatically closed because spotlight popovers are
                grouped.
              </p>
              <div className="tw-flex tw-gap-2 tw-mt-4">
                <Button type="button" buttonType="secondary" onClick={() => setOpen2(false)}>
                  Close
                </Button>
              </div>
            </Popover>,
          )}
        </div>
      </div>
      <bit-popover />
      <bit-popover />
    </>
  );
}

export const MultipleSpotlights: Story = {
  render: () => <MultipleSpotlightsDemo />,
};

function LayoutShiftDemo() {
  const [bannerVisible, setBannerVisible] = useState(false);
  return (
    <>
      <div className="tw-h-[600px] tw-mt-32">
        {bannerVisible && (
          <div className="tw-mb-6 tw-p-8 tw-rounded-lg tw-bg-background-alt2 tw-text-center">
            Banner above the anchor
          </div>
        )}
        <PopoverAnchor
          open
          onOpenChange={() => {}}
          spotlight
          position="below-center"
          host={null}
          popover={
            <Popover title="Layout shift">
              <div>The spotlight and popover follow the anchor when it moves without resizing.</div>
              <div className="tw-flex tw-gap-2 tw-mt-4">
                <Button
                  type="button"
                  buttonType="primary"
                  onClick={() => setBannerVisible((v) => !v)}
                >
                  Toggle banner
                </Button>
              </div>
            </Popover>
          }
        >
          <div className={`tw-p-8 ${cardClass}`}>
            <h3 className="tw-text-base tw-font-semibold tw-mb-2">Anchor</h3>
            <p className="tw-text-sm tw-text-muted tw-mb-0">Moves when the banner toggles</p>
          </div>
        </PopoverAnchor>
      </div>
      <bit-popover />
    </>
  );
}

export const SpotlightFollowsLayoutShift: Story = {
  render: () => <LayoutShiftDemo />,
};

/** The demo component's host element, as Angular renders `<demo-open-from-code>`. */
const DemoHost = ({ children }: { children: React.ReactNode }) =>
  createElement("demo-open-from-code", null, children);

function OpenFromCodeDemo() {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  return (
    <DemoHost>
      <div className="tw-h-[400px] tw-mt-32 tw-flex tw-gap-2">
        <Button
          type="button"
          buttonType="primary"
          onClick={() => {
            setOpen(false);
            queueMicrotask(() => setOpen(true));
          }}
        >
          Open
        </Button>
        <PopoverAnchor
          open={open && target != null}
          onOpenChange={setOpen}
          position="below-center"
          spotlight
          host={null}
          popover={
            <Popover title="Opened from code">
              <div>
                Opened with <code>PopoverService.open</code>.
              </div>
              <div className="tw-mt-4">
                <Button type="button" buttonType="secondary" onClick={() => setOpen(false)}>
                  Close
                </Button>
              </div>
            </Popover>
          }
        >
          <div
            ref={setTarget}
            className="tw-w-fit tw-p-6 tw-border tw-border-solid tw-border-secondary-300 tw-rounded-lg tw-bg-background"
          >
            Anchor
          </div>
        </PopoverAnchor>
      </div>
      <bit-popover />
    </DemoHost>
  );
}

export const OpenFromCode: Story = {
  render: () => <OpenFromCodeDemo />,
};
