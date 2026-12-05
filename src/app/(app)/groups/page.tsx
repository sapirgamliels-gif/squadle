import { PageHeader } from "@/components/page-header";
import { ComingSoon } from "@/components/coming-soon";

export default function GroupsPage() {
  return (
    <>
      <PageHeader title="קבוצות" />
      <ComingSoon stage={3} features="F7–F10" text="יצירת קבוצות, הוספת חברים וקישור הצטרפות." />
    </>
  );
}
