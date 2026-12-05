import { PageHeader } from "@/components/page-header";
import { ComingSoon } from "@/components/coming-soon";

export default function HistoryPage() {
  return (
    <>
      <PageHeader title="היסטוריה" subtitle="כל המפגשים שהתקיימו" />
      <ComingSoon stage={7} features="F26–F28" text="ציר זמן של מפגשים עם תמונות, לפי קבוצה או לפי חבר." />
    </>
  );
}
