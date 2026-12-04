import Workbench from "@/components/Workbench";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { sessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Home() {
  const account = await sessionUser((await headers()).get("Cookie"), process.env);
  if (!account) redirect("/login");
  return <Workbench key={account} account={account} />;
}
