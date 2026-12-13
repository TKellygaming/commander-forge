import express, { type Express } from "express";
import fs from "fs";
import path from "path";

export function serveStatic(app: Express) {
  const distPath = path.resolve(__dirname, "public");
  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`,
    );
  }

  app.use(express.static(distPath, { index: false, maxAge: "1h" }));

  // Unknown API routes must never fall through to the SPA.
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // Everything else is a client-side route: serve the SPA shell.
  app.use("*", (_req, res) => {
    res.sendFile(path.resolve(distPath, "index.html"));
  });
}
