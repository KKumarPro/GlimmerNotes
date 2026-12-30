import { lazy, Suspense } from "react";
import { Switch, Route } from "wouter";
import { MotionConfig } from "framer-motion";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { PageSkeleton } from "@/components/PageStates";
import { AuthProvider } from "@/hooks/use-auth";
import { SocketProvider } from "@/hooks/use-socket";
import { ProtectedRoute } from "@/lib/protected-route";

// Each page is its own download, so Three.js only loads where it is used.
const NotFound = lazy(() => import("@/pages/not-found"));
const AuthPage = lazy(() => import("@/pages/auth-page"));
const Dashboard = lazy(() => import("@/pages/dashboard"));
const MemoryOrb = lazy(() => import("@/pages/memory-orb"));
const VirtualPet = lazy(() => import("@/pages/virtual-pet"));
const Friends = lazy(() => import("@/pages/friends"));
const Chat = lazy(() => import("@/pages/chat"));
const Games = lazy(() => import("@/pages/games"));
const GameRoom = lazy(() => import("@/pages/game-room"));
const SameScreen = lazy(() => import("@/pages/same-screen"));
const Try = lazy(() => import("@/pages/try"));
const Invite = lazy(() => import("@/pages/invite"));
const Features = lazy(() => import("@/pages/features"));
const Privacy = lazy(() => import("@/pages/privacy"));
const Contact = lazy(() => import("@/pages/contact"));
const About = lazy(() => import("@/pages/about"));
const Help = lazy(() => import("@/pages/help"));
const Account = lazy(() => import("@/pages/account"));
const Admin = lazy(() => import("@/pages/admin"));

function Router() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Switch>
        <ProtectedRoute path="/" component={Dashboard} />
        <ProtectedRoute path="/memory-orb" component={MemoryOrb} />
        <ProtectedRoute path="/pet" component={VirtualPet} />
        <ProtectedRoute path="/friends" component={Friends} />
        <ProtectedRoute path="/chat/:friendId?" component={Chat} />
        <ProtectedRoute path="/games" component={Games} />
        <Route path="/games/same-screen/:gameType" component={SameScreen} />
        <ProtectedRoute path="/games/:gameId" component={GameRoom} />
        <ProtectedRoute path="/account" component={Account} />
        <ProtectedRoute path="/admin" component={Admin} />
        <Route path="/auth" component={AuthPage} />
        <Route path="/try" component={Try} />
        <Route path="/invite/:code" component={Invite} />
        <Route path="/features" component={Features} />
        <Route path="/privacy" component={Privacy} />
        <Route path="/contact" component={Contact} />
        <Route path="/about" component={About} />
        <Route path="/help" component={Help} />
        <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <TooltipProvider>
          <AuthProvider>
            <SocketProvider>
              <Toaster />
              <ErrorBoundary>
                <Router />
              </ErrorBoundary>
            </SocketProvider>
          </AuthProvider>
        </TooltipProvider>
      </MotionConfig>
    </QueryClientProvider>
  );
}

export default App;
