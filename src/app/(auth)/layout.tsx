import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-6 py-10">
      <div className="mb-8 flex flex-col items-center text-center">
        <Logo size={56} />
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight">Squadle</h1>
        <p className="mt-1 text-muted">מתאמים מפגשים בלי שרשור וואטסאפ</p>
      </div>
      {children}
    </main>
  );
}
