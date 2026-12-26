export const VIEWS = {
  lines: { name: "Wave direction", note: "The moving lines travel the way the strongest waves travel. Their color and length show the wave height." },
  waves: { name: "Wave heights", note: "The colors show the wave height." },
};
export const otherView = view => view === "waves" ? "lines" : "waves";

// The Oahu map and the shore maps share the choice.
const VIEW_KEY = "island-view";
// Private browsing can block storage.
export function keptView() {
  try { return localStorage.getItem(VIEW_KEY) === "lines" ? "lines" : "waves"; } catch { return "waves"; }
}
export function keepView(view) {
  try { localStorage.setItem(VIEW_KEY, view); } catch {}
}
