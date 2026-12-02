import { handleAnalyze } from "../../../lib/live/handlers";

export async function POST(request: Request) {
  return handleAnalyze(request);
}
