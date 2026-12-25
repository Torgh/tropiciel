import { SendPage } from "@/components/SendPage";

export const metadata = { title: "Wyślij · Tropiciel" };

export default async function Page({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  return <SendPage id={(await searchParams).id} />;
}
