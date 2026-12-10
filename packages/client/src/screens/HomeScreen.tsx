import { useEffect, useState } from "react";
import type { CSSProperties } from "react";

import type { MatchDifficulty } from "@algo-arena/shared";

import { useGame } from "../state/GameContext";
import { TopBar } from "../components/TopBar";
import { Avatar } from "../components/Avatar";
import { LeaderboardDialog } from "./LeaderboardDialog";
import {
  ArrowRightIcon,
  BoltIcon,
  CheckIcon,
  CrownIcon,
  LoaderIcon,
  PlusIcon,
  SparkIcon,
  SwordsIcon,
  TrophyIcon,
  UsersIcon,
} from "../components/Icons";
import {
  MATCH_DIFFICULTY_META,
  MATCH_DIFFICULTY_ORDER,
  TOPIC_META,
  TOPIC_ORDER,
} from "../lib/quiz";
import { cn } from "../lib/format";

function ratingTier(rating: number): { name: string; next: number; floor: number } {
  if (rating < 1_200) return { name: "Bronze", floor: 1_000, next: 1_200 };
  if (rating < 1_400) return { name: "Silver", floor: 1_200, next: 1_400 };
  if (rating < 1_600) return { name: "Gold", floor: 1_400, next: 1_600 };
  if (rating < 1_800) return { name: "Platinum", floor: 1_600, next: 1_800 };
  return { name: "Diamond", floor: 1_800, next: 2_000 };
}

export function HomeScreen() {
  const {
    session,
    busy,
    status,
    createRoom,
    joinRoom,
    quickMatch,
    leaderboard,
    requestLeaderboard,
  } = useGame();
  const [code, setCode] = useState("");
  const [difficulty, setDifficulty] = useState<MatchDifficulty>("mixed");
  const [boardOpen, setBoardOpen] = useState(false);

  useEffect(() => {
    requestLeaderboard();
  }, [requestLeaderboard]);

  if (!session) return null;

  const tier = ratingTier(session.user.rating);
  const tierProgress = Math.min(
    100,
    Math.max(0, ((session.user.rating - tier.floor) / (tier.next - tier.floor)) * 100),
  );
  const top = leaderboard?.entries.slice(0, 5) ?? [];
  const you = leaderboard?.you ?? null;
  const youOutside = you ? !top.some((entry) => entry.playerId === you.playerId) : false;
  const busyAny = Boolean(busy);
  const difficultyMeta = MATCH_DIFFICULTY_META[difficulty];

  function updateCode(value: string) {
    setCode(
      value
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 6),
    );
  }

  function submitJoin(event: React.FormEvent) {
    event.preventDefault();
    if (code.length !== 6) return;
    joinRoom(code);
  }

  return (
    <main className="app-page">
      <TopBar onLeaderboard={() => setBoardOpen(true)} />

      <div className="home">
        {status !== "online" ? (
          <div className="status-banner">
            <span className={cn("status-banner__dot", `status-banner__dot--${status}`)} />
            {status === "reconnecting"
              ? "Connection lost — reconnecting to the arena…"
              : status === "connecting"
                ? "Connecting to the arena…"
                : "The arena server is offline. Actions will retry the connection."}
          </div>
        ) : null}

        <section className="hero panel">
          <div className="hero__glow" aria-hidden="true" />
          <div className="hero__copy">
            <p className="eyebrow">
              <SparkIcon size={14} /> Season live · ranked multiplayer quiz
            </p>
            <h1>
              Minds assemble.
              <br />
              Twenty questions.
              <br />
              <span>One arena.</span>
            </h1>
            <p className="hero__lede">
              DSA, databases, SQL, networks, operating systems, and agentic AI — mixed into one fast
              deck. Answer quickly, build streaks, and out-score your rivals live.
            </p>

            <div className="difficulty-picker" aria-label="Deck difficulty">
              {MATCH_DIFFICULTY_ORDER.map((option) => {
                const meta = MATCH_DIFFICULTY_META[option];
                const active = difficulty === option;
                return (
                  <button
                    key={option}
                    className={cn("difficulty-chip", active && "is-active")}
                    style={{ "--accent": meta.accent } as CSSProperties}
                    onClick={() => setDifficulty(option)}
                    aria-pressed={active}
                  >
                    {active ? <CheckIcon size={14} /> : null}
                    {meta.short}
                  </button>
                );
              })}
            </div>
            <p className="difficulty-note">{difficultyMeta.description}</p>

            <div className="hero__actions">
              <button
                className="button button--primary button--lg"
                onClick={() => quickMatch(difficulty)}
                disabled={busyAny}
              >
                {busy === "quick" ? (
                  <LoaderIcon size={18} className="spin" />
                ) : (
                  <BoltIcon size={18} />
                )}
                Quick match
              </button>
              <button
                className="button button--secondary button--lg"
                onClick={() => createRoom(difficulty)}
                disabled={busyAny}
              >
                {busy === "create" ? (
                  <LoaderIcon size={18} className="spin" />
                ) : (
                  <PlusIcon size={18} />
                )}
                Create room
              </button>
            </div>

            <form className="join-form" onSubmit={submitJoin}>
              <span className="join-form__label">
                <UsersIcon size={16} /> Have a code?
              </span>
              <input
                value={code}
                onChange={(event) => updateCode(event.target.value)}
                placeholder="ABC123"
                inputMode="text"
                autoCapitalize="characters"
                aria-label="Room code"
                maxLength={6}
              />
              <button
                className="button button--ghost"
                type="submit"
                disabled={code.length !== 6 || busyAny}
                aria-label="Join room"
              >
                {busy === "join" ? (
                  <LoaderIcon size={17} className="spin" />
                ) : (
                  <ArrowRightIcon size={17} />
                )}
                Join
              </button>
            </form>

            <div className="hero__meta">
              <span>
                <span className="live-dot" /> Live WebSocket match
              </span>
              <span>20 questions · 6 subjects</span>
              <span>Elo after every match</span>
            </div>
          </div>

          <div className="hero__art" aria-hidden="true">
            <div className="orbit">
              <span className="orbit__ring orbit__ring--one" />
              <span className="orbit__ring orbit__ring--two" />
              <span className="orbit__core">
                <SwordsIcon size={38} />
              </span>
              <span className="orbit__chip orbit__chip--a">SQL</span>
              <span className="orbit__chip orbit__chip--b">BFS</span>
              <span className="orbit__chip orbit__chip--c">TCP</span>
              <span className="orbit__chip orbit__chip--d">MCP</span>
              <span className="orbit__chip orbit__chip--e">OS</span>
            </div>
          </div>
        </section>

        <aside className="home__side">
          <section className="panel profile-card">
            <div className="profile-card__top">
              <Avatar name={session.user.name} size={54} guest={session.user.isGuest} />
              <div>
                <p className="eyebrow">Your profile</p>
                <h3>{session.user.name}</h3>
                <span className={`tier tier--${tier.name.toLowerCase()}`}>{tier.name}</span>
              </div>
            </div>
            <div className="profile-card__rating">
              <span>
                <strong>{Math.round(session.user.rating)}</strong>
                <small>Elo</small>
              </span>
              <div className="rating-track" aria-hidden="true">
                <span style={{ width: `${tierProgress}%` }} />
              </div>
            </div>
            <p className="profile-card__note">
              {session.user.isGuest
                ? "Guest rating is provisional. Create an account to keep it."
                : "Your rating is saved after every match."}
            </p>
            <div className="profile-card__stats">
              <span>
                <strong>2-8</strong>
                <small>players</small>
              </span>
              <span>
                <strong>20</strong>
                <small>questions</small>
              </span>
              <span>
                <strong>6</strong>
                <small>subjects</small>
              </span>
            </div>
          </section>

          <section className="panel mini-board">
            <header className="panel__head">
              <span className="panel__title">
                <TrophyIcon size={16} /> Top of the arena
              </span>
              <button className="text-button" onClick={() => setBoardOpen(true)}>
                View all
              </button>
            </header>

            {top.length === 0 ? (
              <p className="mini-board__empty">
                The board is warming up. Finish a ranked match to claim the top spot.
              </p>
            ) : (
              <ol className="mini-board__list">
                {top.map((entry, index) => (
                  <li
                    key={entry.playerId}
                    className={cn("mini-board__row", entry.playerId === session.user.id && "is-me")}
                  >
                    <span className={`mini-board__rank mini-board__rank--${index + 1}`}>
                      {index === 0 ? <CrownIcon size={15} /> : index + 1}
                    </span>
                    <span className="mini-board__name">{entry.name}</span>
                    <strong>{Math.round(entry.rating)}</strong>
                  </li>
                ))}
              </ol>
            )}

            {youOutside && you ? (
              <div className="mini-board__you">
                <span>You</span>
                <strong>#{you.rank}</strong>
                <span>{Math.round(you.rating)}</span>
              </div>
            ) : null}

            <p className="mini-board__foot">
              Cached 45s · {session.user.isGuest ? "guest view" : "ranked"}
            </p>
          </section>
        </aside>

        <section className="round-grid">
          {TOPIC_ORDER.map((topic, index) => {
            const meta = TOPIC_META[topic];
            return (
              <article
                key={topic}
                className="round-card panel"
                style={{ "--accent": meta.accent } as CSSProperties}
              >
                <div className="round-card__top">
                  <span className="round-card__glyph">{meta.glyph}</span>
                  <span className="round-card__index">0{index + 1}</span>
                </div>
                <h3>{meta.label}</h3>
                <p>{meta.tagline}</p>
                <span className="round-card__skill">Every deck samples this subject</span>
              </article>
            );
          })}
        </section>

        <section className="panel how">
          <header className="panel__head">
            <span className="panel__title">How a match runs</span>
            <span className="muted">Server-authoritative · ~8 minutes</span>
          </header>
          <div className="how__steps">
            <div>
              <span>01</span>
              <h4>Gather rivals</h4>
              <p>
                Two or more players ready up. The host picks mixed, easy, medium, or hard before the
                deck locks.
              </p>
            </div>
            <div>
              <span>02</span>
              <h4>Twenty questions</h4>
              <p>
                One question at a time, drawn from all six subjects. Every player answers every
                question — no eliminations.
              </p>
            </div>
            <div>
              <span>03</span>
              <h4>Speed and streaks</h4>
              <p>
                Correct answers earn base points plus a speed bonus. Consecutive correct answers add
                a streak bonus; a miss resets it.
              </p>
            </div>
            <div>
              <span>04</span>
              <h4>Settle Elo</h4>
              <p>
                Placement by score, then correct answers. Accounts keep their rating; guests play
                provisionally.
              </p>
            </div>
          </div>
        </section>
      </div>

      <LeaderboardDialog open={boardOpen} onClose={() => setBoardOpen(false)} />
    </main>
  );
}
