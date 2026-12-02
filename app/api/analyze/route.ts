import { handleAnalyze } from "../../../lib/live/handlers";
import { protectedApi } from "../../../lib/access-routes";

export async function POST(request: Request) {
  return protectedApi(request, process.env, handleAnalyze);
}
