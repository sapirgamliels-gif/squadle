import { PageHeader } from "@/components/page-header";
import { ComingSoon } from "@/components/coming-soon";

export default function HistoryPage() {
  return (
    <>
      <PageHeader title="History" subtitle="Every time you got together" />
      <ComingSoon stage={7} features="F26–F28" text="A timeline of your meetups with photos, by group or by friend." />
    </>
  );
}
