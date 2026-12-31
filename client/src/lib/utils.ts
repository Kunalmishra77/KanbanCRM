import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** "First Last" without stray spaces or "null"/"undefined" for missing parts. */
export function userFullName(user?: { firstName?: string | null; lastName?: string | null; email?: string | null } | null) {
  if (!user) return "";
  const name = `${user.firstName ?? ""} ${user.lastName ?? ""}`.replace(/\s+/g, " ").trim();
  return name || user.email || "";
}

/** Ref for the selected tab of a sideways-scrolling strip: brings it into view without moving the page. */
export function showInStrip(el: HTMLElement | null) {
  const strip = el?.parentElement;
  if (!el || !strip) return;
  const a = el.getBoundingClientRect(), b = strip.getBoundingClientRect();
  if (a.left < b.left || a.right > b.right) strip.scrollLeft += a.left - b.left - (b.width - a.width) / 2;
}
