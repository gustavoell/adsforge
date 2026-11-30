import type { Metadata } from "next";
import { TutoriaisView } from "./tutoriais-view";

export const metadata: Metadata = { title: "Tutoriais" };

export default function TutoriaisPage() {
  return <TutoriaisView />;
}
