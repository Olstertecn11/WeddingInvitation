import Link from "next/link";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminSession } from "@/lib/admin-auth";
import DoorCheckIn from "./DoorCheckIn";

export const metadata = { title: "Control de acceso | Oliver & Analucía" };

export default async function DoorPage() {
  const cookieStore = await cookies();
  const authenticated = await isValidAdminSession(cookieStore.get(ADMIN_COOKIE)?.value);
  if (!authenticated) {
    return (
      <main className="door-page">
        <section className="door-login-card">
          <span className="admin-monogram">O &amp; A</span>
          <p className="admin-kicker">Control de acceso</p>
          <h1>Acceso para el equipo de puerta</h1>
          <p>Inicia sesión con las credenciales administrativas para validar invitaciones.</p>
          <Link href="/admin?next=%2Fpuerta">Ir al inicio de sesión</Link>
        </section>
      </main>
    );
  }
  return <DoorCheckIn />;
}
