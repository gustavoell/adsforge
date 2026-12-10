import { AudiencesView } from "./audiences-view";

// reference loading state: the screen already drawn (0 saved audiences, KPIs 0/-/-) with the loader in place of the list
export default function Loading() {
  return <AudiencesView rows={[]} canWrite={false} accounts={[]} loading />;
}
