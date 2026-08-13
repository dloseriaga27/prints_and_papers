import { redirect } from "next/navigation";

/**
 * The application has no public landing page. `proxy.ts` bounces signed-out
 * visitors to /login, so reaching here means going straight to the dashboard.
 */
export default function Home() {
  redirect("/dashboard");
}
