import type { UserSummary } from "@shared/schema";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

export const personName = (person: UserSummary) => person.displayName || person.username;

export function PersonAvatar({ person, online, className }: { person: UserSummary; online?: boolean; className?: string }) {
  return (
    <div className="relative shrink-0">
      <Avatar className={cn("w-10 h-10 bg-gradient-to-r from-primary to-accent", className)}>
        <AvatarFallback className="bg-transparent text-white uppercase">{personName(person)[0]}</AvatarFallback>
      </Avatar>
      {online && (
        <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-green-500 border-2 border-background" title="Online" />
      )}
    </div>
  );
}
