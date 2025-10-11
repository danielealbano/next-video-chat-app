import RoomClient from "@/lib/RoomClient"; // or "../../../lib/RoomClient"

export default async function Page({ params }: { params: { roomId: string } }) {
  return <RoomClient roomId={(await params).roomId} />;
}
