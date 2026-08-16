import { LogOut } from "lucide-react";

import { logout } from "@/app/(auth)/login/actions";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/dal";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  const letters = parts.map((part) => part.charAt(0).toUpperCase()).join("");
  return letters || "?";
}

export async function UserMenu() {
  const user = await getCurrentUser();

  if (!user) {
    return null;
  }

  return (
    <div className="flex items-center gap-2 sm:gap-3">
      <div className="hidden text-right sm:block">
        <p className="text-sm font-medium leading-tight">{user.name}</p>
        <p className="text-[0.7rem] leading-tight text-muted-foreground">
          {user.roles.join(", ") || "No role"}
        </p>
      </div>

      <Avatar className="size-9 border">
        <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
          {initials(user.name)}
        </AvatarFallback>
      </Avatar>

      <form action={logout}>
        <Button
          type="submit"
          variant="ghost"
          size="icon-sm"
          aria-label="Sign out"
          title="Sign out"
        >
          <LogOut className="size-4" aria-hidden="true" />
        </Button>
      </form>
    </div>
  );
}

export function UserMenuFallback() {
  return (
    <div className="flex items-center gap-3" aria-hidden="true">
      <span className="hidden h-8 w-28 animate-pulse rounded bg-muted sm:block" />
      <span className="size-9 animate-pulse rounded-full bg-muted" />
    </div>
  );
}
