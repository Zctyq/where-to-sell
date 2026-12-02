import { showLogin } from "@/lib/access-routes";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return showLogin(request, process.env);
}
