import { handleLogin } from "@/lib/auth";

export function POST(request: Request) {
  return handleLogin(request, process.env);
}
