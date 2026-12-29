import VisitForm from "@/components/VisitForm";
import { parseFilters, withFilters, type PageParams } from "@/lib/visit-filters";
import { toDatetimeLocal } from "@/lib/visit-time";
import styles from "@/components/Visit.module.css";

export const metadata = { title: "新增陌拜记录" };

export default async function NewVisitPage({ searchParams }: { searchParams: Promise<PageParams> }) {
  const query = await searchParams;
  const newOrder = query.order === "1";
  const back = newOrder ? "/orders" : withFilters("/visits", parseFilters(query));
  return (
    <main id="main" className={styles.main}>
      <VisitForm newOrder={newOrder} time={toDatetimeLocal()} back={back} />
    </main>
  );
}
