/**
 * Nested layout (not a root layout) so navigating between the auth screens and
 * the dashboard stays a client-side transition rather than a full page reload.
 */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-svh flex-1 items-center justify-center bg-muted/40 p-4">
      <div className="w-full max-w-sm">{children}</div>
    </div>
  );
}
