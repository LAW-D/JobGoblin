import { ChatScreen } from "@/components/app/chat/ChatHistory";

export const metadata = { title: "Chat with Gobby" };

export default async function ChatPage({ params }: { params: Promise<{ id?: string[] }> }) {
  const { id } = await params;
  return <ChatScreen id={id?.[0] || null} />;
}
