import { CircleAlertIcon, HelpCircleIcon, TriangleAlertIcon } from "lucide-react";
import {
  type ComponentPropsWithoutRef,
  type ReactNode,
  type Ref,
  type RefObject,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { observeResize } from "~/lib/observeResize";
import { cn } from "~/lib/utils";
import { computeNotchedGeometry, type NotchedGeometry } from "./notched-surface.geometry";

export type NotchedTone = "default" | "destructive" | "warning" | "info";

export function NotchedWarningTriangleIcon({ className }: { readonly className?: string }) {
  return (
    <svg
      viewBox="0 0 20 18"
      fill="currentColor"
      aria-hidden="true"
      className={cn("size-4.5 shrink-0", className)}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495ZM10 6a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 6Zm0 8a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
      />
    </svg>
  );
}

const TONE_ICON_CLASS: Record<NotchedTone, string> = {
  default: "text-muted-foreground",
  destructive: "text-(--notched-destructive-icon)",
  warning: "text-warning",
  info: "text-info",
};

function defaultToneIcon(tone: NotchedTone): ReactNode {
  switch (tone) {
    case "destructive":
      return <NotchedWarningTriangleIcon className="size-4.5" />;
    case "warning":
      return <TriangleAlertIcon aria-hidden="true" className="size-4.5 shrink-0" />;
    case "info":
      return <HelpCircleIcon aria-hidden="true" className="size-4.5 shrink-0" />;
    case "default":
      return <CircleAlertIcon aria-hidden="true" className="size-4.5 shrink-0" />;
  }
}

interface MeasuredNotch {
  readonly geometry: NotchedGeometry;
  readonly isRtl: boolean;
  readonly detectedDestructive: boolean;
}

function sameMeasuredNotch(a: MeasuredNotch | null, b: MeasuredNotch | null): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  return (
    a.isRtl === b.isRtl &&
    a.detectedDestructive === b.detectedDestructive &&
    a.geometry.width === b.geometry.width &&
    a.geometry.height === b.geometry.height &&
    a.geometry.footerInset === b.geometry.footerInset &&
    a.geometry.mainPath === b.geometry.mainPath &&
    a.geometry.iconPath === b.geometry.iconPath
  );
}

export interface NotchedBackdropProps {
  readonly containerRef?: RefObject<HTMLElement | null> | undefined;
  readonly tone?: NotchedTone | undefined;
  readonly icon?: ReactNode | undefined;
  readonly autoDetectDestructive?: boolean | undefined;
  readonly onIconClick?: (() => void) | undefined;
  readonly iconLabel?: string | undefined;
  readonly elevation?: "dialog" | "card" | undefined;
}

export function NotchedBackdrop({
  containerRef,
  tone,
  icon,
  autoDetectDestructive = false,
  onIconClick,
  iconLabel,
  elevation = "card",
}: NotchedBackdropProps) {
  const reactId = useId();
  const backdropRef = useRef<HTMLDivElement>(null);
  const shellFillId = `notched-shell-${reactId}`;
  const strokeId = `notched-stroke-${reactId}`;
  const [measured, setMeasured] = useState<MeasuredNotch | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures container and footer layout via ResizeObserver to keep the notched SVG shell aligned
  useLayoutEffect(() => {
    // Parent ref callbacks attach after child layout effects, so fall back to parentElement.
    const root = containerRef?.current ?? backdropRef.current?.parentElement ?? null;
    if (!root) return;

    let stopResize: (() => void) | null = null;
    let observedFooter: HTMLElement | null | undefined;
    let active = true;

    const measure = () => {
      if (!active) return;
      const footer = root.querySelector<HTMLElement>("[data-notched-footer]");
      if (observedFooter !== footer) {
        observedFooter = footer;
        stopResize?.();
        stopResize = observeResize(footer ? [root, footer] : [root], measure);
      }

      const width = root.offsetWidth;
      const height = root.offsetHeight;
      // Preserve the last measured shell while hidden (display: none) to avoid a 1-frame flash on re-open.
      if (width === 0 && height === 0) return;

      const geometry = computeNotchedGeometry({
        width,
        height,
        footerHeight: footer ? Math.round(footer.offsetHeight) : 0,
      });

      if (!geometry) {
        root.style.removeProperty("--notched-footer-inset");
        setMeasured((current) => (current === null ? current : null));
        return;
      }

      root.style.setProperty("--notched-footer-inset", `${geometry.footerInset}px`);
      const isRtl = root.ownerDocument.defaultView?.getComputedStyle(root).direction === "rtl";
      const detectedDestructive =
        autoDetectDestructive &&
        tone === undefined &&
        root.querySelector(
          '[data-notched-footer] [data-variant="destructive"], [data-notched-footer] [data-variant="destructive-outline"]',
        ) !== null;

      const next: MeasuredNotch = { geometry, isRtl, detectedDestructive };
      setMeasured((current) => (sameMeasuredNotch(current, next) ? current : next));
    };

    measure();
    return () => {
      active = false;
      stopResize?.();
      root.style.removeProperty("--notched-footer-inset");
    };
  }, [autoDetectDestructive, containerRef, tone]);

  const resolvedTone: NotchedTone =
    tone ?? (measured?.detectedDestructive ? "destructive" : "default");
  const resolvedIcon = icon ?? defaultToneIcon(resolvedTone);
  const geometry = measured?.geometry ?? null;

  return (
    <div
      ref={backdropRef}
      data-slot="notched-backdrop"
      data-tone={resolvedTone}
      className="pointer-events-none absolute inset-0"
      style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
    >
      {geometry ? (
        <>
          <svg
            aria-hidden="true"
            data-slot="notched-svg"
            data-elevation={elevation}
            width={geometry.width}
            height={geometry.height}
            viewBox={`0 0 ${geometry.width} ${geometry.height}`}
            className="notched-surface-svg pointer-events-none absolute inset-0 z-0 overflow-visible"
            style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
          >
            <defs>
              <linearGradient id={shellFillId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--notched-shell-top)" />
                <stop offset="100%" stopColor="var(--notched-shell-bottom)" />
              </linearGradient>
              <linearGradient id={strokeId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--notched-stroke-top)" />
                <stop offset="100%" stopColor="var(--notched-stroke-bottom)" />
              </linearGradient>
            </defs>
            <g
              transform={
                measured?.isRtl ? `translate(${geometry.width}, 0) scale(-1, 1)` : undefined
              }
            >
              <path
                data-notched-part="main"
                d={geometry.mainPath}
                fill={`url(#${shellFillId})`}
                stroke={`url(#${strokeId})`}
                strokeWidth={1}
              />
              <rect
                data-notched-part="well"
                x={geometry.wellRect.x}
                y={geometry.wellRect.y}
                width={geometry.wellRect.width}
                height={geometry.wellRect.height}
                rx={geometry.wellRect.rx}
                fill="var(--notched-well)"
                stroke="var(--notched-well-border)"
                strokeWidth={1}
              />
              <path
                data-notched-part="icon"
                d={geometry.iconPath}
                fill={`url(#${shellFillId})`}
                stroke={`url(#${strokeId})`}
                strokeWidth={1}
              />
            </g>
          </svg>
          <div
            data-notched-icon-slot=""
            className={cn("absolute start-0 z-20", TONE_ICON_CLASS[resolvedTone])}
            style={{
              position: "absolute",
              insetInlineStart: 0,
              top: geometry.iconBox.top,
              width: geometry.iconBox.width,
              height: geometry.iconBox.height,
            }}
          >
            {onIconClick ? (
              <button
                type="button"
                aria-label={iconLabel}
                onClick={onIconClick}
                className="pointer-events-auto flex size-full cursor-pointer items-center rounded-bl-2xl ps-4 outline-none transition-colors hover:bg-foreground/[0.05] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                {resolvedIcon}
              </button>
            ) : (
              <div
                aria-hidden="true"
                className="pointer-events-none flex size-full items-center ps-4"
              >
                {resolvedIcon}
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === "function") {
    ref(value);
  } else if (ref && "current" in ref) {
    (ref as { current: T | null }).current = value;
  }
}

type NotchedSurfaceElement = "div" | "section" | "form";

type NotchedSurfaceOwnProps<T extends NotchedSurfaceElement> = {
  readonly as?: T | undefined;
  readonly tone?: NotchedTone | undefined;
  readonly icon?: ReactNode | undefined;
  readonly autoDetectDestructive?: boolean | undefined;
  readonly onIconClick?: (() => void) | undefined;
  readonly iconLabel?: string | undefined;
  readonly elevation?: "dialog" | "card" | undefined;
  readonly footer: ReactNode;
  readonly children: ReactNode;
  readonly ref?: Ref<HTMLElementTagNameMap[T]> | undefined;
};

export type NotchedSurfaceProps<T extends NotchedSurfaceElement = "div"> =
  NotchedSurfaceOwnProps<T> & Omit<ComponentPropsWithoutRef<T>, keyof NotchedSurfaceOwnProps<T>>;

export function NotchedSurface<T extends NotchedSurfaceElement = "div">({
  as,
  tone,
  icon,
  autoDetectDestructive,
  onIconClick,
  iconLabel,
  elevation = "card",
  footer,
  className,
  children,
  ref,
  ...rest
}: NotchedSurfaceProps<T>) {
  const localRef = useRef<HTMLElement | null>(null);
  const Tag = (as ?? "div") as "div";

  return (
    <Tag
      ref={(node: HTMLDivElement | null) => {
        localRef.current = node;
        assignRef(ref as Ref<HTMLElement> | undefined, node);
      }}
      data-slot="notched-surface"
      className={cn("relative flex min-w-0 flex-col", className)}
      {...(rest as ComponentPropsWithoutRef<"div">)}
    >
      <NotchedBackdrop
        containerRef={localRef}
        tone={tone}
        icon={icon}
        autoDetectDestructive={autoDetectDestructive}
        onIconClick={onIconClick}
        iconLabel={iconLabel}
        elevation={elevation}
      />
      <div className="relative z-10 min-h-0 flex-1 pt-1.5">{children}</div>
      <div
        data-notched-footer=""
        className="relative z-10 mt-[11px] flex min-h-[52px] shrink-0 flex-wrap items-center justify-end gap-2 py-2 ps-[var(--notched-footer-inset,5.75rem)] pe-2.5"
      >
        {footer}
      </div>
    </Tag>
  );
}
