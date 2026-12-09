import "dotenv/config";
import express from "express";
import { routeErrorHandler, router } from "./routes/analyze";

const app = express();
const port = Number(process.env.PORT ?? 4000);

if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

app.use(express.json());
app.use("/api", router);
app.use(routeErrorHandler);

if (require.main === module) {
  app.listen(port, () => {
    console.log(`Backend listening on port ${port}.`);
  });
}

export default app;
