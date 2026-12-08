import { useGame } from "../state/GameContext";
import type { Toast } from "../state/GameContext";
import { BugIcon, CheckIcon, CloseIcon, EyeIcon, PercentIcon } from "./Icons";

function ToastGlyph({ tone }: { tone: Toast["tone"] }) {
  if (tone === "success") return <CheckIcon size={18} />;
  if (tone === "sabotage") return <BugIcon size={18} />;
  if (tone === "warning") return <EyeIcon size={18} />;
  if (tone === "error") return <PercentIcon size={18} />;
  return <span className="toast__dot" />;
}

export function Toasts() {
  const { toasts, dismissToast } = useGame();
  if (toasts.length === 0) return null;

  return (
    <div className="toasts" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast--${toast.tone}`}>
          <span className="toast__icon">
            <ToastGlyph tone={toast.tone} />
          </span>
          <div className="toast__copy">
            <strong>{toast.title}</strong>
            {toast.message ? <span>{toast.message}</span> : null}
          </div>
          <button
            className="toast__close"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
          >
            <CloseIcon size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
