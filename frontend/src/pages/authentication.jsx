import React from "react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import { errorMessage } from "../utils/api";
import { randomHex } from "../utils/roomCode";
import { AuthContext } from "../contexts/AuthContext";
import server from "../utils/environment";

const OAUTH_ERRORS = {
  google_not_configured: "Google sign-in isn’t set up on this server yet. Use your username and password.",
  google_cancelled: "Google sign-in was cancelled.",
  google_state_invalid: "Google sign-in expired. Please try again.",
  google_email_unverified: "Your Google email address isn’t verified, so it can’t be used to sign in.",
  google_conflict: "That email is connected to a different Google account.",
  google_link_required: "You already have an account with this email. Enter its password once to connect Google.",
  google_failed: "Google sign-in could not be completed. Please try again."
};

export default function Authentication() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const oauthError = searchParams.get("error");
  const [mode, setMode] = React.useState(searchParams.get("mode") === "signup" ? "signup" : "login");
  const [name, setName] = React.useState("");
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [error, setError] = React.useState("");
  const [touched, setTouched] = React.useState(false);
  const [linkCode, setLinkCode] = React.useState("");
  const [busy, setBusy] = React.useState("");
  const { token, handleRegister, handleLogin, handleGoogleExchange } = React.useContext(AuthContext);
  const destination = location.state?.from || sessionStorage.getItem("meetnest-return") || "/home";

  React.useEffect(() => {
    if (oauthError) setError(OAUTH_ERRORS[oauthError] || OAUTH_ERRORS.google_failed);
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const code = hash.get("code");
    const link = hash.get("link");
    if (!code && !link) return;
    // Remove one-time codes from the address bar and history.
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    if (link) {
      setLinkCode(link);
      setUsername(hash.get("username") || "");
      return;
    }
    setBusy("google");
    handleGoogleExchange(code, sessionStorage.getItem("meetnest-nonce") || "")
      .catch((failure) => setError(errorMessage(failure, OAUTH_ERRORS.google_failed)))
      .finally(() => setBusy(""));
  }, [handleGoogleExchange, oauthError]);

  if (token) return <Navigate to={destination} replace />;

  const signup = mode === "signup";
  const fieldErrors = {
    name: signup && !name.trim() ? "Enter your name." : "",
    username: !username.trim() ? "Enter your email or username." : "",
    password: !password ? "Enter your password." : signup && password.length < 6 ? "Use at least 6 characters." : ""
  };

  const changeMode = (nextMode) => {
    setMode(nextMode);
    setError("");
    setTouched(false);
  };

  const startGoogle = () => {
    const nonce = randomHex();
    sessionStorage.setItem("meetnest-nonce", nonce);
    if (location.state?.from) sessionStorage.setItem("meetnest-return", location.state.from);
    setBusy("google");
    window.location.assign(`${server}/api/v1/users/google?nonce=${nonce}`);
  };

  const submit = async (event) => {
    event.preventDefault();
    setTouched(true);
    setError("");
    if (Object.values(fieldErrors).some(Boolean)) return;
    setBusy("form");
    try {
      if (signup) await handleRegister(name.trim(), username.trim(), password);
      else await handleLogin(username.trim(), password, linkCode || undefined);
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy("");
    }
  };

  const invalid = (field) => (touched && fieldErrors[field] ? { "aria-invalid": true, "aria-describedby": `${field}-error` } : {});
  const hint = (field) => touched && fieldErrors[field] && <small className="fieldError" id={`${field}-error`}>{fieldErrors[field]}</small>;

  return (
    <main className="authPage">
      <section className="authStory" aria-label="MeetNest introduction">
        <Link className="authBrand" to="/">
          <img src="/meetnest-icon.png" alt="" />
          <span>MeetNest</span>
        </Link>
        <div className="authStoryCopy">
          <span className="eyebrow"><span className="liveDot" /> A calmer way to meet</span>
          <h1>Good conversations<br /><em>start here.</em></h1>
          <p>Come together with clear video, thoughtful tools, and a little more room to focus.</p>
          <div className="authQuote"><span className="quoteMark">“</span><span>Make space for the people who matter.</span><i>MeetNest</i></div>
        </div>
        <div className="authStoryFoot"><span>Private rooms</span><span>·</span><span>Clear conversations</span><span>·</span><span>One simple link</span></div>
      </section>

      <section className="authPanel">
        <Link className="authBack" to="/">← <span>Back to home</span></Link>
        <div className="authFormWrap">
          <span className="eyebrow">YOUR SPACE IS WAITING</span>
          <h2>{mode === "login" ? "Welcome back" : "Create your account"}</h2>
          <p className="authIntro">{mode === "login" ? "Sign in and pick up right where you left off." : "A few details and you’ll be ready to meet."}</p>

          <div className="authMode" role="tablist" aria-label="Account access">
            <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "selected" : ""} onClick={() => changeMode("login")}>Sign in</button>
            <button type="button" role="tab" aria-selected={mode === "signup"} className={mode === "signup" ? "selected" : ""} onClick={() => changeMode("signup")}>Create account</button>
          </div>

          <button className="googleButton" type="button" disabled={Boolean(busy)} onClick={startGoogle}>
            <svg aria-hidden="true" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.7c3.9-3.6 6-8.8 6-15Z"/><path fill="#FF3D00" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.7-5.1c-1.9 1.3-4.3 2.1-6.8 2.1-5.2 0-9.7-3.5-11.3-8.2H5.8v5.2A20 20 0 0 0 24 44Z"/><path fill="#4CAF50" d="M12.7 28a12 12 0 0 1 0-7.9v-5.2H5.8a20 20 0 0 0 0 18.3L12.7 28Z"/><path fill="#1976D2" d="M24 12c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 6 29.5 4 24 4A20 20 0 0 0 5.8 14.9l6.9 5.2C14.3 15.4 18.8 12 24 12Z"/></svg>
            {busy === "google" ? "Connecting to Google…" : "Continue with Google"}
          </button>

          <div className="authDivider"><span>or continue with email</span></div>
          <form className="authForm" onSubmit={submit} noValidate>
            {signup && <label>Full name<input autoComplete="name" maxLength={80} value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" {...invalid("name")} />{hint("name")}</label>}
            <label>Email or username<input autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={(event) => setUsername(event.target.value)} placeholder="you@example.com" {...invalid("username")} />{hint("username")}</label>
            <div className="passwordField">
              <label htmlFor="auth-password">Password</label>
              <div>
                <input id="auth-password" type={showPassword ? "text" : "password"} autoComplete={signup ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={signup ? "At least 6 characters" : "Your password"} {...invalid("password")} />
                <button type="button" aria-pressed={showPassword} aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)}>{showPassword ? "Hide" : "Show"}</button>
              </div>
              {hint("password")}
            </div>
            {error && <p className="authNotice error" role="alert">{error}</p>}
            <button className="authSubmit" type="submit" disabled={Boolean(busy)}>{busy === "form" ? <><span className="buttonSpinner" aria-hidden="true" />{signup ? "Creating your account…" : "Signing in…"}</> : signup ? "Create account" : "Sign in"}<span aria-hidden="true">→</span></button>
          </form>
          <p className="authLegal">By continuing, you agree to keep conversations respectful and secure.</p>
        </div>
      </section>
    </main>
  );
}
