import type { CSSProperties } from "react";

import { cn, initials } from "../lib/format";

const HUES = [262, 190, 152, 28, 340, 210, 120, 300];

function hueFor(name: string): number {
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) % 360;
  }
  return HUES[Math.abs(hash) % HUES.length] ?? 262;
}

export function Avatar({
  name,
  size = 40,
  guest = false,
  className,
}: {
  name: string;
  size?: number;
  guest?: boolean;
  className?: string;
}) {
  const hue = hueFor(name);
  const style = {
    "--avatar-hue": String(hue),
    width: `${size}px`,
    height: `${size}px`,
    fontSize: `${Math.max(11, Math.round(size * 0.34))}px`,
  } as CSSProperties;
  return (
    <span className={cn("avatar", className)} style={style} title={name}>
      {initials(name)}
      {guest ? <span className="avatar__guest">G</span> : null}
    </span>
  );
}
