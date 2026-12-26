import { CloudOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { queryClient } from "@/lib/queryClient";

/** Stands in for a page's heading and cards, so little moves when they arrive. */
export function ContentSkeleton() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12" role="status" aria-label="Loading" data-testid="skeleton">
      <Skeleton className="h-10 w-72 max-w-full mx-auto mb-4" />
      <Skeleton className="h-6 w-96 max-w-full mx-auto mb-12" />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Skeleton className="h-96 rounded-xl lg:col-span-2" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="min-h-screen cosmic-bg pt-16">
      <ContentSkeleton />
    </div>
  );
}

export function ErrorState({ error }: { error: Error | null }) {
  return (
    <div className="text-center py-16 px-4" role="alert" data-testid="error-state">
      <CloudOff className="w-16 h-16 mx-auto text-muted-foreground mb-4" />
      <p className="text-foreground text-lg font-medium mb-2">This part of the cosmos didn't load</p>
      <p className="text-muted-foreground mb-6">{error?.message}</p>
      <Button onClick={() => queryClient.refetchQueries({ type: "active" })}>Try again</Button>
    </div>
  );
}
