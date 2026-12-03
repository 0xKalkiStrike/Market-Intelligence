"use client";

import { FormEvent, Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Alert } from "@/components/ui/Alert";
import { Card, CardBody } from "@/components/ui/Card";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!token) {
      setError("Missing password reset token. Please request a new reset link.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post<{ message: string }>("/api/auth/reset-password", {
        token,
        new_password: newPassword,
      });
      setSuccess(res.message);
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to reset password.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {error && <Alert tone="danger">{error}</Alert>}
      {success && <Alert tone="success">{success}</Alert>}

      <Input
        label="New Password (min. 8 chars)"
        labelClassName="text-slate-300"
        type="password"
        required
        minLength={8}
        placeholder="••••••••"
        value={newPassword}
        onChange={(e) => setNewPassword(e.target.value)}
        autoComplete="new-password"
        className="bg-slate-950 border-slate-800 text-slate-100 placeholder:text-slate-500 focus:border-indigo-500"
      />

      <Input
        label="Confirm New Password"
        labelClassName="text-slate-300"
        type="password"
        required
        minLength={8}
        placeholder="••••••••"
        value={confirmPassword}
        onChange={(e) => setConfirmPassword(e.target.value)}
        autoComplete="new-password"
        className="bg-slate-950 border-slate-800 text-slate-100 placeholder:text-slate-500 focus:border-indigo-500"
      />

      <Button type="submit" variant="indigo" size="lg" isLoading={submitting} className="w-full mt-2 font-semibold">
        Update Password →
      </Button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0f172a] p-4 sm:p-6">
      <div className="w-full max-w-md">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-600 text-white font-bold text-lg shadow-sm mb-3">
            MI
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight sm:text-3xl">
            Market Intelligence
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-400">
            Set New Account Password
          </p>
        </div>

        <Card className="border-slate-800 bg-slate-900 shadow-xl rounded-2xl">
          <CardBody className="p-6 sm:p-8">
            <h2 className="mb-1 text-lg font-bold text-white">Reset password</h2>
            <p className="mb-6 text-xs text-slate-400">
              Choose a strong password for your account.
            </p>

            <Suspense fallback={<p className="text-xs text-slate-400">Loading...</p>}>
              <ResetPasswordForm />
            </Suspense>

            <div className="mt-6 border-t border-slate-800 pt-4 text-center">
              <p className="text-xs text-slate-400">
                Ready to sign in?{" "}
                <Link href="/login" className="font-semibold text-indigo-400 hover:text-indigo-300 underline">
                  Go to Sign In
                </Link>
              </p>
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
