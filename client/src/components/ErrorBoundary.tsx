import { Component, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

const RELOADED_KEY = "glimmer-reloaded-at";

/** After a new version goes live, an open tab can ask for a page file that no longer exists. */
const isMissingFile = (error: Error) =>
  /dynamically imported module|importing a module script failed|unable to preload/i.test(error.message);

/** Shows a way out when a page crashes, instead of a blank screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    if (!isMissingFile(error)) return;
    // Loads the new version, but never in a loop.
    const last = Number(sessionStorage.getItem(RELOADED_KEY));
    if (Date.now() - last < 60_000) return;
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
    window.location.reload();
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="min-h-screen cosmic-bg flex flex-col items-center justify-center text-center px-4" role="alert">
        <h1 className="text-2xl font-bold text-foreground mb-2">Something drifted off course</h1>
        <p className="text-muted-foreground mb-6">This page stopped working. Your saved data is safe.</p>
        <Button onClick={() => window.location.assign("/")}>Reload Glimmer</Button>
      </div>
    );
  }
}
