import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminSession } from "@/lib/admin-auth";
import { DOOR_COOKIE, isValidDoorSession } from "@/lib/door-auth";
import DoorCheckIn from "./DoorCheckIn";
import DoorLogin from "./DoorLogin";

export const metadata = { title: "Control de acceso | Oliver & Analucía" };

export default async function DoorPage() {
  const cookieStore = await cookies();
  const isAdmin = await isValidAdminSession(cookieStore.get(ADMIN_COOKIE)?.value);
  const isDoorUser = await isValidDoorSession(cookieStore.get(DOOR_COOKIE)?.value);
  if (!isAdmin && !isDoorUser) return <DoorLogin />;
  return <DoorCheckIn adminSession={isAdmin} />;
}
