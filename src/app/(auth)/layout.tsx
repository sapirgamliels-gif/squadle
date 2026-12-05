import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <div className="mb-7 flex flex-col items-center text-center">
        <Logo width={220} />
        <p className="mt-4 text-[17px]">
          Share your <strong>schedule</strong> with the <strong>squad</strong>.
        </p>
      </div>
      {children}
    </main>
  );
}
