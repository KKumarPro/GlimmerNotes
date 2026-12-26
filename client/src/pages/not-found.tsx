import { Compass } from "lucide-react";
import { Link } from "wouter";
import { StarField } from "@/components/StarField";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="min-h-screen cosmic-bg relative flex items-center justify-center px-4">
      <StarField />
      <div className="relative z-10 text-center">
        <Compass className="w-16 h-16 mx-auto text-primary mb-6" />
        <h1 className="text-3xl font-bold text-foreground mb-3">Lost in space</h1>
        <p className="text-muted-foreground mb-8">There's no page at this address.</p>
        <Button asChild className="bg-gradient-to-r from-primary to-accent glow-button">
          <Link href="/">Back to Glimmer</Link>
        </Button>
      </div>
    </div>
  );
}
