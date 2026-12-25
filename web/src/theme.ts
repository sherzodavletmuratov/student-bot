export type Theme = "auto" | "light" | "dark";
const KEY = "vz-theme";

export function applyTheme(t: Theme) {
  const r = document.documentElement;
  if (t === "auto") r.removeAttribute("data-theme"); else r.setAttribute("data-theme", t);
}
export function getTheme(): Theme {
  try { const v = localStorage.getItem(KEY); return v === "light" || v === "dark" ? v : "auto"; } catch { return "auto"; }
}
export function setTheme(t: Theme) {
  try { if (t === "auto") localStorage.removeItem(KEY); else localStorage.setItem(KEY, t); } catch { /* storage unavailable */ }
  applyTheme(t);
}
export const THEME_LABEL: Record<Theme, string> = { auto: "Avto", light: "Yorug'", dark: "Qorong'i" };
export const NEXT_THEME: Record<Theme, Theme> = { auto: "light", light: "dark", dark: "auto" };
