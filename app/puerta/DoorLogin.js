"use client";

import { useState } from "react";

export default function DoorLogin() {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event) {
    event.preventDefault();
    setLoading(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/door/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: form.get("username"), password: form.get("password") }),
      });
      const result = await response.json();
      if (!response.ok) {
        setMessage(result.message || "No se pudo iniciar sesión.");
        setLoading(false);
        return;
      }
      window.location.reload();
    } catch {
      setMessage("No pudimos conectar. Revisa tu conexión e inténtalo de nuevo.");
      setLoading(false);
    }
  }

  return (
    <main className="door-page">
      <section className="door-login-card">
        <span className="admin-monogram">O &amp; A</span>
        <p className="admin-kicker">Acceso del equipo</p>
        <h1>Control de puerta</h1>
        <p>Ingresa con la cuenta de acceso para validar invitaciones y registrar entradas.</p>
        <form className="door-login-form" onSubmit={submit}>
          <label>Usuario<input name="username" autoComplete="username" required autoFocus /></label>
          <label>Contraseña<input name="password" type="password" autoComplete="current-password" required /></label>
          <button type="submit" disabled={loading}>{loading ? "Ingresando…" : "Entrar al control de puerta"}</button>
          {message && <p className="door-login-error" role="alert">{message}</p>}
        </form>
      </section>
    </main>
  );
}
