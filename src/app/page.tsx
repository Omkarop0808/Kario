import { loadJobs, loadProfile } from "@/lib/storage";
import { InternRadarApp } from "@/components/InternRadarApp";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const initialJobs = loadJobs();
  const initialProfile = loadProfile();
  return <InternRadarApp initialJobs={initialJobs} initialProfile={initialProfile} />;
}
