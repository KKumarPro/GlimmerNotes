import { ReactNode } from "react";
import { Navbar } from "./Navbar";
import { StarField } from "./StarField";
import { ChatBot } from "./ChatBot";
import { motion } from "framer-motion";
import { useAuth } from "@/hooks/use-auth";

interface LayoutProps {
  children: ReactNode;
  /** Leaves out the assistant button where it would cover the page's own controls. */
  hideAssistant?: boolean;
}

export function Layout({ children, hideAssistant }: LayoutProps) {
  const { user } = useAuth();

  return (
    <div className="min-h-screen cosmic-bg relative overflow-x-hidden">
      <StarField />
      <Navbar />
      
      <motion.main
        className="relative z-10"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.6 }}
      >
        {children}
      </motion.main>
      
      {user && !hideAssistant && <ChatBot />}
    </div>
  );
}
