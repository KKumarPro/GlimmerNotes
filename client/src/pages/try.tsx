import { useState } from "react";
import { motion } from "framer-motion";
import { Coffee, Dumbbell, Gamepad2, Heart, Moon, Sparkles, Star } from "lucide-react";
import { Link } from "wouter";
import { GAMES, GAME_TYPES } from "@shared/games";
import { PET_STAGES } from "@shared/pets";
import type { Memory } from "@shared/schema";
import { Layout } from "@/components/Layout";
import { MemoryOrb3D } from "@/components/MemoryOrb3D";
import { VirtualPet3D } from "@/components/VirtualPet3D";
import type { PetAction, PetState } from "@/components/pet/nuvari";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/use-auth";

const CARE: { action: PetAction; label: string; icon: JSX.Element; happiness: number; energy: number; says: string }[] = [
  { action: "feed", label: "Feed", icon: <Coffee className="w-6 h-6 mb-2" />, happiness: 5, energy: 15, says: "Crunchy stardust, its favourite." },
  { action: "play", label: "Play", icon: <Gamepad2 className="w-6 h-6 mb-2" />, happiness: 15, energy: -10, says: "It wants to do that again." },
  { action: "sleep", label: "Sleep", icon: <Moon className="w-6 h-6 mb-2" />, happiness: 0, energy: 25, says: "Shh. The galaxy in its belly is dreaming." },
  { action: "exercise", label: "Exercise", icon: <Dumbbell className="w-6 h-6 mb-2" />, happiness: 10, energy: -15, says: "One lap around the island!" },
];

const limit = (value: number) => Math.max(10, Math.min(100, value));

/** Lives only in this browser tab. */
function DemoPet() {
  const [stage, setStage] = useState(1);
  const [mood, setMood] = useState({ happiness: 80, energy: 70 });
  const [action, setAction] = useState<PetState["action"]>(null);
  const [says, setSays] = useState("A Nuvari hatches from an egg, and two people raise it together. Try looking after this one.");

  const care = ({ action: type, happiness, energy, says: words }: (typeof CARE)[number]) => {
    setAction({ type });
    setMood((now) => ({ happiness: limit(now.happiness + happiness), energy: limit(now.energy + energy) }));
    setSays(words);
  };

  return (
    <div className="space-y-4">
      <VirtualPet3D
        key={stage}
        id="glimmer-demo"
        name="Nova"
        stage={stage}
        shared
        happiness={mood.happiness}
        energy={mood.energy}
        action={action}
        egg={null}
        onPetClick={() => care(CARE[1])}
      />
      <p className="text-center text-muted-foreground min-h-6" aria-live="polite" data-testid="demo-pet-says">{says}</p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {CARE.map((entry) => (
          <Button
            key={entry.action}
            variant="outline"
            className="p-4 glassmorphism border-border hover:bg-muted/50 flex-col h-auto"
            onClick={() => care(entry)}
            data-testid={`demo-${entry.action}`}
          >
            {entry.icon}
            <span>{entry.label}</span>
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2 text-sm text-muted-foreground">
        See it grow up:
        {PET_STAGES.map(({ name }, index) => (
          <Button
            key={name}
            size="sm"
            variant={index === stage ? "default" : "ghost"}
            aria-pressed={index === stage}
            onClick={() => { setAction(null); setStage(index); }}
            data-testid={`demo-stage-${index}`}
          >
            {name}
          </Button>
        ))}
      </div>
    </div>
  );
}

const EXAMPLES: [title: string, content: string, x: number, y: number, z: number][] = [
  ["The night we got lost", "We never found the restaurant. The noodles from the petrol station were better anyway.", -24, 9, 12],
  ["First video call", "Three hours, and nobody wanted to hang up first.", 20, 13, 6],
  ["Rain on the ferry", "Everyone ran inside. We stayed.", 4, -12, 22],
  ["Your terrible singing", "I still have the recording. I will never delete it.", -10, -8, -14],
  ["Moving day", "One sofa, four floors, two people, no lift.", 28, -9, -8],
];

const EXAMPLE_MEMORIES: Memory[] = EXAMPLES.map(([title, content, x, y, z], index) => ({
  id: `example-${index}`, userId: "example", title, content, type: "text", starPosition: { x, y, z },
  isPublic: false, sharedWithId: null, createdAt: null,
}));

function DemoUniverse() {
  const [open, setOpen] = useState<Memory | null>(null);
  return (
    <div className="space-y-4">
      <MemoryOrb3D
        memories={EXAMPLE_MEMORIES}
        onStarClick={setOpen}
        onFreeStarClick={() => setOpen(null)}
      />
      <div className="glassmorphism rounded-xl p-4 text-center min-h-24" aria-live="polite" data-testid="demo-memory">
        <p className="font-semibold text-foreground">{open?.title ?? "Every memory is a little world"}</p>
        <p className="text-muted-foreground">
          {open?.content ?? "These are made-up examples. Click one to open it. The faint stars are waiting for yours."}
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {EXAMPLE_MEMORIES.map((memory) => (
          <Button key={memory.id} size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setOpen(memory)}>
            {memory.title}
          </Button>
        ))}
      </div>
    </div>
  );
}

/** Glimmer for someone who has no account yet. Nothing here is saved. */
export default function Try() {
  const { user } = useAuth();
  return (
    <Layout>
      <div className="py-12">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <motion.div
            className="text-center"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <h1 className="text-4xl font-bold text-foreground mb-4">A small universe for two</h1>
            <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
              Glimmer is a place for you and your favourite person: raise a pet together, keep your memories as stars, chat and play.
              Look around first, no account needed.
            </p>
          </motion.div>

          <Card className="glassmorphism">
            <CardContent className="p-3 sm:p-5">
              {/* Only the open one is drawn, so phones handle one 3D scene at a time. */}
              <Tabs defaultValue="pet">
                <TabsList className="grid w-full grid-cols-2 glassmorphism mb-4 [&>button]:px-1.5">
                  <TabsTrigger value="pet" data-testid="tab-pet"><Heart className="w-4 h-4 mr-1 sm:mr-2 shrink-0" />Meet a Nuvari</TabsTrigger>
                  <TabsTrigger value="universe" data-testid="tab-universe"><Star className="w-4 h-4 mr-1 sm:mr-2 shrink-0" />Memory universe</TabsTrigger>
                </TabsList>
                <TabsContent value="pet"><DemoPet /></TabsContent>
                <TabsContent value="universe"><DemoUniverse /></TabsContent>
              </Tabs>
            </CardContent>
          </Card>

          <Card className="glassmorphism">
            <CardHeader>
              <CardTitle className="text-xl text-foreground flex items-center">
                <Gamepad2 className="w-5 h-5 mr-2 text-primary" />
                Someone next to you? Play now
              </CardTitle>
              <p className="text-sm text-muted-foreground">Take turns on this screen. With an account you also play from afar, with a chat next to the board.</p>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {GAME_TYPES.map((type) => (
                <Link
                  key={type}
                  href={`/games/same-screen/${type}`}
                  className="glassmorphism rounded-xl p-4 flex items-center gap-4 text-left transition-colors hover:bg-muted/50"
                  data-testid={`try-${type}`}
                >
                  <span className="w-12 h-12 shrink-0 bg-gradient-to-r from-primary to-accent rounded-xl flex items-center justify-center text-2xl">
                    {GAMES[type].icon}
                  </span>
                  <span>
                    <span className="block font-semibold text-foreground">{GAMES[type].label}</span>
                    <span className="block text-sm text-muted-foreground">{GAMES[type].description}</span>
                  </span>
                </Link>
              ))}
            </CardContent>
          </Card>

          <Card className="glassmorphism text-center">
            <CardContent className="p-8 space-y-4">
              <Sparkles className="w-12 h-12 mx-auto text-primary" />
              <h2 className="text-2xl font-bold text-foreground">Your own egg is waiting</h2>
              <p className="text-muted-foreground">It hatches in three to four days. Then invite someone to raise it with you. Glimmer is free.</p>
              <Button asChild className="bg-gradient-to-r from-primary to-accent glow-button" data-testid="button-try-join">
                <Link href={user ? "/" : "/auth?tab=register"}>{user ? "Back to my universe" : "Create my universe"}</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </Layout>
  );
}
