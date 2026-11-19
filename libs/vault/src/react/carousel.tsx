import {
  KeyboardEvent,
  ReactNode,
  Ref,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { CarouselIcon } from "@bitwarden/assets/svg";
import { cx, IconButton, Svg } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

/** `<vault-carousel-slide>` inputs plus its projected content. */
export type VaultCarouselSlide = {
  /** `aria-label` of the slide's toggle button. */
  label: string;
  disablePadding?: boolean;
  /** Puts the tab panel in the tab order; set when the slide has nothing focusable. */
  noFocusableChildren?: boolean;
  content: ReactNode;
};

/** `nextSlide()` / `prevSlide()`, what Angular templates reach through `#carousel`. */
export type VaultCarouselHandle = {
  nextSlide: () => void;
  prevSlide: () => void;
};

export type VaultCarouselProps = {
  /** Accessible label; don't include the word "carousel". */
  label: string;
  hideArrows?: boolean;
  slides: VaultCarouselSlide[];
  /** `(slideChange)`: the index of the newly selected slide. */
  onSlideChange?: (index: number) => void;
  /** The `[carouselActions]` content slot, rendered below the dots. */
  actions?: ReactNode;
  ref?: Ref<VaultCarouselHandle>;
};

/** `<vault-carousel-slide>`'s template: the tab panel around the content. */
function SlidePanel({ slide }: { slide: VaultCarouselSlide }) {
  return (
    <div
      role="tabpanel"
      className={cx(!slide.disablePadding && "tw-px-4 tw-py-5")}
      tabIndex={slide.noFocusableChildren ? 0 : undefined}
    >
      {slide.content}
    </div>
  );
}

/** React port of `<vault-carousel>` (libs/vault/src/components/carousel). */
export function VaultCarousel({
  label,
  hideArrows = false,
  slides,
  onSlideChange,
  actions,
  ref,
}: VaultCarouselProps) {
  const { t } = useI18n();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [minHeight, setMinHeight] = useState<string | null>(null);
  const container = useRef<HTMLElement>(null);
  const buttonWrapper = useRef<HTMLDivElement>(null);
  const tempContainer = useRef<HTMLDivElement>(null);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  // FocusKeyManager's active item: set to the first button at init, moved only by the keyboard.
  const keyIndex = useRef(0);

  const selectSlide = (index: number) => {
    setSelectedIndex(index);
    onSlideChange?.(index);
  };
  const latest = useRef({ selectedIndex, count: slides.length, selectSlide });
  useLayoutEffect(() => {
    latest.current = { selectedIndex, count: slides.length, selectSlide };
  });

  useImperativeHandle(
    ref,
    () => ({
      nextSlide: () => {
        const { selectedIndex: i, count, selectSlide: select } = latest.current;
        if (i < count - 1) {
          select(i + 1);
        }
      },
      prevSlide: () => {
        const { selectedIndex: i, selectSlide: select } = latest.current;
        if (i > 0) {
          select(i - 1);
        }
      },
    }),
    [],
  );

  // setMinHeightOfCarousel: render each slide other than the first (selected at init) in the
  // invisible container, one per frame, and keep the tallest so the controls don't jump.
  const [pending, setPending] = useState<number[]>(() => slides.map((_, i) => i).slice(1));
  const measure = useRef<{ tallest: number; buttons: number } | null>(null);
  const [started, setStarted] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setStarted(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  useLayoutEffect(() => {
    if (!started || measure.current) {
      return;
    }
    // Measured a frame after mount (Angular: after onStable), once the dialog has laid out.
    // The first slide is rendered: container height minus the dots is its height.
    const buttonsPx = buttonWrapper.current?.offsetHeight ?? 0;
    const width = container.current?.offsetWidth ?? 0;
    const height = container.current?.offsetHeight ?? 0;
    if (tempContainer.current) {
      tempContainer.current.style.width = `${width}px`;
    }
    measure.current = { tallest: height - buttonsPx, buttons: buttonsPx };
  }, [started]);
  useEffect(() => {
    if (!started || minHeight !== null || !measure.current) {
      return;
    }
    const frame = requestAnimationFrame(() => {
      const m = measure.current!;
      if (pending.length > 0) {
        m.tallest = Math.max(m.tallest, tempContainer.current?.offsetHeight ?? 0);
      }
      if (pending.length > 1) {
        setPending(pending.slice(1));
      } else {
        setMinHeight(`${m.tallest + m.buttons}px`);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [started, pending, minHeight]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const count = slides.length;
    // FocusKeyManager ignores keys with a modifier held and leaves them to the browser.
    if (count === 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    let target: number | undefined;
    if (event.key === "ArrowRight") target = (keyIndex.current + 1) % count;
    if (event.key === "ArrowLeft") target = (keyIndex.current - 1 + count) % count;
    if (event.key === "Home") target = 0;
    if (event.key === "End") target = count - 1;
    if (target != null) {
      event.preventDefault();
      keyIndex.current = target;
      buttons.current[target]?.focus();
    }
  };

  const tempSlide = minHeight === null ? slides[pending[0]] : undefined;

  return (
    <>
      <section
        aria-roledescription="carousel"
        aria-label={label}
        style={minHeight ? { minHeight } : undefined}
        className="tw-flex tw-flex-col"
        ref={container}
      >
        <div className="tw-m-auto tw-text-main" aria-live="polite" aria-atomic="false">
          {slides[selectedIndex] && <SlidePanel slide={slides[selectedIndex]} />}
        </div>
        <div className="tw-w-full tw-flex tw-justify-between tw-mt-auto tw-px-4 tw-pb-2 tw-pt-4">
          <span className="tw-size-6">
            {!hideArrows && (
              <IconButton
                type="button"
                icon="bwi-angle-left"
                className="tw-size-6 tw-p-0 tw-flex tw-items-center tw-justify-center"
                size="small"
                onClick={() => selectedIndex > 0 && selectSlide(selectedIndex - 1)}
                disabled={selectedIndex <= 0}
                label={t("back")}
              />
            )}
          </span>
          <div
            className="tw-w-full tw-flex tw-gap-2 tw-justify-center tw-mt-auto"
            role="tablist"
            onKeyDown={onKeyDown}
            ref={buttonWrapper}
          >
            {slides.map((slide, i) => {
              const active = i === selectedIndex;
              return (
                <button
                  key={i}
                  ref={(node) => {
                    buttons.current[i] = node;
                  }}
                  type="button"
                  role="tab"
                  className={cx(
                    "tw-size-6 tw-p-0 tw-flex tw-items-center tw-justify-center tw-border-2 tw-border-solid tw-rounded-full tw-transition tw-bg-transparent tw-border-transparent focus-visible:tw-outline-none focus-visible:tw-border-primary-600",
                    active
                      ? "[&_rect]:tw-fill-primary-600 tw-text-primary-600"
                      : "tw-text-muted [&_rect]:hover:tw-fill-text-muted focus-visible:tw-text-info-700",
                  )}
                  aria-selected={active}
                  tabIndex={active ? 0 : -1}
                  aria-label={slide.label}
                  onClick={() => selectSlide(i)}
                >
                  <Svg content={CarouselIcon} />
                </button>
              );
            })}
          </div>
          <span className="tw-size-6">
            {!hideArrows && (
              <IconButton
                type="button"
                icon="bwi-angle-right"
                className="tw-size-6 tw-p-0 tw-flex tw-items-center tw-justify-center"
                size="small"
                onClick={() => selectedIndex < slides.length - 1 && selectSlide(selectedIndex + 1)}
                disabled={selectedIndex >= slides.length - 1}
                label={t("next")}
              />
            )}
          </span>
        </div>
        {actions}
        {minHeight === null && (
          <div className="tw-absolute tw-invisible" ref={tempContainer}>
            {tempSlide && <SlidePanel slide={tempSlide} />}
          </div>
        )}
      </section>
    </>
  );
}
