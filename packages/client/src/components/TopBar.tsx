import { useGame } from "../state/GameContext";
import { Avatar } from "./Avatar";
import { ConnectionBadge } from "./ConnectionBadge";
import { LogoMark, LogOutIcon, TrophyIcon } from "./Icons";

export function TopBar({ onLeaderboard }: { onLeaderboard?: () => void }) {
  const { session, logout } = useGame();
  if (!session) return null;

  return (
    <header className="topbar">
      <div className="topbar__brand">
        <span className="brand-mark">
          <LogoMark size={36} />
        </span>
        <span className="brand-text">
          <strong>Algo Arena</strong>
          <small>perform, don&apos;t memorize</small>
        </span>
      </div>

      <div className="topbar__right">
        <ConnectionBadge />
        <div className="user-chip">
          <Avatar name={session.user.name} size={34} guest={session.user.isGuest} />
          <span className="user-chip__meta">
            <strong>{session.user.name}</strong>
            <small>
              {session.user.isGuest ? "Guest" : `${Math.round(session.user.rating)} Elo`}
            </small>
          </span>
        </div>
        {onLeaderboard ? (
          <button className="button button--ghost button--sm" onClick={onLeaderboard}>
            <TrophyIcon size={16} /> <span className="hide-sm">Leaderboard</span>
          </button>
        ) : null}
        <button className="icon-button" onClick={logout} title="Sign out" aria-label="Sign out">
          <LogOutIcon size={18} />
        </button>
      </div>
    </header>
  );
}
