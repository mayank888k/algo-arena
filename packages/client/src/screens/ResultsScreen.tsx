import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";

import type { PublicStanding } from "@algo-arena/shared";

import { useGame } from "../state/GameContext";
import { Avatar } from "../components/Avatar";
import { LeaderboardDialog } from "./LeaderboardDialog";
import {
  ArrowRightIcon,
  BoltIcon,
  CheckIcon,
  CrownIcon,
  DoorIcon,
  FlameIcon,
  LoaderIcon,
  SparkIcon,
  TrophyIcon,
} from "../components/Icons";
import { cn, formatDelta, ordinal, placementTone, percent } from "../lib/format";

/** Confetti-free celebration: deterministic sparks so renders stay stable. */
const SPARKS = Array.from({ length: 14 }, (_, index) => ({
  id: index,
  left: (index * 37 + 11) % 100,
  delay: (index % 7) * 0.24,
  duration: 2.4 + ((index * 13) % 10) / 10,
  tint: ["#8b7cff", "#22d3ee", "#a3e635", "#fbbf24", "#fb7185"][index % 5] ?? "#8b7cff",
}));

function PodiumCard({
  standing,
  delta,
  isSelf,
  isGuest,
  rating,
}: {
  standing: PublicStanding;
  delta: number;
  isSelf: boolean;
  isGuest: boolean;
  rating: number | null;
}) {
  const tone = placementTone(standing.placement);
  return (
    <article
      className={cn("podium-card", `podium-card--${standing.placement}`, isSelf && "is-self")}
    >
      {standing.placement === 1 ? (
        <span className="podium-card__crown">
          <CrownIcon size={26} />
        </span>
      ) : null}
      <span className={cn("podium-card__place", `is-${tone}`)}>{ordinal(standing.placement)}</span>
      <Avatar name={standing.name} size={standing.placement === 1 ? 78 : 62} guest={isGuest} />
      <h3>
        {standing.name}
        {isSelf ? <span className="you-tag">you</span> : null}
      </h3>
      <div className="podium-card__score">
        <strong>{Math.round(standing.score)}</strong>
        <small>points</small>
      </div>
      <div className="podium-card__rating">
        {isGuest ? (
          <span className="badge badge--soft">Guest · unrated</span>
        ) : (
          <>
            <span className={cn("rating-delta", delta >= 0 ? "is-up" : "is-down")}>
              {formatDelta(delta)} Elo
            </span>
            {isSelf && rating !== null ? <small>{Math.round(rating)} total</small> : null}
          </>
        )}
      </div>
    </article>
  );
}

function StandingsRow({
  standing,
  delta,
  isSelf,
  isGuest,
}: {
  standing: PublicStanding;
  delta: number;
  isSelf: boolean;
  isGuest: boolean;
}) {
  const tone = placementTone(standing.placement);
  return (
    <li className={cn("standings-row", isSelf && "is-self")}>
      <span className={cn("rank-badge", `rank-badge--${tone}`)}>{standing.placement}</span>
      <Avatar name={standing.name} size={36} guest={isGuest} />
      <div className="standings-row__name">
        <strong>
          {standing.name}
          {isSelf ? <span className="you-tag">you</span> : null}
        </strong>
        <small>
          {standing.placement === 1 ? "Match winner" : `${ordinal(standing.placement)} place`}
          {" · "}
          {standing.correctCount}/20 correct
        </small>
      </div>
      <strong className="standings-row__score">{Math.round(standing.score)}</strong>
      {isGuest ? (
        <span className="badge badge--soft">Guest</span>
      ) : (
        <span className={cn("rating-delta", delta >= 0 ? "is-up" : "is-down")}>
          {formatDelta(delta)}
        </span>
      )}
    </li>
  );
}

export function ResultsScreen() {
  const { matchEnd, session, room, requestLeaderboard, leaveAndQuickMatch, leaveRoom, busy } =
    useGame();
  const [rematchLocked, setRematchLocked] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);

  useEffect(() => {
    requestLeaderboard();
  }, [requestLeaderboard]);

  useEffect(() => {
    if (!rematchLocked) return;
    const timer = window.setTimeout(() => setRematchLocked(false), 6_000);
    return () => window.clearTimeout(timer);
  }, [rematchLocked]);

  const rows = useMemo(() => {
    if (!matchEnd) return [];
    return [...matchEnd.standings].sort((a, b) => a.placement - b.placement);
  }, [matchEnd]);

  const guestIds = useMemo(() => {
    const ids = new Set<string>();
    for (const player of room?.players ?? []) {
      if (player.isGuest) ids.add(player.id);
    }
    return ids;
  }, [room]);

  if (!matchEnd || !session) return null;

  const meId = session.user.id;
  const me = rows.find((entry) => entry.playerId === meId) ?? null;
  const myDelta = matchEnd.ratingDeltas.find((entry) => entry.playerId === meId)?.delta ?? 0;
  const myRating = session.user.rating;
  const startRating = myRating - myDelta;
  const top = rows.slice(0, 3);
  const rest = rows.slice(3);
  const isWinner = me?.placement === 1;

  const isGuestOf = (playerId: string) =>
    playerId === meId ? session.user.isGuest : guestIds.has(playerId);
  const deltaFor = (playerId: string) =>
    matchEnd.ratingDeltas.find((entry) => entry.playerId === playerId)?.delta ?? 0;

  function rematch() {
    if (rematchLocked) return;
    setRematchLocked(true);
    leaveAndQuickMatch();
  }

  return (
    <main className="app-page results-page">
      <div className="results-sparks" aria-hidden="true">
        {SPARKS.map((spark) => (
          <span
            key={spark.id}
            style={
              {
                left: `${spark.left}%`,
                animationDelay: `${spark.delay}s`,
                animationDuration: `${spark.duration}s`,
                background: spark.tint,
              } as CSSProperties
            }
          />
        ))}
      </div>

      <header className="results-head">
        <p className="eyebrow">
          <SparkIcon size={14} /> Match complete
        </p>
        <h1>{isWinner ? "Arena champion." : "Arena settled."}</h1>
        <p className="results-head__lede">
          {isWinner
            ? session.user.isGuest
              ? "You out-thought the room across twenty questions. Create an account to put a rating on this run."
              : "You out-thought the room across twenty questions. The board has been updated."
            : me
              ? `You finished ${ordinal(me.placement)} of ${rows.length} with ${me.correctCount}/20 correct. Run it back.`
              : "Standings are locked and ratings are written."}
        </p>
        <div className="results-head__chips">
          <span className="badge badge--soft">
            <TrophyIcon size={14} /> {me ? `${ordinal(me.placement)} place` : "Ranked match"}
          </span>
          <span className="badge badge--soft">
            <BoltIcon size={14} /> {me ? `${Math.round(me.score)} points` : "20 questions"}
          </span>
          <span className={cn("badge", myDelta >= 0 ? "badge--success" : "badge--danger")}>
            <FlameIcon size={14} />
            {session.user.isGuest ? "Guest · unrated" : `${formatDelta(myDelta)} Elo`}
          </span>
          <span className="badge badge--soft">
            <CheckIcon size={14} /> Match history saved
          </span>
        </div>
      </header>

      <section className="podium" aria-label="Top three">
        {top.map((standing) => (
          <PodiumCard
            key={standing.playerId}
            standing={standing}
            delta={deltaFor(standing.playerId)}
            rating={standing.playerId === meId ? myRating : null}
            isSelf={standing.playerId === meId}
            isGuest={isGuestOf(standing.playerId)}
          />
        ))}
      </section>

      <div className="results-grid">
        <section className="panel results-standings">
          <header className="panel__head">
            <span className="panel__title">
              <TrophyIcon size={16} /> Final standings
            </span>
            <span className="muted">server-authoritative scores</span>
          </header>
          <ol className="standings-list">
            {[...top, ...rest].map((standing) => (
              <StandingsRow
                key={standing.playerId}
                standing={standing}
                delta={deltaFor(standing.playerId)}
                isSelf={standing.playerId === meId}
                isGuest={isGuestOf(standing.playerId)}
              />
            ))}
          </ol>
        </section>

        <aside className="results-side">
          <section className="panel results-rating panel--glow">
            <p className="eyebrow">Your rating</p>
            <div className="results-rating__value">
              <strong>{session.user.isGuest ? "—" : Math.round(myRating)}</strong>
              <span className={cn("rating-delta", myDelta >= 0 ? "is-up" : "is-down")}>
                {session.user.isGuest ? "guest" : formatDelta(myDelta)}
              </span>
            </div>
            <p className="results-rating__note">
              {session.user.isGuest
                ? "Guests play at a provisional 1200 rating, but nothing is written to the board. Create an account to rank up."
                : `Started at ${Math.round(startRating)} Elo. Ratings settle after every ranked match.`}
            </p>
            <div className="results-rating__track" aria-hidden="true">
              <span
                style={{
                  width: `${Math.min(
                    100,
                    Math.max(4, percent(session.user.isGuest ? 1200 : myRating, 2000)),
                  )}%`,
                }}
              />
            </div>
          </section>

          <section className="panel results-actions">
            <h3>Run it back?</h3>
            <p>Quick match drops you into the next open lobby with a fresh twenty-question deck.</p>
            <button
              className="button button--primary button--lg"
              onClick={rematch}
              disabled={rematchLocked || Boolean(busy)}
            >
              {rematchLocked ? <LoaderIcon size={18} className="spin" /> : <BoltIcon size={18} />}
              {rematchLocked ? "Finding a lobby…" : "Quick rematch"}
            </button>
            <button className="button button--ghost" onClick={leaveRoom} disabled={Boolean(busy)}>
              <DoorIcon size={17} /> Back to home
            </button>
            <button
              className="button button--secondary"
              onClick={() => setBoardOpen(true)}
              disabled={Boolean(busy)}
            >
              <TrophyIcon size={17} /> View leaderboard
              <ArrowRightIcon size={15} />
            </button>
          </section>
        </aside>
      </div>

      <LeaderboardDialog open={boardOpen} onClose={() => setBoardOpen(false)} />
    </main>
  );
}
