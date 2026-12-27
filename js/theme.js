// A plain script in the page head, so that the chosen colors apply before the first paint.
const PAGE_COLORS = { light: "#f9f9f9", dark: "#0b0b0b" };

function applyTheme() {
  let theme = null;
  // Private browsing can block storage.
  try { theme = localStorage.getItem("theme"); } catch {}
  if (!PAGE_COLORS[theme]) theme = null;
  document.documentElement.style.colorScheme = theme ?? "";
  for (const tag of document.querySelectorAll("meta[name=theme-color]"))
    tag.content = PAGE_COLORS[theme ?? (tag.media.includes("dark") ? "dark" : "light")];
}
applyTheme();

// style.css keeps the last page on the screen until this one has its first draw. A page with a fault must not keep it there.
const LAST_PAGE_MS = 1000;
addEventListener("pagereveal", ({ viewTransition }) => { if (viewTransition) setTimeout(() => viewTransition.skipTransition(), LAST_PAGE_MS); });
