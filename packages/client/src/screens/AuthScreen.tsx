import { useState } from "react";
import type { CSSProperties } from "react";

import { TOPIC_META, TOPIC_ORDER } from "../lib/quiz";
import { cn } from "../lib/format";
import { useGame } from "../state/GameContext";
import { ConnectionBadge } from "../components/ConnectionBadge";
import { Avatar } from "../components/Avatar";
import {
  LogoMark,
  LoaderIcon,
  SparkIcon,
  SwordsIcon,
  EyeIcon,
  EyeOffIcon,
} from "../components/Icons";

type Mode = "guest" | "login" | "signup";

const MODES: { id: Mode; label: string }[] = [
  { id: "guest", label: "Play as guest" },
  { id: "login", label: "Sign in" },
  { id: "signup", label: "Create account" },
];

export function AuthScreen() {
  const { authenticate, busy, authError, clearAuthError, status } = useGame();
  const [mode, setMode] = useState<Mode>("guest");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const submitting = busy === "auth";

  function selectMode(next: Mode) {
    setMode(next);
    setLocalError(null);
    clearAuthError();
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setLocalError(null);
    clearAuthError();

    if (mode === "guest") {
      const trimmed = name.trim();
      if (trimmed.length < 2) {
        setLocalError("Pick a name with at least 2 characters.");
        return;
      }
      authenticate({ name: trimmed });
      return;
    }

    if (!email.trim() || !password) {
      setLocalError("Enter your email and password.");
      return;
    }
    if (mode === "signup") {
      const trimmed = name.trim();
      if (trimmed.length < 2) {
        setLocalError("Pick a display name with at least 2 characters.");
        return;
      }
      if (password.length < 8) {
        setLocalError("Passwords need at least 8 characters.");
        return;
      }
      authenticate({ name: trimmed, email: email.trim(), password });
      return;
    }
    authenticate({ email: email.trim(), password });
  }

  const error = localError ?? authError;

  return (
    <main className="auth">
      <section className="auth__brand">
        <div className="auth__logo-row">
          <LogoMark size={54} />
          <div>
            <p className="eyebrow">Real-time multiplayer</p>
            <h2 className="auth__wordmark">Algo Arena</h2>
          </div>
        </div>

        <h1 className="auth__headline">
          Outthink.
          <br />
          Outpace.
          <br />
          <span>Outscore.</span>
        </h1>
        <p className="auth__lede">
          A live multiplayer tech quiz across DSA, databases, SQL, networks, operating systems, and
          agentic AI. Twenty questions, one deck, zero eliminations — speed and streaks decide it.
        </p>

        <div className="auth__rounds">
          {TOPIC_ORDER.map((topic) => {
            const meta = TOPIC_META[topic];
            return (
              <span
                key={topic}
                className="round-pill"
                style={{ "--accent": meta.accent } as CSSProperties}
              >
                <span className="round-pill__glyph">{meta.glyph}</span>
                {meta.short}
              </span>
            );
          })}
        </div>

        <div className="auth__proof">
          <div>
            <strong>Multiplayer</strong>
            <span>live quiz</span>
          </div>
          <div>
            <strong>20</strong>
            <span>questions</span>
          </div>
          <div>
            <strong>6</strong>
            <span>subjects</span>
          </div>
          <div>
            <strong>Elo</strong>
            <span>after every match</span>
          </div>
        </div>

        <div className="auth__float auth__float--one">
          <Avatar name="Ada Lovelace" size={30} />
          <span>
            <strong>Ada</strong>
            <small>+16 Elo</small>
          </span>
        </div>
        <div className="auth__float auth__float--two">
          <SparkIcon size={16} />
          <span>Hard deck loaded · 18s each</span>
        </div>
      </section>

      <section className="auth__panel">
        <div className="auth-card panel panel--glow">
          <div className="auth-card__head">
            <div>
              <p className="eyebrow">Ready when you are</p>
              <h2>Enter the arena</h2>
            </div>
            <ConnectionBadge compact />
          </div>

          <div className="segmented" role="tablist" aria-label="Authentication mode">
            {MODES.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={mode === item.id}
                className={cn("segmented__item", mode === item.id && "is-active")}
                onClick={() => selectMode(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <form className="auth-form" onSubmit={submit}>
            {mode !== "login" ? (
              <label className="field">
                <span>Display name</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={24}
                  placeholder={mode === "guest" ? "e.g. NightOwl" : "e.g. Ada Lovelace"}
                  autoComplete="nickname"
                  autoFocus
                />
              </label>
            ) : null}

            {mode !== "guest" ? (
              <>
                <label className="field">
                  <span>Email</span>
                  <input
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                  />
                </label>
                <label className="field">
                  <span>Password</span>
                  <div className="field__control">
                    <input
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      type={showPassword ? "text" : "password"}
                      autoComplete={mode === "signup" ? "new-password" : "current-password"}
                      placeholder={mode === "signup" ? "At least 8 characters" : "Your password"}
                      minLength={mode === "signup" ? 8 : undefined}
                    />
                    <button
                      type="button"
                      className="field__toggle"
                      onClick={() => setShowPassword((visible) => !visible)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      aria-pressed={showPassword}
                      title={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOffIcon size={17} /> : <EyeIcon size={17} />}
                    </button>
                  </div>
                </label>
              </>
            ) : null}

            {error ? <p className="form-error">{error}</p> : null}
            {status === "offline" ? (
              <p className="form-note">
                The arena server is offline right now. Submitting will retry the connection.
              </p>
            ) : null}

            <button
              className="button button--primary button--lg"
              type="submit"
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <LoaderIcon size={18} className="spin" /> Entering…
                </>
              ) : (
                <>
                  {mode === "guest"
                    ? "Play as guest"
                    : mode === "signup"
                      ? "Create account & play"
                      : "Sign in & play"}
                  <SwordsIcon size={18} />
                </>
              )}
            </button>
          </form>

          <p className="auth-card__fine">
            {mode === "guest"
              ? "Guests play at 1200 Elo and appear in match history, but ratings are only saved for accounts."
              : "Accounts keep your Elo, match history, and leaderboard rank."}
          </p>
        </div>

        <p className="auth__footer">No downloads. No installs. A few tabs and a room code.</p>
      </section>
    </main>
  );
}

export function BootScreen() {
  const { logout, status } = useGame();
  return (
    <main className="boot">
      <div className="boot__card">
        <LogoMark size={68} />
        <h1>Algo Arena</h1>
        <p>
          {status === "offline"
            ? "Trying to reach the arena server…"
            : "Restoring your session and warming up the board…"}
        </p>
        <span className="boot__loader">
          <LoaderIcon size={18} className="spin" />{" "}
          {status === "reconnecting" ? "Reconnecting" : "Connecting"}
        </span>
        <button className="button button--ghost button--sm" onClick={logout}>
          Use a different account
        </button>
      </div>
    </main>
  );
}
