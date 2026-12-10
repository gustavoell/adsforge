import { redirect } from "next/navigation";

// only redirects: with no screen to validate, dev logged "Could not validate `instant`" on every visit to "/"
export const instant = false;

export default function Home() {
  redirect("/dashboard");
}
