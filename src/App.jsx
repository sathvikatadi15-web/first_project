import { useCallback, useEffect, useRef, useState } from "react";

const defaults = { length: 20, uppercase: true, lowercase: true, numbers: true, symbols: true };
const optionLabels = [
  ["uppercase", "Uppercase letters", "A–Z"],
  ["lowercase", "Lowercase letters", "a–z"],
  ["numbers", "Numbers", "0–9"],
  ["symbols", "Symbols", "!@#"],
];
const scoreColors = ["#ef4444", "#f97316", "#f59e0b", "#eab308", "#84cc16", "#22c55e", "#16a34a", "#15803d"];

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...options.headers },
    ...options,
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || "Something went wrong. Please try again.");
  }
  return response.status === 204 ? null : response.json();
}

function Icon({ name, size = 20 }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
  const paths = {
    shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /><path d="m9 12 2 2 4-4" /></>,
    lock: <><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
    eye: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
    eyeOff: <><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.1 3.8M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10.7 10.7 0 0 0 4.1-.8" /></>,
    copy: <><rect x="8" y="8" width="13" height="13" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5" /><path d="M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    key: <><circle cx="8" cy="15" r="5" /><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3" /></>,
    sparkle: <><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z" /><path d="m19 14 1.2 2.8L23 18l-2.8 1.2L19 22l-1.2-2.8L15 18l2.8-1.2L19 14Z" /></>,
    arrow: <><path d="M7 17 17 7M7 7h10v10" /></>,
    close: <><path d="m18 6-12 12M6 6l12 12" /></>,
  };
  return <svg {...common}>{paths[name]}</svg>;
}

function StrengthMeter({ result }) {
  const score = result?.score || 0;
  return (
    <div className="strength-result" aria-live="polite">
      <div className="strength-heading">
        <span className="strength-label">Password strength</span>
        <strong style={{ color: result ? scoreColors[score] : "#94a3b8" }}>{result?.label || "Waiting for password"}</strong>
      </div>
      <div className="meter" role="meter" aria-label="Password strength" aria-valuemin={0} aria-valuemax={7} aria-valuenow={score}>
        {Array.from({ length: 7 }, (_, index) => (
          <span key={index} style={{ backgroundColor: result && index < score ? scoreColors[score] : undefined }} />
        ))}
      </div>
    </div>
  );
}

function AuthDialog({ onClose, onSuccess }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result = await api(`/api/auth/${mode}`, { method: "POST", body: JSON.stringify({ email, password }) });
      onSuccess(result.user);
      onClose();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="auth-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
        <button className="icon-button dialog-close" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        <div className="brand-mark dialog-mark"><Icon name="key" size={22} /></div>
        <h2 id="dialog-title">{mode === "login" ? "Welcome back" : "Create your account"}</h2>
        <p className="dialog-subtitle">{mode === "login" ? "Sign in to sync your generator preferences." : "Save your preferences. Your passwords stay yours."}</p>
        <form onSubmit={submit} className="auth-form">
          <label>Email address<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></label>
          <label>Password<input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "login" ? undefined : 12} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={mode === "login" ? "Your password" : "At least 12 characters"} /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary auth-submit" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}</button>
        </form>
        <p className="auth-switch">{mode === "login" ? "New to Keywise?" : "Already have an account?"} <button onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}>{mode === "login" ? "Create an account" : "Sign in"}</button></p>
        <div className="privacy-note"><Icon name="lock" size={15} /> Passwords are never stored. Account passwords are securely hashed.</div>
      </section>
    </div>
  );
}

export default function App() {
  const [password, setPassword] = useState("");
  const [analysis, setAnalysis] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [settings, setSettings] = useState(defaults);
  const [generated, setGenerated] = useState("");
  const [user, setUser] = useState(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const analysisTimer = useRef(null);
  const noticeTimer = useRef(null);
  const notify = useCallback((message) => {
    setNotice(message);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(""), 2600);
  }, []);

  useEffect(() => {
    api("/api/auth/me").then(({ user: currentUser }) => setUser(currentUser)).catch(() => {});
    return () => {
      window.clearTimeout(analysisTimer.current);
      window.clearTimeout(noticeTimer.current);
    };
  }, []);

  useEffect(() => {
    window.clearTimeout(analysisTimer.current);
    if (!password) {
      setAnalysis(null);
      return;
    }
    analysisTimer.current = window.setTimeout(() => {
      api("/api/analyze", { method: "POST", body: JSON.stringify({ password }) })
        .then(setAnalysis)
        .catch(() => setAnalysis(null));
    }, 250);
    return () => window.clearTimeout(analysisTimer.current);
  }, [password]);

  useEffect(() => {
    if (!user) return;
    api("/api/preferences")
      .then((preferences) => setSettings(preferences))
      .catch((error) => notify(error.message));
  }, [user, notify]);

  async function createPassword() {
    setBusy(true);
    try {
      const result = await api("/api/generate", { method: "POST", body: JSON.stringify(settings) });
      setGenerated(result.password);
    } catch (error) {
      notify(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function copyText(value) {
    try {
      await navigator.clipboard.writeText(value);
      notify("Copied to clipboard");
    } catch {
      notify("Clipboard access is unavailable in this browser.");
    }
  }

  async function savePreferences() {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    try {
      await api("/api/preferences", { method: "PUT", body: JSON.stringify(settings) });
      notify("Preferences saved securely");
    } catch (error) {
      notify(error.message);
    }
  }

  async function signOut() {
    try {
      await api("/api/auth/logout", { method: "POST", body: "{}" });
      setUser(null);
      notify("You’re signed out");
    } catch (error) {
      notify(error.message);
    }
  }

  function updateOption(name, value) {
    setSettings((current) => ({ ...current, [name]: value }));
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Keywise home">
          <span className="brand-mark"><Icon name="key" size={20} /></span>
          <span>keywise<span className="brand-period">.</span></span>
        </a>
        <div className="header-right">
          <span className="header-privacy"><Icon name="shield" size={16} /> Privacy first</span>
          {user ? (
            <div className="account-menu"><span className="user-email">{user.email}</span><button className="button button-quiet" onClick={signOut}>Sign out</button></div>
          ) : <button className="button button-quiet sign-in-button" onClick={() => setAuthOpen(true)}><Icon name="lock" size={16} /> Sign in</button>}
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="eyebrow"><span className="eyebrow-dot" /> YOUR PASSWORDS, YOUR BUSINESS</div>
          <h1>Make every password<br /><span>count.</span></h1>
          <p>Check your password’s strength and create a stronger one.<br className="desktop-break" /> Everything stays private. Nothing gets saved.</p>
        </section>

        <div className="workspace-grid">
          <section className="panel analyzer-panel">
            <div className="panel-heading">
              <span className="panel-icon analyzer-icon"><Icon name="eye" /></span>
              <div><h2>Password check</h2><p>Get a quick, private strength check.</p></div>
              <span className="local-tag"><span /> LIVE</span>
            </div>
            <label className="field-label" htmlFor="password-input">Your password</label>
            <div className="password-field">
              <input id="password-input" type={showPassword ? "text" : "password"} autoComplete="off" spellCheck="false" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Type a password to check" />
              <button className="icon-button visibility-button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"}><Icon name={showPassword ? "eyeOff" : "eye"} size={19} /></button>
            </div>
            <StrengthMeter result={analysis} />
            <div className="check-list">
              {[
                ["length", "12+ characters"],
                ["uppercase", "Uppercase letters"],
                ["lowercase", "Lowercase letters"],
                ["numbers", "Numbers"],
                ["symbols", "Symbols"],
              ].map(([key, label]) => {
                const passed = analysis?.checks[key];
                return <div className={`check-item ${passed ? "passed" : ""}`} key={key}><span className="check-icon"><Icon name="check" size={13} /></span>{label}</div>;
              })}
            </div>
            {analysis?.suggestions?.length > 0 && (
              <div className={`recommendation ${analysis.score >= 6 ? "recommendation-good" : ""}`}>
                <Icon name={analysis.score >= 6 ? "sparkle" : "shield"} size={17} />
                <span>{analysis.suggestions[0]}</span>
              </div>
            )}
            <div className="privacy-caption"><Icon name="lock" size={14} /> Your password is analyzed in memory and never stored.</div>
          </section>

          <section className="panel generator-panel">
            <div className="panel-heading">
              <span className="panel-icon generator-icon"><Icon name="sparkle" /></span>
              <div><h2>Password generator</h2><p>Make something wonderfully hard to guess.</p></div>
            </div>
            <div className="length-row"><label htmlFor="length-slider">Password length</label><span className="length-value">{settings.length}<small> chars</small></span></div>
            <input id="length-slider" className="length-slider" type="range" min="8" max="64" value={settings.length} style={{ "--range-progress": `${((settings.length - 8) / 56) * 100}%` }} onChange={(event) => updateOption("length", Number(event.target.value))} />
            <div className="range-limits"><span>8 characters</span><span>64 characters</span></div>
            <div className="options-heading">INCLUDE IN YOUR PASSWORD</div>
            <div className="options-grid">
              {optionLabels.map(([key, label, code]) => <label className="option-toggle" key={key}><input type="checkbox" checked={settings[key]} onChange={(event) => updateOption(key, event.target.checked)} /><span className="toggle-track"><span /></span><span className="option-name">{label}</span><span className="option-code">{code}</span></label>)}
            </div>
            <button className="button button-primary generate-button" disabled={busy || !Object.keys(settings).some((key) => key !== "length" && settings[key])} onClick={createPassword}><Icon name="refresh" size={18} /> {busy ? "Creating…" : "Generate password"}</button>
            {generated ? (
              <div className="generated-result">
                <div className="generated-label"><span><span className="result-dot" /> YOUR NEW PASSWORD</span><button className="copy-button" onClick={() => copyText(generated)}><Icon name="copy" size={15} /> Copy</button></div>
                <div className="generated-password" aria-live="polite">{generated}</div>
                <p className="generated-note"><Icon name="shield" size={14} /> This password is generated securely and isn’t saved.</p>
              </div>
            ) : <div className="generator-empty"><span className="empty-sparkle"><Icon name="key" size={17} /></span><span>Your new password will appear here</span></div>}
            <button className="save-link" onClick={savePreferences}><Icon name="lock" size={14} /> {user ? "Save these preferences to your account" : "Sign in to save your preferences"} <Icon name="arrow" size={14} /></button>
          </section>
        </div>

        <section className="bottom-note"><span className="bottom-note-icon"><Icon name="shield" size={18} /></span><p><strong>A note on privacy</strong><br />Passwords you check or generate are never saved. If you create an account, we only store your email, a secure password hash, and your generator preferences.</p><span className="bottom-secure"><Icon name="lock" size={14} /> ALWAYS PRIVATE</span></section>
      </main>
      <footer><span>© 2026 Keywise</span><span>Built for better password habits.</span><span className="footer-status"><i /> All systems secure</span></footer>
      {notice && <div className="toast" role="status"><Icon name="check" size={17} />{notice}</div>}
      {authOpen && <AuthDialog onClose={() => setAuthOpen(false)} onSuccess={(nextUser) => setUser(nextUser)} />}
    </div>
  );
}
