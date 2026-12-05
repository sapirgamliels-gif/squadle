import { ResetPasswordForm } from "./reset-password-form";

/** Reached from the reset email, already logged in (guests are sent to the login screen by the proxy) */
export default function ResetPasswordPage() {
  return (
    <div className="sq-card space-y-5 p-6">
      <h1 className="sq-section">Choose a new password</h1>
      <ResetPasswordForm />
    </div>
  );
}
