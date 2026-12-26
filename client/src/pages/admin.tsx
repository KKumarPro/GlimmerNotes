import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail, Timer, Trash2 } from "lucide-react";
import type { AdminOverview } from "@shared/schema";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Layout } from "@/components/Layout";
import { ContentSkeleton, ErrorState } from "@/components/PageStates";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

export default function Admin() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data, error, isLoading } = useQuery<AdminOverview>({ queryKey: ["/api/admin/overview"] });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/api/admin/messages/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/admin/overview"] }),
    onError: (e: Error) => toast({ title: "Not deleted", description: e.message, variant: "destructive" }),
  });

  return (
    <Layout>
      {isLoading ? <ContentSkeleton /> : error || !data ? <ErrorState error={error} /> : (
        <div className="py-12 max-w-5xl mx-auto px-4 sm:px-6 space-y-6">
          <div className="text-center mb-10">
            <h1 className="text-4xl font-bold text-foreground mb-4">Admin</h1>
            <p className="text-muted-foreground">
              {data.users} {data.users === 1 ? "user" : "users"} · running since {new Date(data.upSince).toLocaleString()}
            </p>
          </div>

          <Card className="glassmorphism">
            <CardHeader>
              <CardTitle className="flex items-center text-foreground"><Mail className="w-5 h-5 mr-2 text-primary" />Contact messages</CardTitle>
              <CardDescription>The latest 100 messages from the contact form.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {data.messages.length === 0 && <p className="text-muted-foreground">No messages yet.</p>}
              {data.messages.map((m) => (
                <div key={m.id} className="rounded-lg border border-border/50 p-4" data-testid={`contact-${m.id}`}>
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground break-words">{m.subject || "No subject"}</p>
                      <p className="text-sm text-muted-foreground break-words">
                        {m.name} · <a className="underline" href={`mailto:${encodeURIComponent(m.email)}`}>{m.email}</a>
                        {m.category && ` · ${m.category}`}
                        {m.createdAt && ` · ${new Date(m.createdAt).toLocaleString()}`}
                      </p>
                    </div>
                    <ConfirmButton title="Delete this message?" description="This can't be undone." action="Delete"
                      onConfirm={() => deleteMutation.mutate(m.id)}>
                      <Button variant="ghost" size="icon" aria-label="Delete message"><Trash2 className="w-4 h-4" /></Button>
                    </ConfirmButton>
                  </div>
                  <p className="mt-3 text-foreground whitespace-pre-wrap break-words">{m.message}</p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="glassmorphism">
            <CardHeader>
              <CardTitle className="flex items-center text-foreground"><Timer className="w-5 h-5 mr-2 text-accent" />Response times</CardTitle>
              <CardDescription>In milliseconds since the last start. 95% of requests are faster than p95.</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-muted-foreground">
                  <tr>{["Route", "Requests", "Errors", "p50", "p95"].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr>
                </thead>
                <tbody className="text-foreground">
                  {data.routes.map((r) => (
                    <tr key={r.route} className="border-t border-border/50">
                      <td className="py-2 pr-4 font-mono whitespace-nowrap">{r.route}</td>
                      <td className="py-2 pr-4">{r.requests}</td>
                      <td className={`py-2 pr-4 ${r.errors ? "text-destructive font-semibold" : ""}`}>{r.errors}</td>
                      <td className="py-2 pr-4">{r.p50}</td>
                      <td className="py-2 pr-4">{r.p95}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}
    </Layout>
  );
}
