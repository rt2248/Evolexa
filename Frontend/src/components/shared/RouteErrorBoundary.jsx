import React from "react";
import Button from "./Button";
import warningIcon from "../../assets/icons/status/warning.svg";

const RELOAD_GUARD_KEY = "evolexa:chunk_reload_at";
const RELOAD_COOLDOWN_MS = 30_000;

function isChunkLoadError(error) {
  if (!error) return false;
  const message = String(error.message || error);
  return (
    error.name === "ChunkLoadError" ||
    /Failed to fetch dynamically imported module/i.test(message) ||
    /Importing a module script failed/i.test(message) ||
    /Loading chunk [\d]+ failed/i.test(message) ||
    /error loading dynamically imported module/i.test(message)
  );
}

function trySingleAutoReload() {
  try {
    const now = Date.now();
    const lastAttempt = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) || 0);
    if (now - lastAttempt < RELOAD_COOLDOWN_MS) {
      return false;
    }
    sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

export default class RouteErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, isChunkError: false };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      isChunkError: isChunkLoadError(error),
    };
  }

  componentDidCatch(error) {
    if (isChunkLoadError(error)) {
      trySingleAutoReload();
    } else {
      console.error("[RouteErrorBoundary]", error);
    }
  }

  handleReload = () => {
    window.location.reload();
  };

  handleGoHome = () => {
    window.location.assign("/dashboard");
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const title = this.state.isChunkError
      ? "A newer version of Evolexa is available"
      : "This view could not be loaded";
    const description = this.state.isChunkError
      ? "Reload the page to fetch the latest assets for this route."
      : "Please reload the page or return to the dashboard.";

    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="glass-elevated rounded-2xl p-8 max-w-md w-full text-center space-y-4">
          <img src={warningIcon} alt="" aria-hidden="true" className="w-8 h-8 mx-auto" />
          <div className="space-y-1.5">
            <h2 className="font-display text-xl font-bold text-ink tracking-tight">
              {title}
            </h2>
            <p className="text-sm text-ink-secondary font-sans leading-relaxed">
              {description}
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-2">
            <Button variant="primary" size="sm" onClick={this.handleReload} className="px-4 py-2 text-sm">
              Reload Page
            </Button>
            <Button variant="secondary" size="sm" onClick={this.handleGoHome} className="px-4 py-2 text-sm">
              Dashboard
            </Button>
          </div>
        </div>
      </div>
    );
  }
}
