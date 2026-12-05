import { PageHeader } from "@/components/page-header";
import { ComingSoon } from "@/components/coming-soon";

export default function FreePage() {
  return (
    <>
      <PageHeader title="Who's free" subtitle="Friends with time for coffee" />
      <ComingSoon stage={6} features="F16–F21" text="See your friends' free slots, and share one of your own." />
    </>
  );
}
