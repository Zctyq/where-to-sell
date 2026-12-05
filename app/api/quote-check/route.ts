import { protectedApi } from "@/lib/access-routes";
import { handleQuoteCheck } from "@/lib/live/quote-check";

export async function POST(request: Request) {
  return protectedApi(request, process.env, handleQuoteCheck);
}
