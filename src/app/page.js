"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Eye, EyeOff, ShieldCheck } from "lucide-react";
import { getStoredSession, setSession } from "@/lib/auth";
import { loginWithXano, normalizeLoginPayload } from "@/lib/xano-auth";
import styles from "./page.module.css";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");

  const isSubmitting = status === "loading";

  useEffect(() => {
    const session = getStoredSession();
    if (session?.token) {
      router.replace("/dashboard");
    }
  }, [router]);

  async function handleSubmit(event) {
    event.preventDefault();
    setStatus("loading");
    setError("");

    try {
      const data = await loginWithXano({ email: email.trim(), password });
      const normalized = normalizeLoginPayload(data);
      setSession(normalized, rememberMe);
      setStatus("success");
      router.push("/dashboard");
    } catch (err) {
      setStatus("error");
      setError(err?.message || "Login failed.");
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.shell}>
        <section className={styles.formPane}>
          <div className={styles.brand}>
            <Image
              src="/pwc-logo.svg"
              alt="Primewillcall logo"
              className={styles.brandLogo}
              width={44}
              height={44}
            />
            <div>
              <h1>Primewillcall</h1>
              <p>Operations CRM</p>
            </div>
          </div>

          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <h2>Welcome back</h2>
              <p>Use your manager credentials to access Primewillcall.</p>
            </div>

            <form className={styles.form} onSubmit={handleSubmit}>
              <label className={styles.field}>
                <span>Email</span>
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="manager@primewillcall.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </label>

              <label className={styles.field}>
                <span>Password</span>
                <div className={styles.passwordWrap}>
                  <input
                    type={showPassword ? "text" : "password"}
                    name="password"
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className={styles.passwordToggle}
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>

              <label className={styles.checkbox}>
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(event) => setRememberMe(event.target.checked)}
                />
                <span>Remember me</span>
              </label>

              {error ? <p className={styles.error}>{error}</p> : null}

              <button type="submit" className={styles.submit} disabled={isSubmitting}>
                {isSubmitting ? "Signing in..." : "Log in"}
              </button>
            </form>
          </div>
        </section>

        <aside className={styles.visualPane} aria-hidden="true">
          <div className={styles.visualContent}>
            <span className={styles.badge}>
              <ShieldCheck size={16} />
              Secure CRM Access
            </span>
            <h3>Run your team and bookings in one place.</h3>
            <p>
              Primewillcall keeps agents, deals, chats, and recurring schedules synced so your team
              can execute without switching systems.
            </p>

            <div className={styles.kpis}>
              <article>
                <strong>24/7</strong>
                <span>Realtime updates</span>
              </article>
              <article>
                <strong>1 Hub</strong>
                <span>Bookings and follow-ups</span>
              </article>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
