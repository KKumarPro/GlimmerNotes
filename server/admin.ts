import type { Express } from "express";
import type { AdminOverview } from "@shared/schema";
import { HttpError, admin } from "./http";
import { routeStats } from "./metrics";
import { storage } from "./storage";

/** For users with the admin role, which `npm run make-admin` gives. */
export function registerAdminRoutes(app: Express) {
  app.get("/api/admin/overview", admin(async (_req, res) => {
    const [users, messages] = await Promise.all([storage.countUsers(), storage.getContactMessages(100)]);
    const overview: AdminOverview = {
      users,
      messages,
      routes: routeStats(),
      upSince: new Date(Date.now() - process.uptime() * 1000),
    };
    res.json(overview);
  }));

  app.delete("/api/admin/messages/:id", admin(async (req, res) => {
    if (!(await storage.deleteContactMessage(req.params.id))) throw new HttpError(404, "Message not found");
    res.sendStatus(204);
  }));
}
