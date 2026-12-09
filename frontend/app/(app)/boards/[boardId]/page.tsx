import { Board } from "@/components/Board";

export default async function BoardPage({ params }: PageProps<"/boards/[boardId]">) {
  const { boardId } = await params;
  return <Board key={boardId} boardId={boardId} />;
}
