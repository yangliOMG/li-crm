import { notFound } from "next/navigation";
import VisitForm from "@/components/VisitForm";
import { parseFilters, withFilters } from "@/lib/visit-filters";
import { findVisit } from "@/lib/visit-query";
import { toDatetimeLocal } from "@/lib/visit-time";
import styles from "@/components/Visit.module.css";

export const metadata = { title: "编辑陌拜记录" };

export default async function EditVisitPage({ params, searchParams }: PageProps<"/visits/[id]/edit">) {
  const { id } = await params;
  const visit = await findVisit(id);
  if (!visit) notFound();
  const back = withFilters("/visits/" + id, parseFilters(await searchParams));
  const initial = {
    ...visit,
    photos: visit.photos.map(({ id, filename, mimeType, size, isPrimary }) =>
      ({ id, filename, mimeType, size, isPrimary })),
    visitedAt: visit.visitedAt.toISOString(),
    createdAt: visit.createdAt.toISOString(),
    updatedAt: visit.updatedAt.toISOString(),
  };
  return (
    <main id="main" className={styles.main}>
      <VisitForm initial={initial} time={toDatetimeLocal(initial.visitedAt)} back={back} />
    </main>
  );
}
