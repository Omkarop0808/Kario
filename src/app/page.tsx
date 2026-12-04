import { auth } from "@clerk/nextjs/server";
import { loadJobs, loadProfile } from "@/lib/storage";
import { InternRadarApp } from "@/components/InternRadarApp";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { userId } = await auth();
  const [initialJobs, initialProfile] = await Promise.all([
    loadJobs(userId),
    loadProfile(userId),
  ]);
  return <InternRadarApp initialJobs={initialJobs} initialProfile={initialProfile} />;
}
