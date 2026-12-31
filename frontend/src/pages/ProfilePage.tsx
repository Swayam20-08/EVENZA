import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bookmark, ChevronRight, LogOut, ShieldCheck, Ticket, User as UserIcon } from "lucide-react";
import { Layout } from "../components/Layout";
import { Button, LoadingState } from "../components/ui";
import { useApp } from "../context/AppContext";
import { api } from "../lib/api";
import { getInitials } from "../lib/format";

export function ProfilePage() {
  const { user, authReady, setUser, signOut, bookmarks, notify, notifyError } = useApp();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(user?.fullName ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetEmail, setResetEmail] = useState(user?.email ?? "");
  const [resetToken, setResetToken] = useState("");
  const [resetNewPassword, setResetNewPassword] = useState("");
  const [busy, setBusy] = useState(false);

  if (!authReady) {
    return (
      <Layout>
        <LoadingState />
      </Layout>
    );
  }

  if (!user) {
    return (
      <Layout>
        <div className="mx-auto max-w-md space-y-6 py-8 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-[#292929] bg-[#191919] text-[#FF171F]">
            <UserIcon className="h-7 w-7" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold text-white">Your Profile</h1>
            <p className="text-sm text-[#A0A0A0]">Sign in to manage bookings, signed QR tickets, and account settings.</p>
          </div>
          <div className="flex flex-col gap-3">
            <Link to="/login">
              <Button size="lg" className="w-full">
                Sign in
              </Button>
            </Link>
            <Link to="/register">
              <Button variant="secondary" size="lg" className="w-full">
                Create account
              </Button>
            </Link>
          </div>
          <Link
            to="/bookings?tab=saved"
            className="flex items-center justify-between rounded-2xl border border-[#292929] bg-[#191919] p-4 text-left hover:border-[#3d3d3d]"
          >
            <span className="inline-flex items-center gap-3 text-sm font-medium text-white">
              <Bookmark className="h-4 w-4 text-[#FF171F]" />
              Saved Events ({bookmarks.length})
            </span>
            <ChevronRight className="h-4 w-4 text-[#A0A0A0]" />
          </Link>
        </div>
      </Layout>
    );
  }

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api<{ data: { user: typeof user } }>("/users/me", {
        method: "PATCH",
        body: { fullName },
      });
      if (res.data.user && user) setUser({ ...user, ...res.data.user });
      notify("success", "Profile updated.");
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/auth/password/change", { body: { currentPassword, newPassword } });
      setCurrentPassword("");
      setNewPassword("");
      await signOut();
      notify("success", "Password changed. Sign in again with your new password.");
      navigate("/login");
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  }

  async function requestReset(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await api<{ data: { devResetToken?: string } }>("/auth/password/forgot", {
        body: { email: resetEmail },
      });
      if (res.data.devResetToken) {
        setResetToken(res.data.devResetToken);
        notify("info", "Development reset token is ready below.");
      } else {
        notify("success", "If the account exists, reset instructions are being delivered.");
      }
    } catch (error) {
      notifyError(error);
    }
  }

  async function applyReset(e: FormEvent) {
    e.preventDefault();
    try {
      await api("/auth/password/reset", { body: { token: resetToken, newPassword: resetNewPassword } });
      setResetToken("");
      setResetNewPassword("");
      notify("success", "Password reset complete.");
    } catch (error) {
      notifyError(error);
    }
  }

  async function handleSignOut() {
    await signOut();
    notify("success", "You are signed out.");
    navigate("/");
  }

  const inputClass =
    "w-full rounded-xl border border-[#292929] bg-[#242424] px-3.5 py-2.5 text-sm text-white placeholder-[#A0A0A0] outline-none focus:border-[#FF171F]";

  return (
    <Layout>
      <div className="mx-auto max-w-4xl space-y-6">
        {/* User summary card */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#292929] bg-[#191919] p-5">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#FF171F] text-lg font-bold text-white">
              {getInitials(user.fullName)}
            </div>
            <div>
              <h1 className="text-lg font-bold text-white md:text-xl">{user.fullName}</h1>
              <p className="text-xs text-[#A0A0A0]">{user.email}</p>
              <span className="mt-1 inline-block rounded-full bg-[#242424] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#FF171F]">
                {user.role}
              </span>
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={() => void handleSignOut()}>
            <LogOut className="h-4 w-4" />
            Sign out
          </Button>
        </section>

        {/* Quick links */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Link
            to="/bookings"
            className="flex items-center justify-between rounded-2xl border border-[#292929] bg-[#191919] p-4 transition-colors hover:border-[#3d3d3d]"
          >
            <span className="inline-flex items-center gap-2.5 text-sm font-medium text-white">
              <Ticket className="h-4 w-4 text-[#FF171F]" />
              My Bookings
            </span>
            <ChevronRight className="h-4 w-4 text-[#A0A0A0]" />
          </Link>
          <Link
            to="/tickets"
            className="flex items-center justify-between rounded-2xl border border-[#292929] bg-[#191919] p-4 transition-colors hover:border-[#3d3d3d]"
          >
            <span className="inline-flex items-center gap-2.5 text-sm font-medium text-white">
              <Ticket className="h-4 w-4 text-[#FF171F]" />
              My Tickets
            </span>
            <ChevronRight className="h-4 w-4 text-[#A0A0A0]" />
          </Link>
          {user.role === "ADMIN" ? (
            <Link
              to="/admin"
              className="flex items-center justify-between rounded-2xl border border-[#FF171F]/30 bg-[#191919] p-4 transition-colors hover:border-[#FF171F]"
            >
              <span className="inline-flex items-center gap-2.5 text-sm font-medium text-white">
                <ShieldCheck className="h-4 w-4 text-[#FF171F]" />
                Admin Console
              </span>
              <ChevronRight className="h-4 w-4 text-[#FF171F]" />
            </Link>
          ) : (
            <Link
              to="/bookings?tab=saved"
              className="flex items-center justify-between rounded-2xl border border-[#292929] bg-[#191919] p-4 transition-colors hover:border-[#3d3d3d]"
            >
              <span className="inline-flex items-center gap-2.5 text-sm font-medium text-white">
                <Bookmark className="h-4 w-4 text-[#FF171F]" />
                Saved ({bookmarks.length})
              </span>
              <ChevronRight className="h-4 w-4 text-[#A0A0A0]" />
            </Link>
          )}
        </section>

        {/* Settings forms */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <form onSubmit={(e) => void saveProfile(e)} className="space-y-4 rounded-2xl border border-[#292929] bg-[#191919] p-5">
            <h2 className="text-base font-semibold text-white">Profile Details</h2>
            <label className="block space-y-1.5 text-xs text-[#A0A0A0]">
              <span>Full name</span>
              <input
                value={fullName}
                maxLength={120}
                required
                onChange={(e) => setFullName(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block space-y-1.5 text-xs text-[#A0A0A0]">
              <span>Email address</span>
              <input value={user.email} disabled className={`${inputClass} opacity-60`} />
            </label>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save Changes"}
            </Button>
          </form>

          <form onSubmit={(e) => void changePassword(e)} className="space-y-4 rounded-2xl border border-[#292929] bg-[#191919] p-5">
            <h2 className="text-base font-semibold text-white">Change Password</h2>
            <label className="block space-y-1.5 text-xs text-[#A0A0A0]">
              <span>Current password</span>
              <input
                type="password"
                minLength={1}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block space-y-1.5 text-xs text-[#A0A0A0]">
              <span>New password (min 10 chars)</span>
              <input
                type="password"
                minLength={10}
                maxLength={128}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className={inputClass}
              />
            </label>
            <Button type="submit" disabled={busy}>
              Update Password
            </Button>
          </form>
        </div>

        {/* Reset access */}
        <section className="space-y-4 rounded-2xl border border-[#292929] bg-[#191919] p-5">
          <div>
            <h2 className="text-base font-semibold text-white">Reset Access</h2>
            <p className="mt-0.5 text-xs text-[#A0A0A0]">
              Request a single-use password reset token (development shows the token below).
            </p>
          </div>
          <form onSubmit={(e) => void requestReset(e)} className="flex flex-col gap-3 sm:flex-row">
            <input
              type="email"
              required
              value={resetEmail}
              onChange={(e) => setResetEmail(e.target.value)}
              className={`${inputClass} sm:flex-1`}
              placeholder="you@example.com"
            />
            <Button variant="secondary" type="submit">
              Request Token
            </Button>
          </form>
          {resetToken && (
            <form onSubmit={(e) => void applyReset(e)} className="space-y-3 border-t border-[#292929] pt-4">
              <input
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                className={inputClass}
                placeholder="Reset token"
              />
              <input
                type="password"
                minLength={10}
                maxLength={128}
                required
                value={resetNewPassword}
                onChange={(e) => setResetNewPassword(e.target.value)}
                className={inputClass}
                placeholder="New password"
              />
              <Button type="submit">Set New Password</Button>
            </form>
          )}
        </section>
      </div>
    </Layout>
  );
}
