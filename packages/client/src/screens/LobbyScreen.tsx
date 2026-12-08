import { useEffect, useMemo, useState } from "react";

import type { PublicPlayer } from "@algo-arena/shared";

import { useGame } from "../state/GameContext";
import { TopBar } from "../components/TopBar";
import { Avatar } from "../components/Avatar";
import {
  CheckIcon,
  CopyIcon,
  CrownIcon,
  DoorIcon,
  LoaderIcon,
  PlusIcon,
  SwordsIcon,
  UsersIcon,
  WifiOffIcon,
} from "../components/Icons";
import { ROUND_META, ROUND_ORDER } from "../lib/game";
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
  const { room, session, busy, setReady, leaveRoom } = useGame();
  const [copied, setCopied] = useState(false);

  const players = useMemo(() => (room ? [...room.players] : []), [room]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1_800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  if (!room || !session) return null;

  const self = room.players.find((player) => player.id === session.user.id) ?? null;
  const readyCount = room.players.filter((player) => player.ready).length;
  const seats = Array.from({ length: room.maxPlayers }, (_, seat) => players[seat] ?? null);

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
              The match starts automatically when all four seats are filled and ready. Share the
              room link — or read the code out loud.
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
                <strong>{readyCount}</strong> / {room.maxPlayers}
              </span>
              <div>
                <h3>{room.allReady ? "Launching the match…" : "Players ready"}</h3>
                <p>
                  {room.allReady
                    ? "All four seats are locked in."
                    : room.players.length < room.maxPlayers
                      ? `${room.maxPlayers - room.players.length} more player${
                          room.maxPlayers - room.players.length === 1 ? "" : "s"
                        } needed.`
                      : "Everyone needs to ready up."}
                </p>
              </div>
            </div>
            <div className="ready-panel__track">
              {Array.from({ length: room.maxPlayers }, (_, index) => (
                <span key={index} className={index < readyCount ? "is-on" : ""} />
              ))}
            </div>
            <div className="ready-panel__actions">
              <button
                className={cn(
                  "button button--lg",
                  self?.ready ? "button--secondary" : "button--primary",
                )}
                onClick={() => setReady(!self?.ready)}
                disabled={!self || room.allReady}
              >
                {room.allReady ? (
                  <>
                    <LoaderIcon size={18} className="spin" /> Starting…
                  </>
                ) : self?.ready ? (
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
            {self?.ready && !room.allReady ? (
              <p className="ready-panel__hint">Tap again to un-ready while you wait.</p>
            ) : null}
          </section>

          <section className="panel lobby__rounds">
            <header className="panel__head">
              <span className="panel__title">Tonight&apos;s five rounds</span>
            </header>
            <ol className="lobby__round-list">
              {ROUND_ORDER.map((kind, index) => {
                const meta = ROUND_META[kind];
                return (
                  <li key={kind}>
                    <span className="lobby__round-index">0{index + 1}</span>
                    <span className="lobby__round-glyph" style={{ color: meta.accent }}>
                      {meta.glyph}
                    </span>
                    <span>
                      <strong>{meta.label}</strong>
                      <small>{meta.skill}</small>
                    </span>
                  </li>
                );
              })}
            </ol>
            <p className="lobby__round-note">
              Difficulty adapts to the average rating of the four players.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
