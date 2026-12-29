import { notFound } from "next/navigation";
import VisitForm from "@/components/VisitForm";
import { orderPageLink } from "@/lib/order-query";
import { parseFilters, withFilters } from "@/lib/visit-filters";
import { findVisit, visitDTO } from "@/lib/visit-query";
import { toDatetimeLocal } from "@/lib/visit-time";
import styles from "@/components/Visit.module.css";

export const metadata = { title: "编辑陌拜记录" };

export default async function EditVisitPage({ params, searchParams }: PageProps<"/visits/[id]/edit">) {
  const { id } = await params;
  const visit = await findVisit(id);
  if (!visit) notFound();
  const query = await searchParams;
  const back = visit.order && query.fromOrder === "1"
    ? orderPageLink("/orders/" + visit.order.id, query) : withFilters("/visits/" + id, parseFilters(query));
  const initial = visitDTO(visit);
  return (
    <main id="main" className={styles.main}>
      <VisitForm initial={initial} time={toDatetimeLocal(initial.visitedAt)} back={back} />
    </main>
  );
}
