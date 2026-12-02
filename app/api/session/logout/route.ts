import { handleLogout } from "@/lib/auth";

export function POST(request: Request) {
  return handleLogout(request);
}
