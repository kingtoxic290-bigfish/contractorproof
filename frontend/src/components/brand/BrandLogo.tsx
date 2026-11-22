import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";

export type LogoVariant = "horizontal" | "symbol" | "text-only";

export interface BrandLogoProps {
  variant?: LogoVariant;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
  showTagline?: boolean;
  ariaLabel?: string;
  /** Render the white logo mark, for use on dark backgrounds (e.g. --ms-deep). */
  white?: boolean;
}

const SIZE_CLASSES: Record<LogoVariant, Record<string, string>> = {
  horizontal: {
    sm: "h-6 w-auto",
    md: "h-8 w-auto",
    lg: "h-10 w-auto",
    xl: "h-12 w-auto",
  },
  symbol: {
    sm: "h-6 w-6",
    md: "h-8 w-8",
    lg: "h-10 w-10",
    xl: "h-12 w-12",
  },
  "text-only": {
    sm: "",
    md: "",
    lg: "",
    xl: "",
  },
};

const CONTAINER_SIZES: Record<string, string> = {
  sm: "h-9 w-9",
  md: "h-10 w-10",
  lg: "h-12 w-12",
  xl: "h-14 w-14",
};

const TEXT_SIZES: Record<string, string> = {
  sm: "text-base",
  md: "text-xl",
  lg: "text-2xl",
  xl: "text-3xl",
};

const TAGLINE_SIZES: Record<string, string> = {
  sm: "text-[0.55rem]",
  md: "text-[0.65rem]",
  lg: "text-xs",
  xl: "text-sm",
};

// Intrinsic aspect ratios of the approved SVG assets (width / height).
const ASPECT_RATIOS: Record<LogoVariant, number> = {
  horizontal: 1062 / 275, // ~3.86
  symbol: 372 / 256, // ~1.45
  "text-only": 1,
};

// Approximate rendered height per size (Tailwind h-* values in px).
const SIZE_HEIGHT: Record<string, number> = {
  sm: 24, // h-6
  md: 32, // h-8
  lg: 40, // h-10
  xl: 48, // h-12
};

// The horizontal lockup must not render narrower than 120 px; below that the
// icon-only mark is used instead.
const HORIZONTAL_MIN_WIDTH = 120;

function logoPath(variant: LogoVariant, white: boolean): string {
  if (variant === "symbol") {
    return white ? "/logo-symbol-white.svg" : "/logo-symbol.svg";
  }
  return white ? "/logo-horizontal-white.svg" : "/logo.svg";
}

function useLogoExists(path: string): boolean {
  const [exists, setExists] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const img = new Image();
    img.onload = () => setExists(true);
    img.onerror = () => setExists(false);
    img.src = path;
  }, [path]);
  return exists;
}

function horizontalTooNarrow(size: string): boolean {
  const height = SIZE_HEIGHT[size] ?? SIZE_HEIGHT.md;
  return height * ASPECT_RATIOS.horizontal < HORIZONTAL_MIN_WIDTH;
}

export function BrandLogo({
  variant = "horizontal",
  size = "md",
  className = "",
  showTagline = false,
  ariaLabel = "MjengoSmart",
  white = false,
}: BrandLogoProps) {
  const { t } = useTranslation();
  const appName = t("common.appName");
  const tagline = t("common.tagline");

  // The horizontal lockup is not legible below 120 px: fall back to the icon.
  const effectiveVariant = variant === "horizontal" && horizontalTooNarrow(size) ? "symbol" : variant;

  const horizontalLogoExists = useLogoExists(logoPath("horizontal", white));
  const symbolLogoExists = useLogoExists(logoPath("symbol", white));
  const aspectRatio = ASPECT_RATIOS[effectiveVariant];

  const imgStyle = { aspectRatio };

  if (effectiveVariant === "horizontal") {
    return (
      <span className={`inline-flex items-center gap-2 ${className}`} aria-label={ariaLabel}>
        {horizontalLogoExists ? (
          <img
            src={logoPath("horizontal", white)}
            alt=""
            className={SIZE_CLASSES.horizontal[size]}
            style={imgStyle}
            aria-hidden="true"
          />
        ) : (
          <div
            className={`inline-flex items-center justify-center ${CONTAINER_SIZES[size]} rounded-lg border border-ms-primary/15 bg-ms-primary/5 text-ms-primary shrink-0`}
            aria-hidden="true"
          >
            <ShieldCheck className={SIZE_CLASSES.symbol[size]} />
          </div>
        )}
        <span className="min-w-0">
          <span className={`font-serif ${TEXT_SIZES[size]} leading-tight text-stone-900 block truncate`}>
            {appName}
          </span>
          {showTagline && (
            <span className={`font-semibold uppercase tracking-[0.12em] ${TAGLINE_SIZES[size]} text-stone-500 block truncate`}>
              {tagline}
            </span>
          )}
        </span>
      </span>
    );
  }

  if (effectiveVariant === "symbol") {
    return (
      <span className={`inline-flex ${className}`} aria-label={ariaLabel}>
        {symbolLogoExists ? (
          <img
            src={logoPath("symbol", white)}
            alt=""
            className={SIZE_CLASSES.symbol[size]}
            style={imgStyle}
            aria-hidden="true"
          />
        ) : (
          <div
            className={`inline-flex items-center justify-center ${CONTAINER_SIZES[size]} rounded-lg border border-ms-primary/15 bg-ms-primary/5 text-ms-primary shrink-0`}
            aria-hidden="true"
          >
            <ShieldCheck className={SIZE_CLASSES.symbol[size]} />
          </div>
        )}
      </span>
    );
  }

  return (
    <span className={`inline-flex ${className}`} aria-label={ariaLabel}>
      <span className={`font-serif ${TEXT_SIZES[size]} leading-tight text-stone-900`}>
        {appName}
      </span>
      {showTagline && (
        <span className={`ml-1 font-semibold uppercase tracking-[0.12em] ${TAGLINE_SIZES[size]} text-stone-500`}>
          {tagline}
        </span>
      )}
    </span>
  );
}

export function BrandLogoHorizontal(props: BrandLogoProps) {
  return <BrandLogo variant="horizontal" {...props} />;
}

export function BrandLogoSymbol(props: BrandLogoProps) {
  return <BrandLogo variant="symbol" {...props} />;
}

export function BrandLogoTextOnly(props: BrandLogoProps) {
  return <BrandLogo variant="text-only" {...props} />;
}
