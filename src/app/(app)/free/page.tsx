import { PageHeader } from "@/components/page-header";
import { ComingSoon } from "@/components/coming-soon";

export default function FreePage() {
  return (
    <>
      <PageHeader title="מי פנוי" subtitle="חלונות פנויים של חברים לקפה" />
      <ComingSoon stage={6} features="F16–F21" text="פיד החלונות הפתוחים של החברים, ופרסום חלון משלך." />
    </>
  );
}
