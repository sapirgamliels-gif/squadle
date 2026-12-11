import type { Metadata } from "next";
import { ErdView } from "./erd-view";

// Public (no login, see src/lib/supabase/proxy.ts): it shows only the database's design, no one's data.
export const metadata: Metadata = {
  title: "Squadle ERD",
  description: "The Squadle database as an entity relationship diagram (Chen notation).",
};

export default function ErdPage() {
  return <ErdView />;
}
