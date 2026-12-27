import VisitForm from "@/components/VisitForm";
import { parseFilters, withFilters, type PageParams } from "@/lib/visit-filters";
import { toDatetimeLocal } from "@/lib/visit-time";
import styles from "@/components/Visit.module.css";

export const metadata = { title: "新增陌拜记录" };

export default async function NewVisitPage({ searchParams }: { searchParams: Promise<PageParams> }) {
  const back = withFilters("/", parseFilters(await searchParams));
  return (
    <main id="main" className={styles.main}>
      <VisitForm time={toDatetimeLocal()} back={back} />
    </main>
  );
}
