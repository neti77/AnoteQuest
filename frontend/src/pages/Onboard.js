import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

export default function Onboard() {
  const [username, setUsername] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    const savedName = localStorage.getItem("anotequest_username");
    if (savedName?.trim()) {
      navigate("/app", { replace: true });
    }
  }, [navigate]);

  const continueToApp = () => {
    const finalName = username.trim();
    if (!finalName) {
      return;
    }

    localStorage.setItem("anotequest_username", finalName);
    navigate("/app", { replace: true });
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-background px-6">
      <div className="w-full max-w-md">
        <h1 className="mb-6 text-center text-3xl font-semibold tracking-tight">
          what should we call you
        </h1>

        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="name"
          className="mb-4 h-12 w-full rounded-xl border border-border bg-background px-4 text-base outline-none transition-colors focus:border-primary"
          maxLength={20}
          autoFocus
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              continueToApp();
            }
          }}
        />

        <button
          onClick={continueToApp}
          className="h-12 w-full rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={!username.trim()}
        >
          Continue
        </button>
      </div>
    </main>
  );
}
