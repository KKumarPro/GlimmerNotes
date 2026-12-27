import { friendshipLevel } from "@shared/friendship";
import { Progress } from "@/components/ui/progress";

/** How close two friends are, and what is missing to the next level. */
export function FriendshipScore({ points }: { points: number }) {
  const { name, next, progress } = friendshipLevel(points);
  return (
    <div className="space-y-1" data-testid="friendship-score">
      <p className="flex justify-between gap-3 text-xs">
        <span className="text-foreground font-medium">{name}</span>
        <span className="text-muted-foreground">{next ? `${points} of ${next.points} points` : `${points} points`}</span>
      </p>
      <Progress value={progress} className="h-2" aria-label={`Friendship score: ${name}`} />
    </div>
  );
}
