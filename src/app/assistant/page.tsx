import { connection } from "next/server";
import { assistantStatus } from "@/lib/assistant/provider";
import AssistantChat from "@/components/AssistantChat";

export const metadata = { title: "AI 助手" };

export default async function AssistantPage() {
  await connection();
  return <AssistantChat {...assistantStatus()} />;
}
