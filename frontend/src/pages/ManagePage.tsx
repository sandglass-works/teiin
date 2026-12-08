import PageHeading from "../PageHeading.tsx";

/** 募集を直す・締める（`/manage/:organizerToken`。幹事用リンク）。 */
export default function ManagePage() {
  return (
    <main className="mx-auto min-h-dvh max-w-md p-6">
      <PageHeading title="幹事用の募集管理" className="text-2xl font-bold" />
    </main>
  );
}
