import { handleCreative } from "../../../lib/live/handlers";

export async function POST(request: Request) {
  return handleCreative(request);
}
