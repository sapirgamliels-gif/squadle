import { PageHeader } from "@/components/page-header";
import { ComingSoon } from "@/components/coming-soon";

export default function GroupsPage() {
  return (
    <>
      <PageHeader title="Groups" subtitle="Your squads" />
      <ComingSoon stage={3} features="F7–F10" text="Start a group, add friends, and share an invite link." />
    </>
  );
}
