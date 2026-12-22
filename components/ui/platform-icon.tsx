/**
 * A platform or status glyph: a brand mark (GitHub, Cloudflare, Vercel...) in
 * its own colour, or a line glyph that takes the surrounding text colour.
 *
 * Unknown names fall back to the neutral "none" glyph rather than rendering
 * nothing, so a step from newer data never silently loses its marker.
 */

import {
  BRAND_COLOURS,
  PLATFORM_ICONS,
  type PlatformIconName,
} from "./platform-icons.data";

export function isPlatformIcon(name: string): name is PlatformIconName {
  return Object.prototype.hasOwnProperty.call(PLATFORM_ICONS, name);
}

export function PlatformIcon({
  name,
  size = 16,
  className = "",
  title,
}: {
  name: string;
  size?: number;
  className?: string;
  title?: string;
}) {
  const key: PlatformIconName = isPlatformIcon(name) ? name : "none";
  const icon = PLATFORM_ICONS[key];
  const brand = BRAND_COLOURS[key];
  const style = brand
    ? ({ "--brand-light": brand.light, "--brand-dark": brand.dark } as React.CSSProperties)
    : undefined;

  return (
    <svg
      width={size}
      height={size}
      viewBox={icon.viewBox}
      className={`flex-none ${brand ? "brand-icon" : ""} ${className}`.trim()}
      style={style}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
      // Static, generated markup from platform-icons.data.ts; never user input.
      dangerouslySetInnerHTML={{ __html: icon.body }}
    />
  );
}
