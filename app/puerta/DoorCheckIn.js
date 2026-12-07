"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

export default function DoorCheckIn({ adminSession = false }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const busyRef = useRef(false);
  const lastDetectedRef = useRef("");
  const [cameraStatus, setCameraStatus] = useState("Iniciando cámara...");
  const [cameraError, setCameraError] = useState("");
  const [scanCode, setScanCode] = useState("");
  const [result, setResult] = useState(null);
  const [attendance, setAttendance] = useState({ expected: 0, checkedIn: 0, guests: [] });
  const [loading, setLoading] = useState(false);

  const loadAttendance = useCallback(async () => {
    const response = await fetch("/api/admin/check-in", { cache: "no-store" });
    if (response.status === 401) {
      window.location.assign("/puerta");
      return;
    }
    if (response.ok) setAttendance(await response.json());
  }, []);

  useEffect(() => {
    loadAttendance();
    const timer = window.setInterval(loadAttendance, 8000);
    return () => window.clearInterval(timer);
  }, [loadAttendance]);

  const validateCode = useCallback(async (rawCode) => {
    const code = String(rawCode || "").trim();
    if (!code || busyRef.current) return;
    busyRef.current = true;
    setLoading(true);
    setResult(null);
    try {
      const response = await fetch("/api/admin/check-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await response.json();
      setResult({ ...data, ok: response.ok });
      if (response.ok) {
        setScanCode("");
        await loadAttendance();
      }
    } catch {
      setResult({ ok: false, message: "No se pudo conectar. Revisa la conexión e intenta de nuevo." });
    } finally {
      busyRef.current = false;
      setLoading(false);
    }
  }, [loadAttendance]);

  useEffect(() => {
    let cancelled = false;
    let timer;
    async function startScanner() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("Este navegador no permite usar la cámara. Puedes ingresar el código del QR manualmente.");
        setCameraStatus("Escáner no disponible");
        return;
      }
      if (!("BarcodeDetector" in window)) {
        setCameraError("El escaneo de QR no está disponible en este navegador. Prueba Chrome en Android o ingresa el código manualmente.");
        setCameraStatus("Escáner no disponible");
        return;
      }
      try {
        const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setCameraStatus("Cámara activa · apunta al QR");
        const scan = async () => {
          if (cancelled) return;
          if (!busyRef.current && videoRef.current?.readyState >= 2) {
            try {
              const codes = await detector.detect(videoRef.current);
              const detected = codes[0]?.rawValue || "";
              if (!detected) lastDetectedRef.current = "";
              else if (detected !== lastDetectedRef.current) {
                lastDetectedRef.current = detected;
                await validateCode(detected);
              }
            } catch {
              // La cámara puede devolver cuadros ilegibles durante el enfoque.
            }
          }
          timer = window.setTimeout(scan, 350);
        };
        scan();
      } catch {
        setCameraError("No pudimos abrir la cámara. Revisa el permiso del navegador o ingresa el código manualmente.");
        setCameraStatus("Cámara no disponible");
      }
    }
    startScanner();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, [validateCode]);

  const percent = attendance.expected
    ? Math.round((attendance.checkedIn / attendance.expected) * 100)
    : 0;

  async function logout() {
    await fetch("/api/door/logout", { method: "POST" });
    window.location.assign("/puerta");
  }

  return (
    <main className="door-page">
      <header className="door-header">
        {adminSession
          ? <Link href="/admin" className="door-back">← Administración</Link>
          : <button type="button" className="door-back door-logout" onClick={logout}>Cerrar sesión</button>}
        <span>Oliver &amp; Analucía <i>·</i> 13.12.2026</span>
      </header>
      <div className="door-content">
        <section className="door-title-row">
          <div><p className="admin-kicker">Equipo de bienvenida</p><h1>Control de acceso</h1><p>Escanea el QR para validar la invitación y registrar la entrada.</p></div>
          <div className="door-live"><i /> EN VIVO</div>
        </section>

        <section className="door-grid">
          <article className="door-scanner-card">
            <div className="door-video-wrap">
              <video ref={videoRef} muted playsInline aria-label="Vista de cámara para escanear códigos QR" />
              <div className="door-scan-frame"><span /><span /><span /><span /><i /></div>
              <div className="door-camera-label">{cameraStatus}</div>
            </div>
            {cameraError && <p className="door-camera-error">{cameraError}</p>}
            <form className="door-manual-form" onSubmit={(event) => { event.preventDefault(); validateCode(scanCode); }}>
              <label htmlFor="door-code">O ingresa el código del QR</label>
              <div><input id="door-code" autoComplete="off" value={scanCode} onChange={(event) => setScanCode(event.target.value)} placeholder="Pega el enlace o código" /><button type="submit" disabled={loading || !scanCode.trim()}>{loading ? "Verificando…" : "Validar entrada"}</button></div>
            </form>
            {result && <div className={`door-result ${result.ok ? "success" : result.alreadyUsed ? "used" : "error"}`} role="status">
              <strong>{result.ok ? "✓ Entrada autorizada" : result.alreadyUsed ? "QR ya utilizado" : "No se puede autorizar"}</strong>
              <p>{result.message}</p>
              {result.guests?.map((guest) => <span key={guest.guestId}>{guest.fullName}{guest.checkedIn ? " · ya ingresó" : ""}</span>)}
            </div>}
          </article>

          <aside className="door-attendance-card">
            <div className="door-attendance-heading"><div><p className="admin-kicker">Asistencia</p><h2>Ya están aquí</h2></div><span className="door-refresh-dot" /></div>
            <div className="door-count"><strong>{attendance.checkedIn}</strong><span>de {attendance.expected} confirmados</span></div>
            <div className="door-progress-track"><i style={{ width: `${percent}%` }} /></div>
            <p className="door-percent">{percent}% de asistencia registrada</p>
            <div className="door-arrivals-heading"><strong>Últimas entradas</strong><span>{attendance.guests.length} personas</span></div>
            <div className="door-arrivals-list">
              {!attendance.guests.length && <p className="door-no-arrivals">Aún no se han registrado entradas.</p>}
              {attendance.guests.map((guest) => <div className="door-arrival" key={guest.id}><span className="door-check">✓</span><div><strong>{guest.fullName}</strong><small>{guest.invitationName}</small></div><time>{new Date(guest.checkedInAt).toLocaleTimeString("es-GT", { hour: "2-digit", minute: "2-digit" })}</time></div>)}
            </div>
          </aside>
        </section>
        <p className="door-security-note">Cada QR autoriza una sola entrada. Los QR grupales registran a todas las personas con asistencia confirmada.</p>
      </div>
    </main>
  );
}
