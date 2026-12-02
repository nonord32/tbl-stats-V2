// src/app/admin/fighter-ids/page.tsx
import { FighterIdsClient } from "./FighterIdsClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin · Fighter ID check" };

export default function AdminFighterIdsPage() {
  return <FighterIdsClient />;
}
