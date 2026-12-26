import type { ComponentType } from "react";
import { Redirect, Route } from "wouter";
import { ErrorState, PageSkeleton } from "@/components/PageStates";
import { useAuth } from "@/hooks/use-auth";

export function ProtectedRoute({ path, component: Component }: { path: string; component: ComponentType }) {
  const { user, isLoading, error } = useAuth();

  return (
    <Route path={path}>
      {isLoading ? <PageSkeleton />
        : user ? <Component />
        : error ? <div className="min-h-screen cosmic-bg pt-24"><ErrorState error={error} /></div>
        : <Redirect to="/auth" />}
    </Route>
  );
}
