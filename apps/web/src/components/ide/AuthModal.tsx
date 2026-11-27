"use client";

import React, { useState } from "react";
import { Loader2, Sparkles, X } from "lucide-react";

interface AuthModalProps {
  open: boolean;
  initialMode: "login" | "register";
  hasGuestWork: boolean;
  onClose: () => void;
  onLogin: (email: string, password: string) => Promise<void>;
  onRegister: (name: string, email: string, password: string) => Promise<void>;
}

export function AuthModal({
  open,
  initialMode,
  hasGuestWork,
  onClose,
  onLogin,
  onRegister,
}: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if (mode === "register") {
        await onRegister(name, email, password);
      } else {
        await onLogin(email, password);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090D16]/80 p-4 backdrop-blur-[12px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-white/[0.1] bg-[#0F172A]/95 p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-500 text-xs font-bold text-white">
                Py
              </span>
              <h2 className="text-base font-semibold text-slate-100">
                {mode === "register" ? "Create account & save .venv" : "Welcome back to PyStudio"}
              </h2>
            </div>
            {hasGuestWork && (
              <p className="mt-2 flex items-center gap-1.5 rounded-lg border border-indigo-400/25 bg-indigo-500/10 px-2.5 py-1.5 text-xs text-indigo-200">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-indigo-300" />
                Your current sandbox files will automatically transfer into your account.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="studio-btn rounded-lg p-1 text-slate-400 hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl border border-white/[0.08] bg-[#090D16] p-1">
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setError("");
            }}
            className={`studio-btn rounded-lg py-1.5 text-xs font-medium ${
              mode === "register" ? "bg-[#1E293B] text-white" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Sign up
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError("");
            }}
            className={`studio-btn rounded-lg py-1.5 text-xs font-medium ${
              mode === "login" ? "bg-[#1E293B] text-white" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Sign in
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {mode === "register" && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Name</label>
              <input
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ada Lovelace"
                className="studio-input h-10 w-full rounded-xl px-3 text-sm"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Email</label>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="developer@example.com"
              className="studio-input h-10 w-full rounded-xl px-3 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Password</label>
            <input
              required
              type="password"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="studio-input h-10 w-full rounded-xl px-3 text-sm"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="studio-btn flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 hover:bg-indigo-400"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === "register" ? "Create Persistent Account" : "Sign In"}
          </button>
        </form>
      </div>
    </div>
  );
}

