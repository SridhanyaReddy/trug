import "./market.css";
export const metadata = {
  title: "Trug • Neighbourhood groceries",
  description:
    "Shop fresh groceries and everyday essentials from nearby stores in Hyderabad.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
