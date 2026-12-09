"use client";

import type { FormEvent } from "react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, LoaderCircle, ShieldCheck } from "lucide-react";

import {
  AdminButton,
  AdminCard,
  AdminInput,
  AdminNotice,
} from "@/app/admin/dashboard/_components/AdminUI";

type ApiPayload = {
  status?: string;
  message?: string;
};

async function readPayload(response: Response): Promise<ApiPayload> {
  try {
    return (await response.json()) as ApiPayload;
  } catch {
    return { status: "error", message: "The server returned an invalid response." };
  }
}

export default function ChangePasswordClient() {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");

    if (newPassword.length < 8) {
      setError("Your new password must be at least 8 characters long.");
      return;
    }
    if (new TextEncoder().encode(newPassword).length > 72) {
      setError("Your new password must be 72 bytes or fewer.");
      return;
    }
    if (!/[0-9]/.test(newPassword)) {
      setError("Your new password must include at least one number.");
      return;
    }
    if (!/[^\p{L}\p{N}\s]/u.test(newPassword)) {
      setError("Your new password must include at least one special character.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("The new passwords do not match.");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/admin/admin/change_admin_password.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      });
      const payload = await readPayload(response);
      if (response.status === 401) {
        router.replace("/admin");
        router.refresh();
        return;
      }
      if (!response.ok || payload.status !== "success") {
        throw new Error(payload.message || "Unable to change your password.");
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setNotice(payload.message || "Your password has been changed.");
    } catch (changeError) {
      setError(
        changeError instanceof Error
          ? changeError.message
          : "Unable to change your password.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <AdminNotice message={notice} kind="success" />
      <div>
        <div className="flex items-center gap-3 text-[#003251]">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
            <KeyRound className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold">Change Password</h1>
            <p className="mt-1 text-sm text-slate-500">Update the password for your admin account.</p>
          </div>
        </div>
      </div>

      <AdminCard className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="p-5 sm:p-7">
          <div className="mb-6 flex gap-3 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#003251]" aria-hidden="true" />
            <p>Enter your current password to confirm it is you. Your admin session will stay signed in after the change.</p>
          </div>

          <form onSubmit={changePassword} className="space-y-5" noValidate>
            <div>
              <label htmlFor="admin-current-password" className="mb-2 block text-sm font-medium text-slate-700">
                Current password
              </label>
              <AdminInput
                id="admin-current-password"
                type="password"
                autoComplete="current-password"
                maxLength={128}
                required
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-[#003251]"
              />
            </div>

            <div>
              <label htmlFor="admin-new-password" className="mb-2 block text-sm font-medium text-slate-700">
                New password
              </label>
              <AdminInput
                id="admin-new-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                required
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-[#003251]"
                aria-describedby="admin-password-guidance"
              />
              <p id="admin-password-guidance" className="mt-2 text-xs text-slate-500">
                Use at least 8 characters, including one number and one special character. Maximum 72 bytes.
              </p>
            </div>

            <div>
              <label htmlFor="admin-confirm-password" className="mb-2 block text-sm font-medium text-slate-700">
                Confirm new password
              </label>
              <AdminInput
                id="admin-confirm-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                required
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-[#003251]"
              />
            </div>

            {error && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
                {error}
              </p>
            )}

            <div className="flex justify-end border-t border-slate-100 pt-5">
              <AdminButton
                type="submit"
                disabled={saving || !currentPassword || !newPassword || !confirmPassword}
                className="inline-flex min-w-44 items-center justify-center gap-2 rounded-lg bg-[#003251] px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                {saving ? "Updating password…" : "Update password"}
              </AdminButton>
            </div>
          </form>
        </div>
      </AdminCard>
    </div>
  );
}
