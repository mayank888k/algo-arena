import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";

import type { PublicPlayer } from "@algo-arena/shared";
import { MIN_PLAYERS } from "@algo-arena/shared";

import { useGame } from "../state/GameContext";
import { TopBar } from "../components/TopBar";
import { Avatar } from "../components/Avatar";
import {
  CheckIcon,
  CopyIcon,
  CrownIcon,
  DoorIcon,
  PlayIcon,
  PlusIcon,
  SwordsIcon,
  UsersIcon,
  WifiOffIcon,
} from "../components/Icons";
import {
  DIFFICULTY_META,
  MATCH_DIFFICULTY_META,
  MATCH_DIFFICULTY_ORDER,
  TOPIC_META,
  TOPIC_ORDER,
} from "../lib/quiz";
import { cn } from "../lib/format";

function SeatCard({
  player,
  seat,
  isSelf,
}: {
  player: PublicPlayer | null;
  seat: number;
  isSelf: boolean;
}) {
  if (!player) {
    return (
      <div className="seat seat--empty">
        <span className="seat__empty-icon">
          <PlusIcon size={22} />
        </span>
        <strong>Open seat</strong>
        <small>Send the code to a friend</small>
        <span className="seat__number">0{seat + 1}</span>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "seat",
        player.ready && "seat--ready",
        !player.connected && "seat--offline",
        isSelf && "seat--self",
      )}
    >
      <span className="seat__number">0{seat + 1}</span>
      <Avatar name={player.name} size={52} guest={player.isGuest} />
      <strong className="seat__name">
        {player.name}
        {player.isHost ? (
          <span title="Host" className="seat__host">
            <CrownIcon size={14} />
          </span>
        ) : null}
      </strong>
      <div className="seat__status">
        {!player.connected ? (
          <span className="seat__pill seat__pill--offline">
            <WifiOffIcon size={13} /> Reconnecting
          </span>
        ) : player.ready ? (
          <span className="seat__pill seat__pill--ready">
            <CheckIcon size={13} /> Ready
          </span>
        ) : (
          <span className="seat__pill">Waiting</span>
        )}
        {isSelf ? <span className="seat__you">You</span> : null}
      </div>
    </div>
  );
}

export function LobbyScreen() {
  const { room, session, busy, setReady, leaveRoom, setDifficulty, startMatch } = useGame();
  const [copied, setCopied] = useState(false);

  const players = useMemo(() => (room ? [...room.players] : []), [room]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1_800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  if (!room || !session) return null;

  const self = room.players.find((player) => player.id === session.user.id) ?? null;
  const isHost = Boolean(self?.isHost);
  const readyCount = room.players.filter((player) => player.ready).length;
  const connectedCount = room.players.filter((player) => player.connected).length;
  const seats = Array.from({ length: room.maxPlayers }, (_, seat) => players[seat] ?? null);
  const pipCount = Math.max(players.length, MIN_PLAYERS);
  const difficulty = MATCH_DIFFICULTY_META[room.difficulty];

  async function copyLink() {
    const link = `${window.location.origin}${window.location.pathname}?room=${room?.code ?? ""}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <main className="app-page">
      <TopBar />
      <div className="lobby">
        <section className="lobby__head panel">
          <div>
            <p className="eyebrow">
              <UsersIcon size={14} /> Private lobby
            </p>
            <h1>Assemble the arena.</h1>
            <p className="lobby__lede">
              The host starts the match once at least two players are connected. Twenty questions
              across six subjects — everyone answers every one.
            </p>
          </div>
          <div className="room-code">
            <span className="room-code__label">Room code</span>
            <strong>{room.code}</strong>
            <button className="button button--ghost button--sm" onClick={copyLink}>
              {copied ? <CheckIcon size={15} /> : <CopyIcon size={15} />}
              {copied ? "Link copied" : "Copy invite link"}
            </button>
          </div>
        </section>

        <section className="lobby__seats">
          {seats.map((player, seat) => (
            <SeatCard
              key={player?.id ?? `seat-${seat}`}
              player={player}
              seat={seat}
              isSelf={player?.id === session.user.id}
            />
          ))}
        </section>

        <div className="lobby__grid">
          <section className="panel ready-panel">
            <div className="ready-panel__count">
              <span>
                <strong>{readyCount}</strong> / {room.players.length}
              </span>
              <div>
                <h3>{isHost ? "You host this arena" : "Waiting for the host"}</h3>
                <p>
                  {connectedCount < MIN_PLAYERS
                    ? "At least two connected players are needed."
                    : isHost
                      ? "Start whenever you are ready."
                      : "The host starts the match when everyone is in."}
                </p>
              </div>
            </div>
            <div
              className="ready-panel__track"
              style={{ gridTemplateColumns: `repeat(${pipCount}, minmax(0, 1fr))` }}
            >
              {Array.from({ length: pipCount }, (_, index) => (
                <span key={index} className={index < readyCount ? "is-on" : ""} />
              ))}
            </div>
            <div className="ready-panel__actions">
              {isHost ? (
                <button
                  className="button button--primary button--lg"
                  onClick={startMatch}
                  disabled={connectedCount < MIN_PLAYERS}
                >
                  <PlayIcon size={18} /> Start match
                </button>
              ) : null}
              <button
                className={cn(
                  "button button--lg",
                  isHost
                    ? "button--secondary"
                    : self?.ready
                      ? "button--secondary"
                      : "button--primary",
                )}
                onClick={() => setReady(!self?.ready)}
                disabled={!self}
              >
                {self?.ready ? (
                  <>
                    <CheckIcon size={18} /> You are ready
                  </>
                ) : (
                  <>
                    <SwordsIcon size={18} /> Ready up
                  </>
                )}
              </button>
              <button
                className="button button--ghost"
                onClick={leaveRoom}
                disabled={busy === "leave"}
              >
                <DoorIcon size={17} /> Leave lobby
              </button>
            </div>
            {self?.ready ? (
              <p className="ready-panel__hint">Tap again to un-ready while you wait.</p>
            ) : isHost ? (
              <p className="ready-panel__hint">You can start without waiting for every ready.</p>
            ) : null}
          </section>

          <section className="panel lobby__rounds">
            <header className="panel__head">
              <span className="panel__title">Match difficulty</span>
              <span className="badge badge--soft" style={{ color: difficulty.accent }}>
                {difficulty.short}
              </span>
            </header>
            <div className="difficulty-grid">
              {MATCH_DIFFICULTY_ORDER.map((option) => {
                const meta = MATCH_DIFFICULTY_META[option];
                const active = room.difficulty === option;
                return (
                  <button
                    key={option}
                    className={cn("difficulty-option", active && "is-active")}
                    style={{ "--accent": meta.accent } as CSSProperties}
                    onClick={() => setDifficulty(option)}
                    disabled={!isHost || room.phase !== "lobby"}
                    title={isHost ? meta.description : "Only the host can change this"}
                  >
                    <strong>{meta.short}</strong>
                    <small>{meta.description}</small>
                  </button>
                );
              })}
            </div>
            <p className="lobby__round-note">
              {isHost
                ? "You are the host — pick the deck difficulty. It locks when the match starts."
                : `The host chooses the deck. Current level: ${difficulty.label}.`}
            </p>

            <header className="panel__head lobby__topics-head">
              <span className="panel__title">Six subjects, mixed every game</span>
            </header>
            <ol className="lobby__round-list">
              {TOPIC_ORDER.map((topic, index) => {
                const meta = TOPIC_META[topic];
                return (
                  <li key={topic}>
                    <span className="lobby__round-index">0{index + 1}</span>
                    <span className="lobby__round-glyph" style={{ color: meta.accent }}>
                      {meta.glyph}
                    </span>
                    <span>
                      <strong>{meta.label}</strong>
                      <small>{DIFFICULTY_META.medium.short} depth and beyond</small>
                    </span>
                  </li>
                );
              })}
            </ol>
            <p className="lobby__round-note">
              20 questions total. Easy questions give 12s, medium 15s, hard 18s. Correct answers
              score base points plus a speed and streak bonus.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
