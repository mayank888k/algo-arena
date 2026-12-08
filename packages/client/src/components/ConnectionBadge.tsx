import { useGame } from "../state/GameContext";
import type { ConnectionStatus } from "../state/GameContext";
import { WifiIcon, WifiOffIcon } from "./Icons";

const LABEL: Record<ConnectionStatus, string> = {
  connecting: "Connecting",
  online: "Online",
  reconnecting: "Reconnecting",
  offline: "Offline",
};

export function ConnectionBadge({ compact = false }: { compact?: boolean }) {
  const { status } = useGame();
  const online = status === "online";
  return (
    <span className={`connection connection--${status}`} title={`Server ${LABEL[status]}`}>
      {online ? <WifiIcon size={14} /> : <WifiOffIcon size={14} />}
      {compact ? null : <span>{LABEL[status]}</span>}
    </span>
  );
}
