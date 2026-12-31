import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, Ticket } from "lucide-react";
import { Button } from "../components/ui";
import { useApp } from "../context/AppContext";
import { api } from "../lib/api";

export function AuthPage({ mode }: { mode: "login" | "register" }) {
  const { signIn, notify, notifyError } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from ?? "/";

  const [forgot, setForgot] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function submitAuth(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const user = await signIn(email, password, mode === "register", fullName);
      notify("success", `Welcome, ${user.fullName}.`);
      navigate(redirectTo, { replace: true });
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  }

  async function requestReset(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api<{ data: { devResetToken?: string } }>("/auth/password/forgot", {
        body: { email },
      });
      if (res.data.devResetToken) {
        setResetToken(res.data.devResetToken);
        notify("info", "Development reset token is ready below.");
      } else {
        notify("success", "If the account exists, reset instructions are being delivered.");
      }
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  }

  async function finishReset(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/auth/password/reset", { body: { token: resetToken, newPassword } });
      setForgot(false);
      setResetToken("");
      setNewPassword("");
      notify("success", "Password reset complete. Sign in below.");
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    "w-full rounded-xl border border-[#292929] bg-[#242424] px-4 py-3 text-sm text-white placeholder-[#A0A0A0] outline-none focus:border-[#FF171F]";

  return (
    <div className="flex min-h-screen flex-col bg-[#080808] px-4 py-6 text-white">
      <div className="mx-auto flex w-full max-w-md items-center justify-between">
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label="Go back"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-[#292929] bg-[#191919] text-white"
        >
          <ArrowLeft className="h-[18px] w-[18px]" />
        </button>
        <Link to="/" className="flex items-center gap-2 text-sm font-extrabold tracking-wide text-white">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#FF171F]">
            <Ticket className="h-3.5 w-3.5" />
          </span>
          EVENZA
        </Link>
        <span className="w-10" />
      </div>

      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-8">
        <div className="rounded-3xl border border-[#292929] bg-[#191919] p-6 sm:p-8">
          <h1 className="text-2xl font-bold tracking-tight text-white">
            {forgot ? "Reset Password" : mode === "login" ? "Welcome back" : "Create Account"}
          </h1>
          <p className="mt-1.5 text-sm text-[#A0A0A0]">
            {forgot
              ? "Request a single-use token to reset your password."
              : mode === "login"
                ? "Sign in to reserve seats and access your QR tickets."
                : "Join EVENZA to book events and keep your tickets handy."}
          </p>

          {forgot ? (
            <div className="mt-6 space-y-4">
              <form onSubmit={(e) => void requestReset(e)} className="space-y-3">
                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="Email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                />
                <Button type="submit" size="lg" className="w-full" disabled={busy}>
                  Request Reset Token
                </Button>
              </form>
              {resetToken && (
                <form onSubmit={(e) => void finishReset(e)} className="space-y-3 border-t border-[#292929] pt-4">
                  <input
                    required
                    placeholder="Development reset token"
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    className={inputClass}
                  />
                  <input
                    type="password"
                    minLength={10}
                    maxLength={128}
                    required
                    placeholder="New password (min 10 chars)"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className={inputClass}
                  />
                  <Button type="submit" size="lg" className="w-full" disabled={busy}>
                    Set New Password
                  </Button>
                </form>
              )}
              <button
                type="button"
                onClick={() => setForgot(false)}
                className="block w-full text-center text-xs font-medium text-[#FF171F] hover:text-[#ff4b52]"
              >
                Back to sign in
              </button>
            </div>
          ) : (
            <>
              <form onSubmit={(e) => void submitAuth(e)} className="mt-6 space-y-3.5">
                {mode === "register" && (
                  <label className="block space-y-1.5 text-xs text-[#A0A0A0]">
                    <span>Full name</span>
                    <input
                      autoComplete="name"
                      required
                      maxLength={120}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Your name"
                      className={inputClass}
                    />
                  </label>
                )}

                <label className="block space-y-1.5 text-xs text-[#A0A0A0]">
                  <span>Email</span>
                  <input
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={320}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className={inputClass}
                  />
                </label>

                <label className="block space-y-1.5 text-xs text-[#A0A0A0]">
                  <span>Password</span>
                  <input
                    type="password"
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    required
                    minLength={10}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 10 characters"
                    className={inputClass}
                  />
                </label>

                {mode === "login" && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setForgot(true)}
                      className="text-xs font-medium text-[#FF171F] hover:text-[#ff4b52]"
                    >
                      Forgot password?
                    </button>
                  </div>
                )}

                <Button type="submit" size="lg" className="mt-2 w-full" disabled={busy}>
                  {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create Account"}
                </Button>
              </form>

              <p className="mt-6 text-center text-xs text-[#A0A0A0]">
                {mode === "login" ? "New to EVENZA? " : "Already have an account? "}
                <Link
                  to={mode === "login" ? "/register" : "/login"}
                  state={{ from: redirectTo }}
                  className="font-semibold text-[#FF171F] hover:text-[#ff4b52]"
                >
                  {mode === "login" ? "Create an account" : "Sign in"}
                </Link>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
