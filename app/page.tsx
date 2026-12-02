import Workbench from "@/components/Workbench";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { hasSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Home() {
  if (!await hasSession((await headers()).get("Cookie"), process.env)) redirect("/login");
  return <Workbench />;
}
