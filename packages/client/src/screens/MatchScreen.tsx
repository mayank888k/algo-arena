import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";

import type { PublicPlayer, PublicStanding } from "@algo-arena/shared";

import { useGame, useServerNow } from "../state/GameContext";
import { Avatar } from "../components/Avatar";
import { ConnectionBadge } from "../components/ConnectionBadge";
import { LiveFeed } from "../components/LiveFeed";
import { Modal } from "../components/Modal";
import {
  BoltIcon,
  CheckIcon,
  ClockIcon,
  CloseIcon,
  DoorIcon,
  FlameIcon,
  LogoMark,
  SparkIcon,
  TrophyIcon,
} from "../components/Icons";
import { DIFFICULTY_META, MATCH_DIFFICULTY_META, TOPIC_META } from "../lib/quiz";
import { cn, formatClock, formatDelta } from "../lib/format";

const OPTION_LETTERS = ["A", "B", "C", "D"];

function TimerRing({ remaining, total }: { remaining: number; total: number }) {
  const size = 62;
  const stroke = 6;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = total > 0 ? Math.max(0, Math.min(1, remaining / total)) : 0;
  const danger = remaining <= 4_000;
  return (
    <div className={cn("timer", danger && "is-danger")} title="Time remaining">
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

function Scoreboard({
  players,
  meId,
  answeredChoice,
}: {
  players: PublicPlayer[];
  meId: string;
  answeredChoice: number | null;
}) {
  const sorted = useMemo(
    () =>
      [...players].sort(
        (a, b) =>
          b.score - a.score || b.correctCount - a.correctCount || a.name.localeCompare(b.name),
      ),
    [players],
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
          const isMe = player.id === meId;
          return (
            <li
              key={player.id}
              className={cn(
                "score-row",
                isMe && "is-me",
                !player.connected && "is-offline",
                player.answered && "is-answered",
              )}
            >
              <span className="score-row__seat">{index + 1}</span>
              <Avatar name={player.name} size={34} guest={player.isGuest} />
              <div className="score-row__name">
                <strong>
                  {player.name}
                  {isMe ? <span className="you-tag">you</span> : null}
                </strong>
                <span className="score-row__sub">
                  <span className="correct-count">
                    <CheckIcon size={12} /> {player.correctCount}
                  </span>
                  {player.streak > 0 ? (
                    <span className="streak">
                      <FlameIcon size={12} /> {player.streak}
                    </span>
                  ) : null}
                  {player.id === meId && answeredChoice !== null ? (
                    <span className="offline-tag">locked</span>
                  ) : player.answered ? (
                    <span className="offline-tag">answered</span>
                  ) : null}
                  {!player.connected ? <span className="offline-tag">offline</span> : null}
                </span>
              </div>
              <div className="score-row__score">
                <strong>{Math.round(player.score)}</strong>
                <small>pts</small>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function CountdownStage({
  startsAt,
  now,
  players,
  meId,
  difficulty,
}: {
  startsAt: number;
  now: number;
  players: PublicPlayer[];
  meId: string;
  difficulty: string;
}) {
  const seconds = Math.max(0, Math.ceil((startsAt - now) / 1_000));
  return (
    <div className="countdown-stage" style={{ "--accent": "#8b7cff" } as CSSProperties}>
      <div className="countdown-stage__glow" aria-hidden="true" />
      <p className="eyebrow">
        <SparkIcon size={14} /> 20 questions · {difficulty}
      </p>
      <h1>Get ready to play.</h1>
      <p className="countdown-stage__tagline">
        Six subjects. Twenty questions. Answer fast — speed and streaks add points.
      </p>
      <div className={cn("countdown-ring", seconds === 0 && "is-go")}>
        <span>{seconds === 0 ? "GO" : seconds}</span>
        <small>{seconds === 0 ? "answer" : "get ready"}</small>
      </div>
      <div className="countdown-stage__players">
        {players.map((player) => (
          <span key={player.id} className={cn("countdown-player", player.id === meId && "is-me")}>
            <Avatar name={player.name} size={34} guest={player.isGuest} />
            {player.name}
          </span>
        ))}
      </div>
    </div>
  );
}

function optionState(
  index: number,
  correctIndex: number | null,
  selected: number | null,
): { className: string; marker: string | null } {
  if (correctIndex === null) {
    if (selected === null) return { className: "", marker: null };
    return {
      className: selected === index ? "is-selected" : "is-dim",
      marker: selected === index ? "locked in" : null,
    };
  }
  if (index === correctIndex) return { className: "is-correct", marker: "correct" };
  if (selected === index) return { className: "is-wrong", marker: "your pick" };
  return { className: "is-dim", marker: null };
}

function QuestionCard() {
  const { question, questionEnd, answeredChoice, answer } = useGame();
  const now = useServerNow(100);

  if (!question) {
    return (
      <div className="board-placeholder">
        <BoltIcon size={34} />
        <h3>{questionEnd ? "Answer revealed" : "Get ready"}</h3>
        <p>Waiting for the server to publish the next question.</p>
      </div>
    );
  }

  const remaining = Math.max(0, question.endsAt - now);
  const expired = remaining <= 0;
  const revealed = questionEnd !== null && questionEnd.questionId === question.questionId;
  const correctIndex = revealed ? questionEnd.correctIndex : null;
  const topic = TOPIC_META[question.topic];
  const difficulty = DIFFICULTY_META[question.difficulty];
  const disabled = revealed || expired || answeredChoice !== null;

  return (
    <div className="question-card" style={{ "--accent": topic.accent } as CSSProperties}>
      <header className="question-card__head">
        <div className="question-meta">
          <span className="question-topic">
            <span className="question-topic__glyph">{topic.glyph}</span>
            {topic.label}
          </span>
          <span className="badge badge--soft" style={{ color: difficulty.accent }}>
            {difficulty.label}
          </span>
          <span className="badge badge--soft">
            Question {question.questionIndex + 1} / {question.questionCount}
          </span>
        </div>
        <span className={cn("question-clock", expired && "is-expired")}>
          <ClockIcon size={14} /> {expired ? "time" : formatClock(remaining)}
        </span>
      </header>

      <h2 className="question-prompt">{question.prompt}</h2>

      <div className="option-list">
        {question.options.map((option, index) => {
          const state = optionState(index, correctIndex, answeredChoice);
          return (
            <button
              key={index}
              className={cn(
                "option",
                state.className,
                answeredChoice === index && !revealed && "is-picked",
              )}
              onClick={() => answer(question.questionId, index)}
              disabled={disabled}
              aria-pressed={answeredChoice === index}
            >
              <span className="option__letter">{OPTION_LETTERS[index]}</span>
              <span className="option__text">{option}</span>
              {state.marker ? <span className="option__marker">{state.marker}</span> : null}
            </button>
          );
        })}
      </div>

      {!revealed ? (
        <p className="question-hint">
          {answeredChoice !== null
            ? "Answer locked. Waiting for the other players or the timer…"
            : "Pick one answer. You cannot change it once it is locked."}
        </p>
      ) : null}
    </div>
  );
}

function RevealPanel({ standingList, now }: { standingList: PublicStanding[]; now: number }) {
  const { questionEnd, question, session, room } = useGame();
  if (!questionEnd) return null;
  const seconds = questionEnd.nextQuestionStartsAt
    ? Math.max(0, Math.ceil((questionEnd.nextQuestionStartsAt - now) / 1_000))
    : null;
  const correctText =
    question && question.questionId === questionEnd.questionId
      ? question.options[questionEnd.correctIndex]
      : null;
  const meId = session?.user.id;
  const nameFor = (playerId: string) =>
    room?.players.find((player) => player.id === playerId)?.name ?? "Player";

  return (
    <section className="reveal panel panel--glow">
      <div className="reveal__head">
        <div>
          <p className="eyebrow">
            <CheckIcon size={14} /> Answer revealed
          </p>
          <h2>
            {correctText
              ? `Correct: ${correctText}`
              : `Correct option: ${OPTION_LETTERS[questionEnd.correctIndex]}`}
          </h2>
        </div>
        <span className="reveal__next">
          {seconds === null ? (
            "Settling the match…"
          ) : (
            <>
              Next in <strong>{seconds}s</strong>
            </>
          )}
        </span>
      </div>

      <p className="reveal__explanation">{questionEnd.explanation}</p>

      <ul className="reveal__results">
        {questionEnd.results.map((result) => (
          <li
            key={result.playerId}
            className={cn("reveal-row", result.playerId === meId && "is-me")}
          >
            <Avatar name={nameFor(result.playerId)} size={28} />
            <span className="reveal-row__name">
              {nameFor(result.playerId)}
              {result.playerId === meId ? <span className="you-tag">you</span> : null}
            </span>
            <span className={cn("reveal-row__pick", result.correct ? "is-correct" : "is-wrong")}>
              {result.choiceIndex === null ? (
                "no answer"
              ) : (
                <>
                  {result.correct ? <CheckIcon size={13} /> : <CloseIcon size={13} />}
                  {OPTION_LETTERS[result.choiceIndex]}
                </>
              )}
            </span>
            <span className={cn("reveal-row__delta", result.scoreDelta > 0 && "is-up")}>
              {result.scoreDelta > 0 ? formatDelta(result.scoreDelta) : "0"}
            </span>
            <span className="reveal-row__total">{Math.round(result.score)}</span>
          </li>
        ))}
      </ul>

      <ol className="reveal__standings" aria-label="Standings">
        {standingList.map((standing) => (
          <li key={standing.playerId}>
            <span className={`round-end__place is-${standing.placement}`}>
              {standing.placement}
            </span>
            <span>{standing.name}</span>
            <small>{standing.correctCount} correct</small>
            <strong>{Math.round(standing.score)}</strong>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function MatchScreen() {
  const {
    room,
    session,
    countdown,
    question,
    questionEnd,
    answeredChoice,
    matchEnd,
    leaveRoom,
    status,
  } = useGame();
  const now = useServerNow(100);
  const [leaveOpen, setLeaveOpen] = useState(false);

  useEffect(() => {
    setLeaveOpen(false);
  }, [room?.phase]);

  if (!room || !session) return null;
  const meId = session.user.id;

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

  const currentIndex = question?.questionIndex ?? questionEnd?.questionIndex ?? room.questionIndex;
  const total = question?.questionCount ?? 20;
  const difficultyLabel = MATCH_DIFFICULTY_META[room.difficulty]?.label ?? room.difficulty;
  const remaining = question ? Math.max(0, question.endsAt - now) : 0;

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

        <div className="round-pips" aria-label="Question progress">
          {Array.from({ length: total }, (_, index) => (
            <span
              key={index}
              className={cn(
                "round-pip",
                index < currentIndex && "is-done",
                index === currentIndex && "is-active",
              )}
            />
          ))}
        </div>

        <div className="match-topbar__right">
          <ConnectionBadge compact />
          <div className="match-round-label">
            <span className="eyebrow">{room.phase === "playing" ? "Question" : room.phase}</span>
            <strong>
              {Math.min(total, currentIndex + 1)}/{total}
            </strong>
          </div>
          {question && remaining > 0 ? (
            <TimerRing remaining={remaining} total={question.timeLimitMs} />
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

      {countdown && !question ? (
        <CountdownStage
          startsAt={countdown.startsAt}
          now={now}
          players={room.players}
          meId={meId}
          difficulty={difficultyLabel}
        />
      ) : (
        <div className="match-layout">
          <section className="match-main">
            <div className="match-main__head">
              <div>
                <span className="round-kind" style={{ color: "#8b7cff" }}>
                  <SparkIcon size={14} /> {difficultyLabel} deck
                </span>
                <h2>
                  {room.phase === "reveal"
                    ? "Review the answer"
                    : "Answer before the clock runs out"}
                </h2>
              </div>
              <div className="match-main__meta">
                <span className="badge badge--soft">
                  <TrophyIcon size={13} /> {room.players.length} players
                </span>
                <span className="badge badge--soft">
                  <ClockIcon size={13} /> {difficultyLabel}
                </span>
              </div>
            </div>

            <div className={cn("match-board", "panel", questionEnd && "match-board--reveal")}>
              {questionEnd ? (
                <>
                  <QuestionCard />
                  <RevealPanel standingList={questionEnd.standings} now={now} />
                </>
              ) : (
                <QuestionCard />
              )}
            </div>
          </section>

          <aside className="match-side">
            <Scoreboard players={room.players} meId={meId} answeredChoice={answeredChoice} />
            <LiveFeed />
          </aside>
        </div>
      )}

      <Modal
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title="Leave this match?"
        subtitle="A started match cannot continue with an empty seat. Leaving ends it for everyone."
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
