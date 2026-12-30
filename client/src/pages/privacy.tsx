import { Link } from "wouter";
import { motion } from "framer-motion";
import { Layout } from "@/components/Layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Shield, Eye, Lock, Database, Users, Globe } from "lucide-react";

export default function Privacy() {
  return (
    <Layout>
      <div className="py-12">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Header */}
          <motion.div
            className="text-center mb-12"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <h1 className="text-4xl font-bold text-foreground mb-4">Privacy Policy</h1>
            <p className="text-lg text-muted-foreground">
              Your privacy is sacred in our cosmic universe
            </p>
            <p className="text-sm text-muted-foreground mt-2">
              Last updated: December 2026
            </p>
          </motion.div>

          {/* Privacy Overview */}
          <motion.div
            className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.2 }}
          >
            <Card className="glassmorphism text-center" data-testid="card-data-protection">
              <CardContent className="pt-6">
                <Shield className="w-12 h-12 mx-auto text-primary mb-4" />
                <h3 className="font-semibold text-foreground mb-2">Data Protection</h3>
                <p className="text-sm text-muted-foreground">
                  Passwords are stored only as Argon2id hashes, which can't be turned back into your password
                </p>
              </CardContent>
            </Card>

            <Card className="glassmorphism text-center" data-testid="card-minimal-collection">
              <CardContent className="pt-6">
                <Eye className="w-12 h-12 mx-auto text-accent mb-4" />
                <h3 className="font-semibold text-foreground mb-2">Minimal Collection</h3>
                <p className="text-sm text-muted-foreground">
                  We only collect data necessary for the app to function
                </p>
              </CardContent>
            </Card>

            <Card className="glassmorphism text-center" data-testid="card-your-control">
              <CardContent className="pt-6">
                <Lock className="w-12 h-12 mx-auto text-primary mb-4" />
                <h3 className="font-semibold text-foreground mb-2">Your Control</h3>
                <p className="text-sm text-muted-foreground">
                  You can delete your data at any time
                </p>
              </CardContent>
            </Card>
          </motion.div>

          {/* Privacy Sections */}
          <div className="space-y-8">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.3 }}
            >
              <Card className="glassmorphism" data-testid="section-information-collection">
                <CardHeader>
                  <CardTitle className="flex items-center text-foreground">
                    <Database className="w-5 h-5 mr-2 text-primary" />
                    Information We Collect
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <h4 className="font-semibold text-foreground mb-2">Account Information</h4>
                    <p className="text-muted-foreground">
                      We collect your username, email address, and display name when you create an account. 
                      This information is necessary to provide you with personalized service and enable 
                      communication with friends.
                    </p>
                  </div>
                  <div>
                    <h4 className="font-semibold text-foreground mb-2">Memories and Content</h4>
                    <p className="text-muted-foreground">
                      Glimmer stores your memories, messages, games, pet and profile picture so the app can work. Only you can see a memory, unless you share it with a friend. Your friends can see your profile picture. Someone who opens your invitation link sees your display name. Chat messages are deleted 24 hours after they were sent, and finished games after a week.
                    </p>
                  </div>
                  <div>
                    <h4 className="font-semibold text-foreground mb-2">Technical Logs</h4>
                    <p className="text-muted-foreground">
                      Glimmer remembers your time zone and on which days you were here, for your streak and the graph on your dashboard. The server logs which pages are requested and how long they take, to find errors. Glimmer has no advertising or tracking tools. If you turn on notifications, they reach your device through the push service of your browser's maker, such as Google, Apple or Mozilla. They are encrypted and say who wrote, but not what. Codes are emailed to you by the service Brevo, which gets your email address for that. To find out whether a new password is known from data leaks, a small part of its scrambled form is compared with the public list of Have I Been Pwned. The password itself never leaves Glimmer.
                    </p>
                  </div>
                </CardContent>
              </Card>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.4 }}
            >
              <Card className="glassmorphism" data-testid="section-data-usage">
                <CardHeader>
                  <CardTitle className="flex items-center text-foreground">
                    <Users className="w-5 h-5 mr-2 text-accent" />
                    How We Use Your Data
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <h4 className="font-semibold text-foreground mb-2">Service Provision</h4>
                    <p className="text-muted-foreground">
                      Your data is used to provide Glimmer's core features including memory sharing, 
                      pet care, friend connections, and real-time communication.
                    </p>
                  </div>
                  <div>
                    <h4 className="font-semibold text-foreground mb-2">AI Features</h4>
                    <p className="text-muted-foreground">
                      The assistant and your pet's reactions use the AI services Groq and Google Gemini. They receive your question, your streaks and friendship scores, your pet's name and stats, and, only when you ask about your memories, the text of your latest ones. Photos, chat messages and friends' names are not sent, unless you type them into a question.
                    </p>
                  </div>
                  <div>
                    <h4 className="font-semibold text-foreground mb-2">Communication</h4>
                    <p className="text-muted-foreground">
                      If you write to us with the contact form, we use your email address to answer you.
                    </p>
                  </div>
                </CardContent>
              </Card>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.5 }}
            >
              <Card className="glassmorphism" data-testid="section-data-sharing">
                <CardHeader>
                  <CardTitle className="flex items-center text-foreground">
                    <Globe className="w-5 h-5 mr-2 text-primary" />
                    Data Sharing and Third Parties
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <h4 className="font-semibold text-foreground mb-2">No Data Sales</h4>
                    <p className="text-muted-foreground">
                      We never sell your personal data to third parties. Your memories and relationships 
                      are yours alone.
                    </p>
                  </div>
                  <div>
                    <h4 className="font-semibold text-foreground mb-2">Service Providers</h4>
                    <p className="text-muted-foreground">
                      Companies that host Glimmer store its data for us, and Groq and Google process what you send to the AI features. Fonts are loaded from Google Fonts.
                    </p>
                  </div>
                  <div>
                    <h4 className="font-semibold text-foreground mb-2">Legal Requirements</h4>
                    <p className="text-muted-foreground">
                      We may disclose data if required by law or to protect the safety and security 
                      of our users and service.
                    </p>
                  </div>
                </CardContent>
              </Card>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.6 }}
            >
              <Card className="glassmorphism" data-testid="section-your-rights">
                <CardHeader>
                  <CardTitle className="flex items-center text-foreground">
                    <Lock className="w-5 h-5 mr-2 text-accent" />
                    Your Rights and Choices
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <h4 className="font-semibold text-foreground mb-2">Access and Portability</h4>
                    <p className="text-muted-foreground">
                      You can download a copy of your data at any time from the Account page.
                    </p>
                  </div>
                  <div>
                    <h4 className="font-semibold text-foreground mb-2">Correction and Updates</h4>
                    <p className="text-muted-foreground">
                      You can change your display name and password on the Account page. To change anything else, write to us with the contact form.
                    </p>
                  </div>
                  <div>
                    <h4 className="font-semibold text-foreground mb-2">Deletion</h4>
                    <p className="text-muted-foreground">
                      You can delete your account on the Account page. This permanently deletes your memories, pet, friendships, messages and games. Backups and messages you sent with the contact form may be kept for longer.
                    </p>
                  </div>
                </CardContent>
              </Card>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.7 }}
            >
              <Card className="glassmorphism" data-testid="section-contact">
                <CardHeader>
                  <CardTitle className="text-foreground">Contact Us About Privacy</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-muted-foreground mb-4">
                    If you have questions about this privacy policy or how we handle your data, 
                    please don't hesitate to reach out:
                  </p>
                  <div className="space-y-2 text-muted-foreground">
                    <p>Write to us on the <Link href="/contact" className="text-primary underline">Contact page</Link>.</p>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
