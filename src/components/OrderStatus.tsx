export default function OrderStatus({ delivered }: { delivered: boolean }) {
  return (
    <span className="badge" data-tone={delivered ? "emerald" : "amber"}>
      <span className="dot" />{delivered ? "已交付" : "待交付"}
    </span>
  );
}
