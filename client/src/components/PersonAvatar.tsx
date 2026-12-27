import { presetOf } from "@shared/avatars";
import type { UserSummary } from "@shared/schema";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

export const personName = (person: Pick<UserSummary, "displayName" | "username">) => person.displayName || person.username;

export function PersonAvatar({ person, online, className }: { person: UserSummary; online?: boolean; className?: string }) {
  const preset = presetOf(person.avatar);
  const photo = person.avatar?.startsWith("photo:") ? `/api/avatars/${person.id}?v=${person.avatar.slice(6)}` : undefined;
  return (
    <div className="relative shrink-0">
      <Avatar
        className={cn("w-10 h-10 bg-gradient-to-r from-primary to-accent", className)}
        style={preset ? { background: `linear-gradient(135deg, ${preset.from}, ${preset.to})`, containerType: "inline-size" } : undefined}
      >
        {photo && <AvatarImage src={photo} alt="" className="object-cover" />}
        <AvatarFallback className="bg-transparent text-white uppercase">
          {preset ? <span style={{ fontSize: "60cqw", lineHeight: 1 }}>{preset.emoji}</span> : personName(person)[0]}
        </AvatarFallback>
      </Avatar>
      {online && (
        <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-green-500 border-2 border-background" title="Online" />
      )}
    </div>
  );
}
