import { useParams } from "react-router";
import Icon from "../components/Icon";
import ReceiptView from "../components/ReceiptView";
import { ErrorNote, PageHead, Spinner } from "../components/ui";
import { Receipt as R } from "../lib/api";
import { useApi } from "../lib/hooks";

export default function Receipt() {
  const { id } = useParams();
  const r = useApi<R>(`transactions/${id}/`);
  return (
    <div className="page narrow">
      <PageHead title="Receipt" back="/activity" actions={r.data && <button className="btn sm no-print" onClick={() => window.print()}><Icon name="print" size={16} />Print</button>} />
      <section className="card">
        {r.loading ? <Spinner /> : r.error ? <ErrorNote>{r.error}</ErrorNote> : r.data && <ReceiptView r={r.data} />}
      </section>
    </div>
  );
}
