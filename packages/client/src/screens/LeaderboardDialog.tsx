import { useEffect } from "react";

import type { LeaderboardEntry } from "@algo-arena/shared";

import { useGame } from "../state/GameContext";
import { Modal } from "../components/Modal";
import { RefreshIcon, TrophyIcon } from "../components/Icons";
import { percent } from "../lib/format";

function RankBadge({ rank }: { rank: number }) {
  const tone = rank === 1 ? "gold" : rank === 2 ? "silver" : rank === 3 ? "bronze" : "plain";
  return <span className={`rank-badge rank-badge--${tone}`}>{rank}</span>;
}

function LeaderboardRow({ entry, me }: { entry: LeaderboardEntry; me: boolean }) {
  const winRate = entry.gamesPlayed > 0 ? percent(entry.wins, entry.gamesPlayed) : 0;
  return (
    <div className={`lb-row ${me ? "lb-row--me" : ""}`}>
      <RankBadge rank={entry.rank} />
      <div className="lb-row__name">
        <strong>{entry.name}</strong>
        <small>
          {entry.gamesPlayed} games · {entry.wins} wins
        </small>
      </div>
      <div className="lb-row__bar" aria-hidden="true">
        <span style={{ width: `${Math.max(3, winRate)}%` }} />
      </div>
      <div className="lb-row__meta">
        <strong>{Math.round(entry.rating)}</strong>
        <small>{Math.round(winRate)}% win</small>
      </div>
    </div>
  );
}

export function LeaderboardDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { leaderboard, leaderboardLoading, requestLeaderboard, session } = useGame();

  useEffect(() => {
    if (open) requestLeaderboard();
  }, [open, requestLeaderboard]);

  const entries = leaderboard?.entries ?? [];
  const you = leaderboard?.you ?? null;
  const youOutside = you ? !entries.some((entry) => entry.playerId === you.playerId) : false;
  const updated = leaderboard?.refreshedAt
    ? new Date(leaderboard.refreshedAt).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="Leaderboard"
      subtitle="Top 100 rated players. Cached in memory and refreshed every 45 seconds."
    >
      <div className="lb-toolbar">
        <span className="lb-toolbar__meta">
          <TrophyIcon size={16} />
          {leaderboard ? `${entries.length} ranked` : "Loading"}
          {updated ? ` · updated ${updated}` : ""}
        </span>
        <button
          className="button button--ghost button--sm"
          onClick={requestLeaderboard}
          disabled={leaderboardLoading}
        >
          <RefreshIcon size={15} className={leaderboardLoading ? "spin" : undefined} /> Refresh
        </button>
      </div>

      {youOutside && you ? (
        <div className="lb-you">
          <span className="eyebrow">Your standing</span>
          <LeaderboardRow entry={you} me />
        </div>
      ) : null}

      {leaderboardLoading && !leaderboard ? (
        <div className="lb-skeleton" aria-label="Loading leaderboard">
          {Array.from({ length: 6 }, (_, index) => (
            <span key={index} />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="empty-state">
          <TrophyIcon size={30} />
          <h3>No rated players yet</h3>
          <p>Finish a match with an account to put the first name on the board.</p>
        </div>
      ) : (
        <div className="lb-list">
          {entries.map((entry) => (
            <LeaderboardRow
              key={entry.playerId}
              entry={entry}
              me={entry.playerId === session?.user.id}
            />
          ))}
        </div>
      )}

      {session?.user.isGuest ? (
        <p className="lb-note">
          You are playing as a guest. Guests can view the board, but only accounts keep a rating and
          rank.
        </p>
      ) : null}
    </Modal>
  );
}
