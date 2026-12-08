import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";

import type { PublicPlayer, SabotageType } from "@algo-arena/shared";

import { useGame, useServerNow } from "../state/GameContext";
import type { ActiveEffect, PlayerScore, ScoreFlash } from "../state/GameContext";
import { Avatar } from "../components/Avatar";
import { ConnectionBadge } from "../components/ConnectionBadge";
import { LiveFeed } from "../components/LiveFeed";
import { Modal } from "../components/Modal";
import {
  ArrowRightIcon,
  BoltIcon,
  BugIcon,
  CheckIcon,
  ClockIcon,
  CloseIcon,
  DoorIcon,
  FlameIcon,
  HeartIcon,
  LogoMark,
  ShieldIcon,
  SparkIcon,
} from "../components/Icons";
import { RoundView } from "../rounds/RoundView";
import { ROUND_META, SABOTAGE_META, SABOTAGE_ORDER, roundFromIndex } from "../lib/game";
import { cn, formatClock, formatDelta, formatSeconds } from "../lib/format";

function TimerRing({
  remaining,
  total,
  roundIndex,
}: {
  remaining: number;
  total: number;
  roundIndex: number;
}) {
  const size = 62;
  const stroke = 6;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = total > 0 ? Math.max(0, Math.min(1, remaining / total)) : 0;
  const danger = remaining <= 10_000;
  return (
    <div className={cn("timer", danger && "is-danger")} title={`Round ${roundIndex + 1}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          className="timer__track"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          className="timer__progress"
          strokeWidth={stroke}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <span className="timer__value">{formatClock(remaining)}</span>
    </div>
  );
}

function Lives({ lives }: { lives: number }) {
  return (
    <span className="lives" aria-label={`${lives} lives remaining`}>
      {Array.from({ length: 3 }, (_, index) => (
        <HeartIcon key={index} size={14} className={index < lives ? "is-alive" : "is-lost"} />
      ))}
    </span>
  );
}

function Scoreboard({
  players,
  meId,
  scores,
  placements,
  flash,
}: {
  players: PublicPlayer[];
  meId: string;
  scores: Record<string, PlayerScore>;
  placements: Map<string, number>;
  flash: ScoreFlash | null;
}) {
  const sorted = useMemo(
    () =>
      [...players].sort(
        (a, b) =>
          (scores[b.id]?.score ?? b.score) - (scores[a.id]?.score ?? a.score) ||
          a.name.localeCompare(b.name),
      ),
    [players, scores],
  );

  return (
    <section className="panel scoreboard">
      <header className="panel__head">
        <span className="panel__title">
          <BoltIcon size={16} /> Arena
        </span>
        <span className="muted">live scores</span>
      </header>
      <ol className="scoreboard__list">
        {sorted.map((player, index) => {
          const score = scores[player.id]?.score ?? player.score;
          const roundScore = scores[player.id]?.roundScore ?? 0;
          const streak = scores[player.id]?.streak ?? player.streak;
          const placement = placements.get(player.id);
          const isMe = player.id === meId;
          const eliminated = player.lives <= 0;
          return (
            <li
              key={player.id}
              className={cn(
                "score-row",
                isMe && "is-me",
                eliminated && "is-eliminated",
                !player.connected && "is-offline",
              )}
            >
              <span className={cn("score-row__seat", placement ? `is-${placement}` : false)}>
                {placement ?? index + 1}
              </span>
              <Avatar name={player.name} size={34} guest={player.isGuest} />
              <div className="score-row__name">
                <strong>
                  {player.name}
                  {isMe ? <span className="you-tag">you</span> : null}
                </strong>
                <span className="score-row__sub">
                  <Lives lives={player.lives} />
                  {streak > 0 ? (
                    <span className="streak">
                      <FlameIcon size={12} /> {streak}
                    </span>
                  ) : null}
                  {!player.connected ? <span className="offline-tag">offline</span> : null}
                </span>
              </div>
              <div className="score-row__score">
                <strong>{Math.round(score)}</strong>
                <small>{Math.round(roundScore)} round</small>
              </div>
              {flash?.playerId === player.id ? (
                <span className={cn("score-float", flash.delta >= 0 ? "is-up" : "is-down")}>
                  {formatDelta(flash.delta)}
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function SabotagePanel({
  players,
  meId,
  used,
  disabled,
}: {
  players: PublicPlayer[];
  meId: string;
  used: boolean;
  disabled: boolean;
}) {
  const { useSabotage } = useGame();
  const targets = useMemo(
    () => players.filter((player) => player.id !== meId && player.lives > 0),
    [players, meId],
  );
  const [type, setType] = useState<SabotageType>("fogOfWar");
  const [targetId, setTargetId] = useState<string>(targets[0]?.id ?? "");
  const [sending, setSending] = useState(false);
  const sendTimer = useRef<number | null>(null);

  useEffect(() => {
    setTargetId((current) =>
      targets.some((player) => player.id === current) ? current : (targets[0]?.id ?? ""),
    );
  }, [targets]);

  useEffect(() => {
    if (used) setSending(false);
  }, [used]);

  useEffect(
    () => () => {
      if (sendTimer.current !== null) window.clearTimeout(sendTimer.current);
    },
    [],
  );

  function deploy() {
    if (!targetId || used || disabled || sending) return;
    setSending(true);
    useSabotage(type, targetId);
    sendTimer.current = window.setTimeout(() => setSending(false), 4_000);
  }

  return (
    <section className={cn("panel sabotage", used && "is-used")}>
      <header className="panel__head">
        <span className="panel__title">
          <BugIcon size={16} /> Sabotage
        </span>
        <span className="badge badge--soft">{used ? "spent" : "1 per round"}</span>
      </header>

      {used ? (
        <div className="sabotage__spent">
          <CheckIcon size={22} />
          <div>
            <strong>Sabotage deployed</strong>
            <p>One per round. Next round you get another.</p>
          </div>
        </div>
      ) : (
        <>
          <div className="sabotage__types">
            {SABOTAGE_ORDER.map((option) => {
              const meta = SABOTAGE_META[option];
              return (
                <button
                  key={option}
                  className={cn("sabotage-type", type === option && "is-active")}
                  onClick={() => setType(option)}
                  style={{ "--accent": meta.accent } as CSSProperties}
                  disabled={disabled || sending}
                  title={meta.description}
                >
                  <span>{meta.glyph}</span>
                  <strong>{meta.short}</strong>
                  <small>{meta.duration}</small>
                </button>
              );
            })}
          </div>
          <p className="sabotage__desc">{SABOTAGE_META[type].description}</p>
          <div className="sabotage__targets">
            <span className="eyebrow">Target</span>
            <div>
              {targets.length === 0 ? (
                <span className="muted">No valid targets.</span>
              ) : (
                targets.map((player) => (
                  <button
                    key={player.id}
                    className={cn("target-chip", targetId === player.id && "is-active")}
                    onClick={() => setTargetId(player.id)}
                    disabled={disabled || sending}
                  >
                    <Avatar name={player.name} size={22} guest={player.isGuest} />
                    {player.name}
                  </button>
                ))
              )}
            </div>
          </div>
          <button
            className="button button--danger button--sm sabotage__deploy"
            onClick={deploy}
            disabled={disabled || sending || !targetId || targets.length === 0}
          >
            {sending ? "Deploying…" : `Deploy ${SABOTAGE_META[type].label}`}
            <ArrowRightIcon size={15} />
          </button>
        </>
      )}
    </section>
  );
}

function EffectsPanel({ effects, now }: { effects: ActiveEffect[]; now: number }) {
  const active = effects.filter((effect) => effect.endsAt > now);
  if (active.length === 0) return null;

  return (
    <section className="panel effects">
      <header className="panel__head">
        <span className="panel__title">
          <ShieldIcon size={16} /> On you
        </span>
      </header>
      <ul>
        {active.map((effect) => {
          const meta = SABOTAGE_META[effect.type];
          const seconds = formatSeconds(effect.endsAt - now);
          return (
            <li
              key={`${effect.type}-${effect.endsAt}`}
              style={{ "--accent": meta.accent } as CSSProperties}
            >
              <span className="effects__glyph">{meta.glyph}</span>
              <span>
                <strong>{meta.label}</strong>
                <small>{meta.description}</small>
              </span>
              {effect.type === "memoryLeak" ? null : <b>{seconds}s</b>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function CountdownStage({
  roundIndex,
  startsAt,
  now,
  players,
  meId,
}: {
  roundIndex: number;
  startsAt: number;
  now: number;
  players: PublicPlayer[];
  meId: string;
}) {
  const meta = ROUND_META[roundFromIndex(roundIndex)];
  const seconds = Math.max(0, Math.ceil((startsAt - now) / 1_000));
  return (
    <div className="countdown-stage" style={{ "--accent": meta.accent } as CSSProperties}>
      <div className="countdown-stage__glow" aria-hidden="true" />
      <p className="eyebrow">
        <SparkIcon size={14} /> Round {roundIndex + 1} of 5
      </p>
      <h1>{meta.label}</h1>
      <p className="countdown-stage__tagline">{meta.tagline}</p>
      <div className={cn("countdown-ring", seconds === 0 && "is-go")}>
        <span>{seconds === 0 ? "GO" : seconds}</span>
        <small>{seconds === 0 ? "solve" : "get ready"}</small>
      </div>
      <div className="countdown-stage__players">
        {players.map((player) => (
          <span key={player.id} className={cn("countdown-player", player.id === meId && "is-me")}>
            <Avatar name={player.name} size={34} guest={player.isGuest} />
            {player.name}
          </span>
        ))}
      </div>
      <div className="countdown-stage__skill">
        <ClockIcon size={15} /> {meta.skill}
      </div>
    </div>
  );
}

function RoundEndOverlay({
  roundIndex,
  standings,
  nextStartsAt,
  now,
}: {
  roundIndex: number;
  standings: { playerId: string; name: string; score: number; placement: number }[];
  nextStartsAt: number | null;
  now: number;
}) {
  const meta = ROUND_META[roundFromIndex(roundIndex)];
  const seconds = nextStartsAt ? Math.max(0, Math.ceil((nextStartsAt - now) / 1_000)) : null;
  return (
    <div className="round-end" style={{ "--accent": meta.accent } as CSSProperties}>
      <div className="round-end__card panel panel--glow">
        <p className="eyebrow">Round {roundIndex + 1} complete</p>
        <h2>{meta.label}</h2>
        <ol className="round-end__standings">
          {standings.map((entry) => (
            <li key={entry.playerId}>
              <span className={`round-end__place is-${entry.placement}`}>{entry.placement}</span>
              <span>{entry.name}</span>
              <strong>{Math.round(entry.score)}</strong>
            </li>
          ))}
        </ol>
        <p className="round-end__next">
          {seconds === null ? (
            "Settling the match…"
          ) : (
            <>
              Next round in <strong>{seconds}s</strong>
            </>
          )}
        </p>
      </div>
    </div>
  );
}

export function MatchScreen() {
  const {
    room,
    session,
    round,
    countdown,
    scores,
    roundEnd,
    matchEnd,
    effects,
    sabotageUsed,
    moveFeedback,
    scoreFlash,
    submitMove,
    leaveRoom,
    status,
  } = useGame();
  const now = useServerNow(100);
  const [leaveOpen, setLeaveOpen] = useState(false);

  if (!room || !session) return null;
  const self = room.players.find((player) => player.id === session.user.id) ?? null;
  const meId = session.user.id;

  const placements = new Map<string, number>();
  for (const standing of roundEnd?.standings ?? [])
    placements.set(standing.playerId, standing.placement);

  const remaining = round ? Math.max(0, round.endsAt - now) : 0;
  const playing = room.phase === "playing";
  const selfAlive = (self?.lives ?? 0) > 0;
  const inputDisabled = !playing || remaining <= 0 || !selfAlive;
  const meta = round
    ? ROUND_META[round.kind]
    : ROUND_META[roundFromIndex(countdown?.roundIndex ?? 0)];

  if (room.phase === "matchEnd" && !matchEnd) {
    return (
      <main className="app-page match-page">
        <div className="settling">
          <LogoMark size={64} />
          <h1>Settling the arena…</h1>
          <p>Ratings, placement, and the leaderboard are being written.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="app-page match-page">
      {status !== "online" ? (
        <div className="status-banner status-banner--match">
          <span className={cn("status-banner__dot", `status-banner__dot--${status}`)} />
          {status === "reconnecting" ? "Reconnecting — your seat is held for 30s." : "Connecting…"}
        </div>
      ) : null}

      <header className="match-topbar">
        <div className="match-topbar__brand">
          <LogoMark size={32} />
          <span>
            <strong>Algo Arena</strong>
            <small>room {room.code}</small>
          </span>
        </div>

        <div className="round-pips" aria-label="Round progress">
          {Array.from({ length: 5 }, (_, index) => {
            const current = round?.roundIndex ?? countdown?.roundIndex ?? room.round?.index ?? 0;
            return (
              <span
                key={index}
                className={cn(
                  "round-pip",
                  index < current && "is-done",
                  index === current && "is-active",
                )}
                style={{ "--accent": ROUND_META[roundFromIndex(index)].accent } as CSSProperties}
              />
            );
          })}
        </div>

        <div className="match-topbar__right">
          <ConnectionBadge compact />
          <div className="match-round-label">
            <span className="eyebrow">{playing ? "Round" : room.phase}</span>
            <strong>{round ? round.roundIndex + 1 : (countdown?.roundIndex ?? 0) + 1}/5</strong>
          </div>
          {round ? (
            <TimerRing
              remaining={remaining}
              total={round.timeLimitMs}
              roundIndex={round.roundIndex}
            />
          ) : null}
          <button
            className="icon-button"
            onClick={() => setLeaveOpen(true)}
            title="Leave match"
            aria-label="Leave match"
          >
            <DoorIcon size={18} />
          </button>
        </div>
      </header>

      {countdown && !round ? (
        <CountdownStage
          roundIndex={countdown.roundIndex}
          startsAt={countdown.startsAt}
          now={now}
          players={room.players}
          meId={meId}
        />
      ) : (
        <div className="match-layout">
          <section className="match-main">
            <div className="match-main__head">
              <div>
                <span className="round-kind" style={{ color: meta.accent }}>
                  {meta.glyph} {meta.label}
                </span>
                <h2>
                  {round
                    ? `${meta.skill} · difficulty ${round.roundIndex + 1}`
                    : "Waiting for the next round"}
                </h2>
              </div>
              <div className="match-main__meta">
                <span className="badge badge--soft">
                  <ClockIcon size={13} /> {formatClock(remaining)}
                </span>
                {self ? (
                  <span className={cn("badge", selfAlive ? "badge--soft" : "badge--danger")}>
                    <HeartIcon size={13} /> {self.lives} lives
                  </span>
                ) : null}
              </div>
            </div>

            <div className="match-board panel">
              {round && remaining > 0 ? (
                <RoundView
                  round={round}
                  onMove={submitMove}
                  disabled={inputDisabled}
                  effects={effects}
                  serverNow={now}
                />
              ) : (
                <div className="board-placeholder">
                  <BoltIcon size={34} />
                  <h3>{room.phase === "roundEnd" ? "Round complete" : "Get ready"}</h3>
                  <p>
                    {room.phase === "roundEnd"
                      ? "Standings are locked. The next round starts shortly."
                      : "Waiting for the server to start the round."}
                  </p>
                </div>
              )}
            </div>

            <div className={cn("feedback", moveFeedback?.message.ok ? "is-ok" : "is-error")}>
              {moveFeedback ? (
                <>
                  <span className="feedback__icon">
                    {moveFeedback.message.ok ? <CheckIcon size={18} /> : <CloseIcon size={18} />}
                  </span>
                  <div>
                    <strong>
                      {moveFeedback.message.ok
                        ? (moveFeedback.message.reason ?? "Move accepted")
                        : (moveFeedback.message.reason ?? "Invalid move")}
                    </strong>
                    <p>{moveFeedback.message.explanation ?? "Keep going."}</p>
                  </div>
                  {moveFeedback.message.scoreDelta !== undefined ? (
                    <span
                      className={cn(
                        "feedback__delta",
                        moveFeedback.message.scoreDelta >= 0 ? "is-up" : "is-down",
                      )}
                    >
                      {formatDelta(moveFeedback.message.scoreDelta)}
                    </span>
                  ) : null}
                </>
              ) : (
                <>
                  <span className="feedback__icon is-idle">
                    <SparkIcon size={18} />
                  </span>
                  <div>
                    <strong>Make your move</strong>
                    <p>
                      Correct moves build a streak. Wrong moves cost a life and reset the streak.
                    </p>
                  </div>
                  <span className="feedback__time">{formatClock(remaining)}</span>
                </>
              )}
            </div>
          </section>

          <aside className="match-side">
            <Scoreboard
              players={room.players}
              meId={meId}
              scores={scores}
              placements={placements}
              flash={scoreFlash}
            />
            <EffectsPanel effects={effects} now={now} />
            <SabotagePanel
              players={room.players}
              meId={meId}
              used={sabotageUsed}
              disabled={!playing || !selfAlive || remaining <= 0}
            />
            <LiveFeed />
          </aside>
        </div>
      )}

      {roundEnd ? (
        <RoundEndOverlay
          roundIndex={roundEnd.roundIndex}
          standings={roundEnd.standings}
          nextStartsAt={roundEnd.nextRoundStartsAt}
          now={now}
        />
      ) : null}

      <Modal
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title="Leave this match?"
        subtitle="A four-player match cannot continue with an empty seat. Leaving ends it for everyone."
      >
        <div className="modal-actions">
          <button className="button button--ghost" onClick={() => setLeaveOpen(false)}>
            Stay
          </button>
          <button
            className="button button--danger"
            onClick={() => {
              setLeaveOpen(false);
              leaveRoom();
            }}
          >
            <DoorIcon size={17} /> Leave match
          </button>
        </div>
      </Modal>
    </main>
  );
}
