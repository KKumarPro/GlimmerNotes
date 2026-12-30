import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { passwordProblem } from "@shared/passwords";
import { ForgotPassword } from "@/components/auth/ForgotPassword";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { PasswordRules } from "@/components/auth/PasswordRules";
import { VerifyEmail } from "@/components/auth/VerifyEmail";
import { useAuth, type PendingSignup } from "@/hooks/use-auth";
import { Link, Redirect, useSearch } from "wouter";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StarField } from "@/components/StarField";
import { Sparkles, Heart, Users } from "lucide-react";


const loginSchema = z.object({
  username: z.string().min(1, "Enter your username or email"),
  password: z.string().min(1, "Password is required"),
});

/** What must not be part of the password. */
const aboutPerson = (values: { username: string; email: string; displayName: string }) =>
  [values.username, values.email.split("@")[0], values.displayName];

const registerSchema = z.object({
  username: z.string().trim().min(3, "Username must be at least 3 characters").max(30, "Username must be at most 30 characters")
    .regex(/^[\p{L}\p{N}._-]+$/u, "Only letters, numbers, dots, dashes and _"),
  email: z.string().trim().email("Please enter a valid email address"),
  displayName: z.string().min(1, "Display name is required").transform(val => val.trim()),
  password: z.string().max(200, "Password must be at most 200 characters"),
  confirmPassword: z.string().min(1, "Please confirm your password"),
}).refine((data) => data.password === data.confirmPassword, {
  message: "Passwords don't match",
  path: ["confirmPassword"],
}).refine((data) => data.displayName.length > 0, {
  message: "Display name cannot be empty",
  path: ["displayName"],
}).superRefine((data, context) => {
  const problem = passwordProblem(data.password, aboutPerson(data));
  if (problem) context.addIssue({ code: "custom", message: problem, path: ["password"] });
});

export default function AuthPage() {
  const { user, loginMutation, registerMutation } = useAuth();
  const query = new URLSearchParams(useSearch());
  const invite = query.get("invite");
  const [activeTab, setActiveTab] = useState(query.get("tab") === "register" ? "register" : "login");
  const [forgot, setForgot] = useState(false);
  const [pending, setPending] = useState<PendingSignup | null>(null);

  const loginForm = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      username: "",
      password: "",
    },
  });

  const registerForm = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      username: "",
      email: "",
      password: "",
      confirmPassword: "",
      displayName: "",
    },
  });

  if (user) {
    // Someone who came with an invitation goes on with it.
    return <Redirect to={invite ? `/invite/${encodeURIComponent(invite)}` : "/"} />;
  }

  const onLogin = (values: z.infer<typeof loginSchema>) => {
    loginMutation.mutate(values);
  };

  const onRegister = (values: z.infer<typeof registerSchema>) => {
    const { confirmPassword, ...userData } = values;
    registerMutation.mutate(userData, {
      onSuccess: (answer) => { if ("pending" in answer) setPending(answer); },
    });
  };

  return (
    <div className="min-h-screen cosmic-bg relative overflow-hidden">
      <StarField />
      
      <div className="relative z-10 min-h-screen flex">
        <div className="w-full lg:w-1/2 flex items-center justify-center p-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="w-full max-w-md"
          >
            <Card className="glassmorphism border-border/50" data-testid="auth-card">
              <CardHeader className="text-center">
                <motion.div
                  className="w-16 h-16 mx-auto mb-4 rounded-full bg-gradient-to-r from-primary to-accent animate-pulse-glow flex items-center justify-center"
                  whileHover={{ scale: 1.1 }}
                  transition={{ type: "spring", stiffness: 400, damping: 10 }}
                >
                  <Sparkles className="w-8 h-8 text-white" />
                </motion.div>
                <CardTitle className="text-2xl font-bold bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
                  Welcome to Glimmer
                </CardTitle>
                <CardDescription className="text-muted-foreground">
                  Connect hearts across the cosmic universe
                </CardDescription>
              </CardHeader>

              <CardContent>
                {pending ? <VerifyEmail key={pending.id} id={pending.id} email={pending.email} onBack={() => setPending(null)} />
                : forgot ? <ForgotPassword onBack={() => setForgot(false)} />
                : <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full" data-testid="auth-tabs">
                  <TabsList className="grid w-full grid-cols-2 glassmorphism">
                    <TabsTrigger value="login" data-testid="tab-login">Login</TabsTrigger>
                    <TabsTrigger value="register" data-testid="tab-register">Register</TabsTrigger>
                  </TabsList>

                  <TabsContent value="login" className="space-y-4">
                    <Form {...loginForm}>
                      <form onSubmit={loginForm.handleSubmit(onLogin)} className="space-y-4" data-testid="login-form">
                        <FormField
                          control={loginForm.control}
                          name="username"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Username or email</FormLabel>
                              <FormControl>
                                <Input 
                                  placeholder="Enter your username or email"
                                  autoComplete="username"
                                  {...field}
                                  className="bg-input border-border text-foreground"
                                  data-testid="input-username"
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={loginForm.control}
                          name="password"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Password</FormLabel>
                              <FormControl>
                                <PasswordInput
                                  placeholder="Enter your password"
                                  autoComplete="current-password"
                                  {...field}
                                  data-testid="input-password"
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <Button 
                          type="submit" 
                          className="w-full bg-gradient-to-r from-primary to-accent hover:from-primary/90 hover:to-accent/90 glow-button"
                          disabled={loginMutation.isPending}
                          data-testid="button-login"
                        >
                          {loginMutation.isPending ? "Logging in..." : "Login"}
                        </Button>
                        <Button type="button" variant="ghost" className="w-full text-muted-foreground" onClick={() => setForgot(true)} data-testid="button-forgot">
                          Forgot password?
                        </Button>
                      </form>
                    </Form>
                  </TabsContent>

                  <TabsContent value="register" className="space-y-4">
                    <Form {...registerForm}>
                      <form onSubmit={registerForm.handleSubmit(onRegister)} className="space-y-4" data-testid="register-form">
                        <FormField
                          control={registerForm.control}
                          name="username"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Username *</FormLabel>
                              <FormControl>
                                <Input 
                                  placeholder="Choose a username" 
                                  {...field} 
                                  className="bg-input border-border text-foreground"
                                  data-testid="input-register-username"
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={registerForm.control}
                          name="email"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Email *</FormLabel>
                              <FormControl>
                                <Input 
                                  type="email" 
                                  placeholder="Your real email, we'll send you a code"
                                  autoComplete="email"
                                  {...field} 
                                  className="bg-input border-border text-foreground"
                                  data-testid="input-email"
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={registerForm.control}
                          name="displayName"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Display Name *</FormLabel>
                              <FormControl>
                                <Input 
                                  placeholder="How should we call you?" 
                                  {...field} 
                                  className="bg-input border-border text-foreground"
                                  data-testid="input-display-name"
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={registerForm.control}
                          name="password"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Password *</FormLabel>
                              <FormControl>
                                <PasswordInput
                                  placeholder="Create a strong password"
                                  autoComplete="new-password"
                                  {...field}
                                  data-testid="input-register-password"
                                />
                              </FormControl>
                              <PasswordRules password={field.value} about={aboutPerson(registerForm.watch())} />
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={registerForm.control}
                          name="confirmPassword"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Confirm Password *</FormLabel>
                              <FormControl>
                                <PasswordInput
                                  placeholder="Confirm your password"
                                  autoComplete="new-password"
                                  {...field}
                                  data-testid="input-confirm-password"
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <Button 
                          type="submit" 
                          className="w-full bg-gradient-to-r from-primary to-accent hover:from-primary/90 hover:to-accent/90 glow-button"
                          disabled={registerMutation.isPending}
                          data-testid="button-register"
                        >
                          {registerMutation.isPending ? "Creating Account..." : "Create Account"}
                        </Button>
                      </form>
                    </Form>
                  </TabsContent>
                </Tabs>}
              </CardContent>
            </Card>
            <p className="mt-6 text-center text-sm text-muted-foreground">
              New here? <Link href="/try" className="text-primary underline" data-testid="link-try">Look around without an account</Link>
            </p>
          </motion.div>
        </div>

        <div className="hidden lg:flex lg:w-1/2 items-center justify-center p-8">
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6, delay: 0.2 }}
            className="text-center max-w-lg"
          >
            <motion.h1
              className="text-4xl font-bold text-foreground mb-6"
              animate={{ y: [0, -10, 0] }}
              transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
            >
              Your Cosmic Journey Awaits
            </motion.h1>
            
            <div className="space-y-6">
              <motion.div
                className="flex items-center space-x-4 glassmorphism rounded-2xl p-4"
                whileHover={{ scale: 1.05 }}
                transition={{ type: "spring", stiffness: 400, damping: 10 }}
              >
                <div className="w-12 h-12 rounded-full bg-gradient-to-r from-primary to-accent flex items-center justify-center">
                  <Sparkles className="w-6 h-6 text-white" />
                </div>
                <div className="text-left">
                  <h3 className="font-semibold text-foreground">Memory Orb Universe</h3>
                  <p className="text-sm text-muted-foreground">Share memories as stars</p>
                </div>
              </motion.div>

              <motion.div
                className="flex items-center space-x-4 glassmorphism rounded-2xl p-4"
                whileHover={{ scale: 1.05 }}
                transition={{ type: "spring", stiffness: 400, damping: 10 }}
              >
                <div className="w-12 h-12 rounded-full bg-gradient-to-r from-accent to-primary flex items-center justify-center">
                  <Heart className="w-6 h-6 text-white" />
                </div>
                <div className="text-left">
                  <h3 className="font-semibold text-foreground">Virtual Pet Care</h3>
                  <p className="text-sm text-muted-foreground">Grow together with friends</p>
                </div>
              </motion.div>

              <motion.div
                className="flex items-center space-x-4 glassmorphism rounded-2xl p-4"
                whileHover={{ scale: 1.05 }}
                transition={{ type: "spring", stiffness: 400, damping: 10 }}
              >
                <div className="w-12 h-12 rounded-full bg-gradient-to-r from-primary to-accent flex items-center justify-center">
                  <Users className="w-6 h-6 text-white" />
                </div>
                <div className="text-left">
                  <h3 className="font-semibold text-foreground">Cosmic Connections</h3>
                  <p className="text-sm text-muted-foreground">Chat, games, and friendship streaks</p>
                </div>
              </motion.div>
            </div>

            <motion.p
              className="text-muted-foreground mt-8"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 1, delay: 0.8 }}
            >
              Explore the cosmic universe of memories, friendship, and love.
            </motion.p>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
