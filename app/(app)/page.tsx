import { redirect } from "next/navigation";

/** Beranda diarahkan ke dashboard (PRD 6.2). */
export default function Home() {
  redirect("/dashboard");
}
