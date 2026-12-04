import { protectedApi } from "@/lib/access-routes";
import { handleDecision } from "@/lib/live/decision";

export async function POST(request: Request) {
  return protectedApi(request, process.env, handleDecision);
}
